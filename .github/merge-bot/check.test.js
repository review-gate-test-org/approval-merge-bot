const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseCodeowners, decide, hasValidApproval, isMergeCommand } = require('./check');

const CO = `*   @JacobiCamunda\n# merge-bot: merge\n/backend/  @review-gate-test-org/backend\n/frontend/ @review-gate-test-org/frontend\n# merge-bot: merge\n/docs/ @JacobiCamunda\n`;
test('backend only is allowed', () => assert.equal(decide({ files: [{ filename: 'backend/src/todos.js' }], codeowners: CO }).allowed, true));
test('frontend has no annotation', () => assert.deepEqual(decide({ files: [{ filename: 'frontend/src/format.js' }], codeowners: CO }).perFile[0].reason, 'no-annotation'));
test('backend + README is refused (no annotation)', () => { const d = decide({ files: [{ filename: 'backend/a.js' }, { filename: 'README.md' }], codeowners: CO }); assert.equal(d.allowed, false); assert.equal(d.perFile[1].reason, 'no-annotation'); });
test('annotation applies to the next rule only', () => assert.equal(parseCodeowners(CO).find((r) => r.pattern === '/frontend/').merge, false));
test('last matching rule wins', () => assert.equal(decide({ files: [{ filename: 'backend/x.js' }], codeowners: CO + '/backend/x.js @JacobiCamunda\n' }).allowed, false));
test('.github and CODEOWNERS are denied even when annotated', () => assert.equal(decide({ files: [{ filename: '.github/CODEOWNERS' }], codeowners: '# merge-bot: merge\n* @x\n' }).allowed, false));
test('rename out of an allowed path checks the old and the new name', () => assert.equal(decide({ files: [{ filename: 'README.md', previous_filename: 'backend/a.js' }], codeowners: CO }).allowed, false));
test('paths are case-sensitive', () => assert.equal(decide({ files: [{ filename: 'Backend/a.js' }], codeowners: CO }).allowed, false));
test('empty file list is refused', () => assert.equal(decide({ files: [], codeowners: CO }).allowed, false));
const BOT = 'merge-bot-test-test-org[bot]';
test('approval on head counts', () => assert.equal(hasValidApproval({ reviews: [{ user: { login: BOT }, state: 'APPROVED', commit_id: 'h' }], headSha: 'h', reviewers: [BOT] }), true));
test('approval on old commit does not count', () => assert.equal(hasValidApproval({ reviews: [{ user: { login: BOT }, state: 'APPROVED', commit_id: 'old' }], headSha: 'h', reviewers: [BOT] }), false));
test('only the latest review of the bot counts', () => assert.equal(hasValidApproval({ reviews: [{ user: { login: BOT }, state: 'APPROVED', commit_id: 'h' }, { user: { login: BOT }, state: 'DISMISSED', commit_id: 'h' }], headSha: 'h', reviewers: [BOT] }), false));
test('approval by another user does not count', () => assert.equal(hasValidApproval({ reviews: [{ user: { login: 'someone' }, state: 'APPROVED', commit_id: 'h' }], headSha: 'h', reviewers: [BOT] }), false));
test('merge command', () => { assert.equal(isMergeCommand('/merge'), true); assert.equal(isMergeCommand('  /merge \n thanks'), true); assert.equal(isMergeCommand('/merge please'), false); assert.equal(isMergeCommand('please /merge'), false); });
const { parseVerdictCommand } = require('./check');
test('verdict command', () => {
  assert.equal(parseVerdictCommand('/verdict auto-approve'), 'auto-approve');
  assert.equal(parseVerdictCommand(' /verdict needs-human \nwhy'), 'needs-human');
  assert.equal(parseVerdictCommand('/verdict maybe'), null);
  assert.equal(parseVerdictCommand('please /verdict auto-approve'), null);
  assert.equal(parseVerdictCommand('/merge'), null);
});

// Final review fixes
const ok = (pattern, file) => decide({ files: [{ filename: file }], codeowners: `# merge-bot: merge\n${pattern} @x\n` }).allowed;
test('C1: incomplete file list is refused', () => {
  const d = decide({ files: [{ filename: 'backend/a.js' }], codeowners: CO, changedFiles: 2 });
  assert.equal(d.allowed, false);
  assert.equal(d.perFile.at(-1).reason, 'incomplete-file-list');
  assert.equal(decide({ files: [{ filename: 'backend/a.js' }], codeowners: CO, changedFiles: 1 }).allowed, true);
});
test('I1: /** / matches zero or more directories', () => {
  assert.equal(ok('/src/**/secrets', 'src/secrets'), true);
  assert.equal(ok('/src/**/secrets', 'src/secrets/k'), true);
  assert.equal(ok('/src/**/secrets', 'src/a/b/secrets'), true);
  assert.equal(ok('/src/**/secrets', 'src/secretsX'), false);
});
test('I1: docs/* does not match nested files', () => {
  assert.equal(ok('/docs/*', 'docs/a.md'), true);
  assert.equal(ok('/docs/*', 'docs/sub/x.md'), false);
});
test('I1: directory and plain patterns', () => {
  assert.equal(ok('apps/', 'apps/x'), true);
  assert.equal(ok('apps/', 'a/apps/x'), true);
  assert.equal(ok('apps/', 'apps'), false);
  assert.equal(ok('/build/logs', 'build/logs/x'), true);
  assert.equal(ok('**/logs', 'a/logs/x'), true);
  assert.equal(ok('**/logs', 'logs/x'), true);
  assert.equal(ok('*.js', 'a/b/c.js'), true);
  assert.equal(ok('/docs/**', 'docs/a/b.md'), true);
});
test('M3: a blank line ends an annotation', () => {
  assert.equal(parseCodeowners('# merge-bot: merge\n\n* @t\n')[0].merge, false);
  assert.equal(parseCodeowners('# merge-bot: merge\n# a note\n* @t\n')[0].merge, true);
});

// Copilot variant
const { approvedBy } = require('./check');
const COP = 'copilot-pull-request-reviewer[bot]';
test('approvedBy returns the first reviewer with a valid approval', () => {
  const r = (login, state, commit_id) => ({ user: { login }, state, commit_id });
  assert.equal(approvedBy({ reviews: [r(COP, 'APPROVED', 'h')], headSha: 'h', reviewers: [BOT, COP] }), COP);
  assert.equal(approvedBy({ reviews: [r(COP, 'APPROVED', 'h'), r(BOT, 'APPROVED', 'h')], headSha: 'h', reviewers: [BOT, COP] }), BOT);
  assert.equal(approvedBy({ reviews: [r(COP, 'APPROVED', 'old')], headSha: 'h', reviewers: [BOT, COP] }), null);
  assert.equal(approvedBy({ reviews: [r(COP, 'APPROVED', 'h'), r(COP, 'CHANGES_REQUESTED', 'h')], headSha: 'h', reviewers: [BOT, COP] }), null);
});
