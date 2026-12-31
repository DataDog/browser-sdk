---
name: writing-commits-and-prs
description: Use when writing a commit message or PR title in browser-sdk, choosing a Conventional Commits type or scope, or opening a pull request. Use when the "Lint PR title" check fails or a PR is blocked on unsigned commits.
---

# Commits and PRs in browser-sdk

## Title

`type(scope[,scope])[!]: Description`, for example `fix(rum,logs): Drop empty context`. Read `docs/DEVELOPMENT.md` for the types and scopes.

PRs are squash-merged, so **the PR title becomes the changelog line, and its type picks the version bump**: `feat` → minor, `!` → major, anything else → patch. CI checks that the title is valid, not that the type is right. Choose it from the customer's point of view:

| Wrong                                      | Right                                                              |
| ------------------------------------------ | ------------------------------------------------------------------ |
| `refactor(rum): Remove deprecated API`     | `feat(rum)!: Remove deprecated API`, otherwise the break is hidden |
| `fix(e2e): Fix flaky test`                 | `test(e2e): …`, because `fix` is public and needs a package scope  |
| `feat(rum): [RUM-123] Add view name API`   | No Jira key in the title: put `Refs: RUM-123` in the description   |
| `Revert "feat(rum): …"` (GitHub's default) | `revert(rum): …`                                                   |

Commits inside a PR use the same convention.

## Signing

One unsigned commit blocks the merge. If `git config commit.gpgsign` isn't `true`, commit with `git commit -S`. After the push, list the commits that GitHub can't verify:

```bash
gh api --paginate repos/DataDog/browser-sdk/pulls/<number>/commits --jq '.[] | select(.commit.verification.verified | not) | .sha'
```

## Pull request

- Branch from `main`: `<username>/<JIRA-KEY>-<feature>`, or `<username>/<feature>` without a ticket.
- Fill every section of `.github/PULL_REQUEST_TEMPLATE.md`.
- Write in [ASD-STE100 Simplified Technical English](https://www.asd-ste100.org/): short sentences, active voice, one idea per sentence, simple verbs.
- In Changes, give a **Before** / **After** of the behavior for each significant change. Never list the changed files.
- In Test instructions, give **validation criteria**: what a reviewer can observe that shows the problem from Motivation is solved.
  - Prefer an e2e test: name the scenario and the behavior it checks. The `writing-tests` skill says when to add one.
  - Otherwise, give manual steps, each with its expected result. For a bug, include the result without the change. The `manual-testing` skill produces these steps.
  - Never give only a unit test command: the CI already runs the unit tests.
  - If the change can only run in CI or in a release, say what you ran and observed, what is not tested, and what to check after the merge with the expected result.
  - If there is no behavior to validate (refactor, dependency update), say why in one line, and what shows that the change is safe. For a flaky test, give the steps to reproduce it and the failure rate before and after.
- Add a Mermaid diagram only if a flow or a structure is hard to follow in text. Most PRs don't need one.
- Don't edit `CHANGELOG.md`: the release process generates it.
