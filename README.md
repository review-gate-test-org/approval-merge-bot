# approval-merge-bot

Proof of concept for [camunda/product-line-engineering#100](https://github.com/camunda/product-line-engineering/issues/100):
a GitHub App approves a pull request after the (simulated) AI review, and a `/merge` comment merges it through a
ruleset bypass. Annotations in `.github/CODEOWNERS` decide which paths the App may merge.

## How it works

1. `review-stub.yml` stands in for pr-review-agent. The label `verdict:auto-approve` or `verdict:needs-human`
   simulates the verdict. With `auto-approve`, the App approves the head commit when every changed file is allowed.
2. A rule in `.github/CODEOWNERS` allows the App only when the line directly above it is `# merge-bot: merge`.
   A hard deny list (`.github/**`, `CODEOWNERS`, agent instruction files) overrides every annotation.
3. Someone with write access comments `/merge`. `merge-command.yml` (always the version on `main`) checks the
   App approval and the paths again, then merges with the App token.
4. Ruleset `code-owners` lets the App bypass code-owner review. Ruleset `baseline` (checks, 1 approval) has no bypass.

## Results

| ID | PR | Observed | Result | Answers |
|---|---|---|---|---|
| | | | | |

README change that should need a human.
