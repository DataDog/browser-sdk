---
name: handling-dependency-prs
description: Use when triaging or fixing the open dependency PRs (label `dependencies`) in browser-sdk, i.e. Renovate updates and the scheduled Chrome bump. Use when a dependency PR fails CI, needs a CI image rebuild (Node, Playwright or Chrome change), or its `*-pinned` e2e jobs break after a Playwright bump.
---

# Handling Dependency PRs

Goal: every open `dependencies` PR is green and ready for review, or has a clear reason it is blocked. Don't merge them.

- **Renovate** (`renovate/*`): `renovate/all-minor-patch` groups the non-major updates. `renovate/manual-review` groups Node.js, Playwright, GitHub Actions and Yarn.
- **Chrome bump** (`dd-octo-sts[bot]`, `bump-chrome-version-to-<major>`): changes `CHROME_PACKAGE_VERSION` and `CURRENT_CI_IMAGE` in `.gitlab-ci.yml`.

## 1. Survey and plan

List the PRs, then read the CI state and the commit authors of each one with `gh pr view` (one query for all the PRs is over GitHub's limit). Read both `CheckRun` (`conclusion`) and `StatusContext` (`state`, the GitLab jobs) in `statusCheckRollup`.

- **Skip** a PR with commits from anyone other than the two bots and the current user: someone else owns it.
- **Green** means: it has checks, none is failing or pending, and `mergeable` is `MERGEABLE`. Update a `CONFLICTING` PR from main first.
- Classify from the diff, never from the title. A change to the `Dockerfile`, `CHROME_PACKAGE_VERSION` or the root `@playwright/test` needs a **rebuild** (section 2). For a `volta.node` change, start with "Node updates" in section 2: it decides if a rebuild is needed. Anything else is a **code** PR (section 3).

Then do the work without asking for approval. Only stop for the decisions that this skill leaves to the user, and continue with the other PRs meanwhile. Never close a PR yourself.

## 2. Rebuild PRs

CI jobs run in an image tagged `CURRENT_CI_IMAGE`. The manual `ci-image` GitLab job builds it from three inputs: the `Dockerfile`, `CHROME_PACKAGE_VERSION` and the root `@playwright/test` version. If many jobs fail alike, read one log first: a failed `yarn` step (`YN0016`, section 3) is not an image problem. A missing or stale image shows up as:

| Symptom                                                                             | Cause                                        |
| ----------------------------------------------------------------------------------- | -------------------------------------------- |
| Nearly every job fails within a minute with `runner_system_failure`                 | `CURRENT_CI_IMAGE` bumped, image never built |
| `check-node-version`: `docker` and `process` differ                                 | Node bumped, image not rebuilt               |
| `e2e: [chromium\|firefox\|webkit]`: `Executable doesn't exist at .../ms-playwright` | Playwright bumped, image has old browsers    |

### Node updates

The `Dockerfile` pulls Node from an internal mirror that only has registered tags, and Renovate can't look it up. So Node updates often change only `volta.node`, and `check-node-version` fails because `volta` differs from `docker`. Check that the mirror has the new tag (`crane digest registry.ddbuild.io/images/mirror/node:<version>-bookworm-slim`):

- **Tag exists**: bump the `Dockerfile` too, and rebuild.
- **Tag missing**: ask the user whether to get it mirrored or to hold the Node update. To hold it, set `volta.node` back to the `Dockerfile` version. This needs no rebuild.

### Bump and build

1. Make sure that the branch has main's current image inputs. If not, merge main first, otherwise the new image misses them.
2. Set `CURRENT_CI_IMAGE` to main + 1, unless the PR already did. **Never rebuild a tag that was already built from other inputs**: some runners keep the old image in cache. If an input changes after a build (rebase, Renovate reset), take the next unused number.
3. Check if the image exists: look for a successful `ci-image` job on the branch whose commit has the same `CURRENT_CI_IMAGE` and the same three inputs as the branch head. An older pipeline's job can be played late, so don't compare dates. Sources: `getCIStatus` (`ddci-mcp-prod`) with `detail_level: "full"`, because the default view hides successful tasks, or `search_datadog_ci_pipeline_events` with `@ci.job.name:ci-image`.
4. If it doesn't exist, **ask the user to play `ci-image`**, because no tool can. Give them `https://gitlab.ddbuild.io/DataDog/browser-sdk/-/pipelines?ref=<url-encoded branch>` and the short SHA of the pipeline to open. It takes about 5 minutes. If the job fails, don't ask for a second attempt before you push a fix.
5. Run CI again on the new image: push your pending fix if you have one, otherwise `retryJob` each failed task. What still fails is a code failure.

### Several rebuild PRs

Stack them with `gh stack`: they can't all use main + 1, and each image must contain the changes of the PRs merged before it. Put a PR that is already at main + 1 (Chrome) at the bottom, then PRs with fix commits. Layer _n_ uses main + _n_, so all images can build at once and stay valid while the layers below merge.

- On a `package.json` or `yarn.lock` conflict, keep the layer below, apply this PR's version changes again, and run `yarn install`.
- After a merge, run `gh stack sync`. The other layers need no rebuild, unless an image input changed below them.
- If a rebuild outside the stack merges first, update the bottom layer from main and give every layer a new number.

### Playwright bumps: `*-pinned` jobs

These jobs drive old browsers through a Playwright 1.40.1 server and a translation proxy, `test/e2e/scripts/pinnedProxy.ts`. If regular e2e jobs pass but the **same** tests fail on all three pinned browsers, the proxy is stale. Don't retry:

1. The failing tests hint at the protocol area (error tests → `pageError`, console tests → console events).
2. Compare `packages/protocol/src/channels.d.ts` in microsoft/playwright between the two client versions (before v1.60.0, the file is `protocol.yml`). Look for **new required fields** that the 1.40 server never sends.
3. Add an empty or zero value in `rewriteServerToClient`, or drop the parameter in `rewriteClientToServer`. PR #4719 is an example.
4. Check with `yarn test:e2e --project=chromium-pinned -g "<test>"`.

## 3. Code failures

Read `getJobErrorSummary`, then `getJobLogs` if needed. Ignore `shadow` and `allow_failure` tasks. Fix the code or the test expectations from the changelog of the dependency, and reproduce locally before you push (`running-tests` skill).

- **Infra error, or one e2e test on one browser unrelated to the update**: `retryJob` once. If it fails again, treat it as real.
- **`YN0016` "quarantined"**: the release is younger than the 7-day gate of `.yarnrc.yml`. Renovate security PRs skip Renovate's own delay, so they hit it. Report the PR as blocked until the publish time (`yarn npm info <package> --fields time`) + 7 days. Then run `yarn install`, check with `yarn why <package>` that no vulnerable version remains, and push the lockfile. Going around the gate (`npmPreapprovedPackages`) is the user's decision.
- **Major upgrade that needs a migration**: report it with a plan.

## Working on the branches

- Use one worktree per PR, never the main working copy. Remove a worktree only after its commits are pushed.
- Push a single PR without `--force`: if a bot pushed meanwhile, fetch and redo the change on top. Only `gh stack` may rewrite a branch.
- Every commit must be signed, also the bot commits that a rebase rewrites (`writing-commits-and-prs` skill).
- **Never tick Renovate's rebase checkbox on a PR with fix commits**: Renovate recreates the branch and drops them. On a PR without any, it is the easiest way to update from main, but it also drops an image bump.

## Report

Repeat the survey until every PR is green or blocked, then end with a table: **ready for review**, **blocked** (why, and what unblocks it), **needs a human** (skipped, or needs a migration). For each PR, say what you changed and why.
