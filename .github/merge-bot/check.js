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

// CODEOWNERS glob -> RegExp, following GitHub's documented examples:
// - a pattern with a "/" (other than a trailing one) is anchored to the repo root, else it matches at any depth;
// - "/**/" is zero or more directories, a leading "**/" any depth, a trailing "/**" everything below;
// - "*" and "?" never cross a "/" (so "docs/*" does not match "docs/sub/x.md");
// - a trailing "/" matches only the contents of a directory;
// - a pattern whose last segment has no wildcard also matches everything below it ("/build/logs").
const toRegex = (pattern) => {
  const dirOnly = pattern.endsWith('/');
  let p = pattern.replace(/\/$/, '');
  if (!p.includes('/')) p = '**/' + p;
  p = p.replace(/^\//, '');
  const re = p
    .split(/(\/\*\*\/|^\*\*\/|\/\*\*$|\*\*|\*|\?)/)
    .map((t) =>
      t === '/**/' ? '/(?:.*/)?'
        : t === '**/' ? '(?:.*/)?'
          : t === '/**' ? '/.*'
            : t === '**' ? '.*'
              : t === '*' ? '[^/]*'
                : t === '?' ? '[^/]'
                  : t.replace(/[.+^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  const suffix = dirOnly ? '/.*' : /[*?][^/]*$/.test(p) ? '' : '(?:/.*)?';
  return new RegExp(`^${re}${suffix}$`);
};

/** @returns {Array<{pattern: string, owners: string[], merge: boolean, re: RegExp}>} */
const parseCodeowners = (text) => {
  const rules = [];
  let pending = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      pending = false; // the annotation must sit directly above its rule (comments may come between)
      continue;
    }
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
 * `changedFiles` is the PR's `changed_files`. The files API stops at 3000 files without an error, so a list that
 * is shorter than `changedFiles` is refused: an unseen file could be one the App may not merge.
 * @param {{files: Array<{filename: string, previous_filename?: string}>, codeowners: string, changedFiles?: number}} input
 * @returns {{allowed: boolean, perFile: Array<{file: string, rule: string|null, reason: string}>}}
 */
const decide = ({ files, codeowners, changedFiles }) => {
  const rules = parseCodeowners(codeowners);
  const paths = files.flatMap((f) => (f.previous_filename ? [f.filename, f.previous_filename] : [f.filename]));
  const perFile = paths.map((p) => decideFile(rules, p));
  if (changedFiles !== undefined && files.length !== changedFiles) {
    perFile.push({ file: `(${changedFiles - files.length} files not listed)`, rule: null, reason: 'incomplete-file-list' });
  }
  return { allowed: perFile.length > 0 && perFile.every((f) => f.reason === 'merge'), perFile };
};

// A COMMENTED review does not change an earlier approval on GitHub, so it is skipped.
const STATEFUL = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED']);

const approvesHead = (reviews, login, headSha) => {
  const latest = reviews.filter((r) => r.user?.login === login && STATEFUL.has(r.state)).at(-1);
  return latest?.state === 'APPROVED' && latest.commit_id === headSha;
};

/** The first of `reviewers` (in list order) whose latest stateful review approves `headSha`, else null. */
const approvedBy = ({ reviews, headSha, reviewers }) => reviewers.find((login) => approvesHead(reviews, login, headSha)) ?? null;

/** True when the latest stateful review of one of `reviewers` approves `headSha`. */
const hasValidApproval = (input) => approvedBy(input) !== null;

const firstLine = (body) => (body || '').split(/\r?\n/).map((l) => l.trim()).find((l) => l) || '';

/** True when the first non-empty line of the comment is exactly `/merge`. */
const isMergeCommand = (body) => firstLine(body) === '/merge';

/** Simulated AI verdict: `/verdict auto-approve` or `/verdict needs-human` as the first line, else null. */
const parseVerdictCommand = (body) => {
  const m = firstLine(body).match(/^\/verdict\s+(auto-approve|needs-human)$/);
  return m ? m[1] : null;
};

module.exports = { parseCodeowners, decide, approvedBy, hasValidApproval, isMergeCommand, parseVerdictCommand, HARD_DENY };
