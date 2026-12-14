import { printLog, printWarning, runMain, timeout } from '../lib/executionUtils.ts'
import { releaseVersion } from '../lib/browserSdkVersion.ts'
import { dispatchWorkflow, fetchWorkflowRun, type GitHubWorkflowRun } from '../lib/gitUtils.ts'
import { getGithubPublishToken, type OctoStsToken } from '../lib/secrets.ts'

const WORKFLOW = 'publish-npm.yml'
const POLL_INTERVAL = 15_000
// Longer than the 30 min job timeout of the workflow (plus queueing behind another run), and
// shorter than the one-hour lifetime of the GitHub token.
const MAX_DURATION = 40 * 60_000
// Fail only after this number of failed status checks in a row: one network or GitHub error must not
// fail the job while the publish continues.
const MAX_CONSECUTIVE_ERRORS = 5
const RUNS_URL = `https://github.com/DataDog/browser-sdk/actions/workflows/${WORKFLOW}`
const RETRY_HINT = 'Retrying the job is safe: versions already on npm are skipped.'

/**
 * Publish npm packages by dispatching the `publish-npm.yml` GitHub workflow on the release tag and
 * waiting for it to complete. Publishing from GitHub Actions allows npm trusted publishing (OIDC).
 * Usage:
 * node publish-npm-on-github.ts
 */
if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => main())
}

export async function main(): Promise<void> {
  const ref = `v${releaseVersion}`
  using token = getGithubPublishToken()

  const dispatch = await dispatchWorkflow(WORKFLOW, ref, token)
  if (!dispatch?.workflow_run_id) {
    throw new Error(
      `GitHub did not return the run of ${WORKFLOW}. The run may have started: check ${RUNS_URL}\n${RETRY_HINT}`
    )
  }
  const { workflow_run_id: runId, html_url: runUrl } = dispatch
  printLog(`Dispatched ${WORKFLOW} on ${ref}: ${runUrl}`)

  const startTime = Date.now()
  let run = await waitForRunStatus(runId, runUrl, token)
  while (run.status !== 'completed') {
    if (Date.now() - startTime > MAX_DURATION) {
      throw new Error(`Timed out waiting for ${WORKFLOW} to complete, it may still finish: ${runUrl}\n${RETRY_HINT}`)
    }
    await timeout(POLL_INTERVAL)
    run = await waitForRunStatus(runId, runUrl, token)
  }

  if (run.conclusion !== 'success') {
    throw new Error(`${WORKFLOW} completed with conclusion "${run.conclusion}": ${runUrl}\n${RETRY_HINT}`)
  }
  printLog(`${WORKFLOW} succeeded: ${runUrl}`)
}

async function waitForRunStatus(runId: number, runUrl: string, token: OctoStsToken): Promise<GitHubWorkflowRun> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchWorkflowRun(runId, token)
    } catch (error) {
      if (attempt >= MAX_CONSECUTIVE_ERRORS) {
        throw new Error(`Failed to get the status of ${WORKFLOW}, it may still finish: ${runUrl}\n${RETRY_HINT}`, {
          cause: error,
        })
      }
      printWarning(`Failed to get the status of ${WORKFLOW} (attempt ${attempt}), retrying`, error)
      await timeout(POLL_INTERVAL)
    }
  }
}
