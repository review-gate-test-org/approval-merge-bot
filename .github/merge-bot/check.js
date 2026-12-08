// Pure decision logic for the merge-bot POC. No I/O: the workflows pass in API data.
//
// A CODEOWNERS rule allows the App only when the line directly above it (comments may
// sit in between) is `# merge-bot: merge`. Everything else is "not allowed".

const ANNOTATION = /^#\s*merge-bot:\s*merge\s*$/;

// Paths the App never approves or merges, whatever CODEOWNERS says.
const HARD_DENY = [
  /^\.github\//,
  /^(docs\/)?CODEOWNERS$/,
  /^(AGENTS|CLAUDE|GEMINI|REVIEW)\.md$/,
  /^\.(claude|agents)\//,
];

// CODEOWNERS glob -> RegExp. Supports *, **, ?, leading / (anchor) and trailing / (directory).
// Taken from review-gate-test-org/approval-machine-user (approve.js).
const toRegex = (pattern) => {
  const anchored = pattern.replace(/\/$/, '').includes('/');
  let p = pattern.replace(/^\//, '');
  if (!anchored) p = '**/' + p;
  if (p.endsWith('/')) p += '**';
  const re = p
    .split(/(\*\*\/|\/\*\*|\*|\?)/)
    .map((t) =>
      t === '**/' ? '(?:.*/)?'
        : t === '/**' ? '/.*'
          : t === '*' ? '[^/]*'
            : t === '?' ? '[^/]'
              : t.replace(/[.+^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  return new RegExp(`^${re}(?:/.*)?$`);
};

/** @returns {Array<{pattern: string, owners: string[], merge: boolean, re: RegExp}>} */
const parseCodeowners = (text) => {
  const rules = [];
  let pending = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      if (ANNOTATION.test(line)) pending = true;
      continue;
    }
    const tokens = line.split(/\s+/);
    const hash = tokens.findIndex((t) => t.startsWith('#'));
    const owners = (hash === -1 ? tokens.slice(1) : tokens.slice(1, hash));
    rules.push({ pattern: tokens[0], owners, merge: pending, re: toRegex(tokens[0]) });
    pending = false;
  }
  return rules;
};

const decideFile = (rules, file) => {
  if (HARD_DENY.some((r) => r.test(file))) return { file, rule: null, reason: 'deny-list' };
  const rule = rules.filter((r) => r.re.test(file)).at(-1);
  if (!rule) return { file, rule: null, reason: 'no-rule' };
  return { file, rule: rule.pattern, reason: rule.merge ? 'merge' : 'no-annotation' };
};

/**
 * @param {{files: Array<{filename: string, previous_filename?: string}>, codeowners: string}} input
 * @returns {{allowed: boolean, perFile: Array<{file: string, rule: string|null, reason: string}>}}
 */
const decide = ({ files, codeowners }) => {
  const rules = parseCodeowners(codeowners);
  const paths = files.flatMap((f) => (f.previous_filename ? [f.filename, f.previous_filename] : [f.filename]));
  const perFile = paths.map((p) => decideFile(rules, p));
  return { allowed: perFile.length > 0 && perFile.every((f) => f.reason === 'merge'), perFile };
};

// A COMMENTED review does not change an earlier approval on GitHub, so it is skipped.
const STATEFUL = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED']);

/** True when the latest stateful review of one of `reviewers` approves `headSha`. */
const hasValidApproval = ({ reviews, headSha, reviewers }) =>
  reviewers.some((login) => {
    const latest = reviews.filter((r) => r.user?.login === login && STATEFUL.has(r.state)).at(-1);
    return latest?.state === 'APPROVED' && latest.commit_id === headSha;
  });

const firstLine = (body) => (body || '').split(/\r?\n/).map((l) => l.trim()).find((l) => l) || '';

/** True when the first non-empty line of the comment is exactly `/merge`. */
const isMergeCommand = (body) => firstLine(body) === '/merge';

/** Simulated AI verdict: `/verdict auto-approve` or `/verdict needs-human` as the first line, else null. */
const parseVerdictCommand = (body) => {
  const m = firstLine(body).match(/^\/verdict\s+(auto-approve|needs-human)$/);
  return m ? m[1] : null;
};

module.exports = { parseCodeowners, decide, hasValidApproval, isMergeCommand, parseVerdictCommand, HARD_DENY };
