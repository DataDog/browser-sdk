import fs from 'node:fs'
import { browserSdkVersion } from '../lib/browserSdkVersion.ts'
import { sendNotification } from '../lib/cindy.ts'
import { command } from '../lib/command.ts'
import { printLog, printWarning, runMain } from '../lib/executionUtils.ts'
import { fetchHandlingError } from '../lib/fetchUtils.ts'
import { getJobResult, ignoreNotificationErrors } from '../lib/notifyJob.ts'
import { getAuthorEmails, renderCanaryMessage, type CanaryCommit, type CanaryState } from './lib/canaryMessage.ts'
import { readCordonSkip } from './lib/checkCordons.ts'

/**
 * Send the result of the canary deploy to Slack through CINDY.
 * Usage:
 * node notify-canary.ts save-live-commit   # before_script: save the live canary commit, before the deploy replaces it
 * node notify-canary.ts send               # after_script: send the result, with the commits since the saved one
 *
 * A notification never fails the job.
 */
export const CHANNELS = ['browser-sdk-deploy', 'rum-browser-sdk-ops']
export const LIVE_COMMIT_FILE = 'live-canary-commit.txt'
const NOTIFICATION_TYPE = 'browser-sdk-canary'
const LIVE_CANARY_TIMEOUT = 30_000
const LIVE_CANARY_BUNDLE_URL = 'https://www.datadoghq-browser-agent.com/datadog-rum-canary.js'

if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => ignoreNotificationErrors(() => main(...process.argv.slice(2))))
}

export function main(action?: string): Promise<void> {
  switch (action) {
    case 'save-live-commit':
      return saveLiveCommit()
    case 'send':
      return send()
    default:
      return Promise.reject(new Error(`Unknown action "${action}", expected "save-live-commit" or "send"`))
  }
}

async function saveLiveCommit(): Promise<void> {
  const sha = await fetchLiveCanarySha()
  if (sha) {
    fs.writeFileSync(LIVE_COMMIT_FILE, sha)
    printLog(`Saved the live canary commit ${sha}`)
  }
}

async function send(): Promise<void> {
  const result = getJobResult()
  if (result === 'canceled') {
    return
  }

  const cordons = readCordonSkip()?.cordons
  const state: CanaryState = cordons ? 'skipped' : result === 'success' ? 'deployed' : 'failed'
  const commits = getDeployedCommits(readLiveCommit())
  const message = renderCanaryMessage({
    state,
    version: `${browserSdkVersion}-${getHeadSha().slice(0, 7)}`,
    commits,
    cordons,
    jobName: process.env.CI_JOB_NAME ?? '',
    jobUrl: process.env.CI_JOB_URL ?? '',
    pipelineUrl: process.env.CI_PIPELINE_URL ?? '',
  })

  const uuid = await sendNotification(message, {
    channels: CHANNELS,
    type: NOTIFICATION_TYPE,
    ccUserEmails: state === 'failed' ? getAuthorEmails(commits) : undefined,
  })
  printLog(`Sent the canary notification ${uuid}: ${state}`)
}

function getHeadSha(): string {
  return process.env.CI_COMMIT_SHA ?? command`git rev-parse HEAD`.run().trim()
}

/**
 * Commit SHA of the live canary, from the version in the canary bundle (`<version>-<commit SHA>`).
 */
export async function fetchLiveCanarySha(): Promise<string | undefined> {
  try {
    const response = await fetchHandlingError(LIVE_CANARY_BUNDLE_URL, {
      signal: AbortSignal.timeout(LIVE_CANARY_TIMEOUT),
    })
    const bundle = await response.text()
    return /"\d+\.\d+\.\d+[^"]*-([0-9a-f]{40})"/.exec(bundle)?.[1]
  } catch (error) {
    printWarning('Failed to read the live canary version:', error)
    return undefined
  }
}

/**
 * Commits after the live canary commit, newest first. GitLab cancels a pipeline when a newer commit
 * lands, so a canary deploy can contain several commits. Fall back to HEAD alone when the live
 * canary commit is unknown or not an ancestor of HEAD (e.g. a canary hotfix).
 */
export function getDeployedCommits(liveCanarySha: string | undefined): CanaryCommit[] {
  if (liveCanarySha && isAncestorOfHead(liveCanarySha)) {
    const commits = parseGitLog(command`git log --format=%H%x1f%s%x1f%ae ${liveCanarySha}..HEAD`.run())
    if (commits.length > 0) {
      return commits
    }
  }
  return parseGitLog(command`git log -1 --format=%H%x1f%s%x1f%ae HEAD`.run())
}

function isAncestorOfHead(sha: string): boolean {
  try {
    command`git merge-base --is-ancestor ${sha} HEAD`.run()
    return true
  } catch {
    return false
  }
}

function parseGitLog(output: string): CanaryCommit[] {
  return output
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [sha, subject, authorEmail] = line.split('\x1f')
      return { sha, subject, authorEmail }
    })
}

function readLiveCommit(): string | undefined {
  return fs.existsSync(LIVE_COMMIT_FILE) ? fs.readFileSync(LIVE_COMMIT_FILE, 'utf-8').trim() : undefined
}
