import fs from 'node:fs'
import { browserSdkVersion } from '../lib/browserSdkVersion.ts'
import { replyToNotification, sendNotification, updateNotification } from '../lib/cindy.ts'
import { command } from '../lib/command.ts'
import { printLog, printWarning, runMain } from '../lib/executionUtils.ts'
import { fetchHandlingError } from '../lib/fetchUtils.ts'
import { getJobResult, ignoreNotificationErrors, type JobResult } from '../lib/notifyJob.ts'
import {
  getAuthorEmails,
  renderCanaryFailureReply,
  renderCanaryMessage,
  type CanaryCommit,
  type CanaryState,
} from './lib/canaryMessage.ts'
import { readCordonSkip, type Cordon } from './lib/checkCordons.ts'

/**
 * Send the canary deploy message to Slack through CINDY.
 * Usage:
 * node notify-canary.ts start   # before_script: send the ⏳ message
 * node notify-canary.ts end     # after_script: update it with the result of the job
 *
 * A notification never fails the job.
 */
export const CHANNELS = ['browser-sdk-deploy', 'rum-browser-sdk-ops']
export const NOTIFICATION_FILE = 'canary-notification.json'
const NOTIFICATION_TYPE = 'browser-sdk-canary'
const LIVE_CANARY_BUNDLE_URL = 'https://www.datadoghq-browser-agent.com/datadog-rum-canary.js'

interface SavedNotification {
  uuid: string
  commits: CanaryCommit[]
}

if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => ignoreNotificationErrors(() => main(...process.argv.slice(2))))
}

export function main(action?: string): Promise<void> {
  switch (action) {
    case 'start':
      return start()
    case 'end':
      return end()
    default:
      return Promise.reject(new Error(`Unknown action "${action}", expected "start" or "end"`))
  }
}

async function start(): Promise<void> {
  const commits = getDeployedCommits(await fetchLiveCanarySha())
  const uuid = await sendNotification(renderMessage('running', commits), {
    channels: CHANNELS,
    type: NOTIFICATION_TYPE,
  })
  const saved: SavedNotification = { uuid, commits }
  fs.writeFileSync(NOTIFICATION_FILE, JSON.stringify(saved))
  printLog(`Sent the canary notification ${uuid}`)
}

async function end(): Promise<void> {
  const result = getJobResult()
  const saved = readSavedNotification()
  if (result === 'canceled' && !saved) {
    printLog('Job canceled before the canary notification, nothing to update.')
    return
  }

  // Without the ⏳ message (start failed), the live canary may already be this commit: list it only.
  const commits = saved?.commits ?? getDeployedCommits(undefined)
  const cordons = readCordonSkip()
  const state = getCanaryState(result, cordons)
  const message = renderMessage(state, commits, cordons)

  let uuid: string
  if (saved) {
    uuid = saved.uuid
    await updateNotification(uuid, message)
  } else {
    uuid = await sendNotification(message, { channels: CHANNELS, type: NOTIFICATION_TYPE })
  }
  printLog(`Canary notification ${uuid}: ${state}`)

  if (state === 'failed') {
    const ccUserEmails = getAuthorEmails(commits)
    if (ccUserEmails.length > 0) {
      await replyToNotification(uuid, renderCanaryFailureReply(getJobLinks()), { ccUserEmails })
    }
  }
}

function getCanaryState(result: JobResult, cordons: Cordon[] | undefined): CanaryState {
  if (result === 'canceled') {
    return 'canceled'
  }
  if (cordons) {
    return 'skipped'
  }
  return result === 'success' ? 'deployed' : 'failed'
}

function renderMessage(state: CanaryState, commits: CanaryCommit[], cordons?: Cordon[]) {
  return renderCanaryMessage({
    state,
    version: `${browserSdkVersion}-${getHeadSha().slice(0, 7)}`,
    commits,
    cordons,
    ...getJobLinks(),
    pipelineUrl: process.env.CI_PIPELINE_URL ?? '',
  })
}

function getHeadSha(): string {
  return process.env.CI_COMMIT_SHA ?? command`git rev-parse HEAD`.run().trim()
}

function getJobLinks() {
  return { jobName: process.env.CI_JOB_NAME ?? 'deploy-prod-canary', jobUrl: process.env.CI_JOB_URL ?? '' }
}

/**
 * Commit SHA of the live canary, from the version in the canary bundle (`<version>-<commit SHA>`).
 */
export async function fetchLiveCanarySha(): Promise<string | undefined> {
  try {
    const bundle = await (await fetchHandlingError(LIVE_CANARY_BUNDLE_URL)).text()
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

function readSavedNotification(): SavedNotification | undefined {
  if (!fs.existsSync(NOTIFICATION_FILE)) {
    return undefined
  }
  return JSON.parse(fs.readFileSync(NOTIFICATION_FILE, 'utf-8')) as SavedNotification
}
