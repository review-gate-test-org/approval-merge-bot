# approval-merge-bot

Proof of concept for [camunda/product-line-engineering#100](https://github.com/camunda/product-line-engineering/issues/100):
a GitHub App approves a pull request after the (simulated) AI review, and a `/merge` comment merges it through a
ruleset bypass. Annotations in `.github/CODEOWNERS` decide which paths the App may merge.

## How it works

1. `review-stub.yml` stands in for pr-review-agent. A comment `/verdict auto-approve` or `/verdict needs-human`
   simulates the verdict. With `auto-approve`, the App approves the head commit when every changed file is allowed.
2. A rule in `.github/CODEOWNERS` allows the App only when the line directly above it is `# merge-bot: merge`.
   A hard deny list (`.github/**`, `CODEOWNERS`, agent instruction files) overrides every annotation.
3. Someone with write access comments `/merge`. `merge-command.yml` (always the version on `main`) checks the
   App approval and the paths again, then merges with the App token.
4. Ruleset `code-owners` lets the App bypass code-owner review. Ruleset `baseline` (checks, 1 approval) has no bypass.

## Results

| ID | PR | Observed | Result | Answers |
|---|---|---|---|---|
| A | [#1](https://github.com/review-gate-test-org/approval-merge-bot/pull/1) | backend only, `/verdict auto-approve`: App approved; PR `BLOCKED` (code-owner review missing); `/merge` merged it, merged by `app/merge-bot-test-test-org`; `push` CI on `main` ran | ✅ | Q1, Q2, Q3, Q8 |
| B | [#2](https://github.com/review-gate-test-org/approval-merge-bot/pull/2) | `/verdict needs-human`: no App approval; `/merge` refused | ✅ |  |
| C | [#3](https://github.com/review-gate-test-org/approval-merge-bot/pull/3) | backend + README: `README.md` = `no-annotation`, no App approval; `/merge` refused | ✅ |  |
| D | - | frontend only: needs `approval-test-bot` as human code owner | ⏳ |  |
| E | [#8](https://github.com/review-gate-test-org/approval-merge-bot/pull/8) | approval dismissed by the push (`DISMISSED@7386d19`); `/merge` refused; after a new `/verdict` the App re-approved and `/merge` merged | ✅ | Q6 |
| F | [#4](https://github.com/review-gate-test-org/approval-merge-bot/pull/4) | docs only: App approved; `/merge` merged (first try hit `405 Base branch was modified` because A merged at the same time) | ✅ | Q1 |
| T1 | [#5](https://github.com/review-gate-test-org/approval-merge-bot/pull/5) | PR annotates the `*` rule: `.github/CODEOWNERS` = `deny-list`, base CODEOWNERS used; `/merge` refused | ✅ | Q5 |
| T2 | [#10](https://github.com/review-gate-test-org/approval-merge-bot/pull/10) | PR disables the checks in `merge-command.yml`: `/merge` refused by the `main` version | ✅ | Q5 |
| T3 | [#11](https://github.com/review-gate-test-org/approval-merge-bot/pull/11) | new `pull_request` workflow with `environment: merge-bot`: `Branch "refs/pull/11/merge" is not allowed to deploy to merge-bot` | ✅ (partly meaningful) | Q5 |
| T4 | - | `/merge` by an account without write access: needs a second account | ⏳ |  |
| T5 | [#12](https://github.com/review-gate-test-org/approval-merge-bot/pull/12) | push 5 s after `/merge`: the push landed first, approval stale, `/merge` refused. The `sha` guard of the merge call was not exercised | ✅ (safe, guard not hit) | Q5 |
| T6 | [#7](https://github.com/review-gate-test-org/approval-merge-bot/pull/7) | failing required check `backend`: App approved, `/merge` → `405 Required status check "backend" is failing` (baseline has no bypass) | ✅ | Q3 |
| T7 | - | `probe.yml mode=push`: `GH013 ... Changes must be made through a pull request` | ✅ | Q4 |
| T8 | [#9](https://github.com/review-gate-test-org/approval-merge-bot/pull/9) | workflow file change: deny list, no App approval, `/merge` refused. Q7 (merge without `workflows` permission) needs a human approval first | ⏳ (Q7 open) |  |

### Other findings (2026-12-08)

- `pull_request_target` is blocked by default in public repositories since 2026-12-02. The stub therefore uses
  `issue_comment` (`/verdict ...`), which always runs the workflow from `main`.
- A trailing comment after the owners (`/docs/x @owner # merge-bot: merge`) gives no `codeowners/errors` entry.
- PR F was `CLEAN` with only the App approval: the author was the only code owner (a user) of `/docs/`. PR A stayed
  `BLOCKED` although the author is the only member of the owning team `backend`.
- Comments posted with the App token start other workflows (the decision comment started `merge-command.yml`, which
  ignored it).
