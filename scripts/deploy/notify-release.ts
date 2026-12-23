import { browserSdkVersion } from '../lib/browserSdkVersion.ts'
import {
  findNotifications,
  replyToNotification,
  sendNotification,
  updateNotification,
  type CindyMessage,
} from '../lib/cindy.ts'
import { printLog, runMain } from '../lib/executionUtils.ts'
import { getJobResult, ignoreNotificationErrors } from '../lib/notifyJob.ts'
import { readCordonSkip } from './lib/checkCordons.ts'
import {
  createReleaseSteps,
  getStepLabel,
  isReleaseStepId,
  parseReleaseSteps,
  renderReleaseMessage,
  renderStepFailedReply,
  renderStepRerunReply,
  renderStepSkippedReply,
  type ReleaseStepId,
  type ReleaseSteps,
  type StepStatus,
} from './lib/releaseMessage.ts'

/**
 * Keep one live Slack message per release, sent through CINDY. Each release step updates its line.
 * Usage:
 * node notify-release.ts start <step>   # before_script of a release step
 * node notify-release.ts end <step>     # after_script of a release step
 * node notify-release.ts finish         # last job of deploy-auto: mark the unfinished steps as failed
 *
 * The deploy-auto and deploy-manual pipelines of a release update the same message: the script
 * finds it by its notification type, which contains the version. A notification never fails the job.
 */
export const CHANNELS = ['browser-sdk-deploy', 'rum-browser-sdk-ops']
const FINISHED_STATUSES: StepStatus[] = ['done', 'failed', 'skipped', 'canceled']

interface ReleaseNotification {
  uuid: string
  steps: ReleaseSteps
}

if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => ignoreNotificationErrors(() => main(...process.argv.slice(2))))
}

export function main(action?: string, step?: string): Promise<void> {
  if (action === 'finish') {
    return finish()
  }
  if (action !== 'start' && action !== 'end') {
    return Promise.reject(new Error(`Unknown action "${action}", expected "start", "end" or "finish"`))
  }
  if (!isReleaseStepId(step)) {
    // e.g. optional_step-deploy-to-new-datacenter, which is not a release step
    printLog(`No release step "${step ?? ''}", no release notification.`)
    return Promise.resolve()
  }
  return action === 'start' ? start(step) : end(step)
}

async function start(step: ReleaseStepId): Promise<void> {
  const notification = await findReleaseNotification()
  const steps = notification?.steps ?? createReleaseSteps()
  const previous = steps[step]
  const isRerun = FINISHED_STATUSES.includes(previous.status)
  const user = process.env.GITLAB_USER_LOGIN

  steps[step] = {
    status: 'running',
    attempt: isRerun ? previous.attempt + 1 : previous.attempt,
    jobUrl: process.env.CI_JOB_URL,
    manualBy: process.env.RELEASE_PIPELINE === 'deploy-manual' ? user : undefined,
  }
  const uuid = await saveReleaseNotification(notification, steps)

  if (isRerun) {
    await replyToNotification(uuid, renderStepRerunReply(step, steps[step], user))
  }
}

async function end(step: ReleaseStepId): Promise<void> {
  const notification = await findReleaseNotification()
  const steps = notification?.steps ?? createReleaseSteps()
  const result = getJobResult()
  const cordons = result === 'canceled' ? undefined : readCordonSkip()
  const status: StepStatus =
    result === 'canceled' ? 'canceled' : cordons ? 'skipped' : result === 'success' ? 'done' : 'failed'
  const jobUrl = process.env.CI_JOB_URL ?? ''

  steps[step] = { ...steps[step], status, jobUrl: jobUrl || steps[step].jobUrl }
  const uuid = await saveReleaseNotification(notification, steps)
  printLog(`Release notification ${uuid}: ${getStepLabel(step)} ${status}`)

  if (status === 'failed') {
    await replyToNotification(uuid, renderStepFailedReply(step, jobUrl))
  } else if (status === 'skipped') {
    await replyToNotification(uuid, renderStepSkippedReply(step, cordons ?? [], getReleasePipelinesUrl()))
  }
}

async function finish(): Promise<void> {
  const notification = await findReleaseNotification()
  if (!notification) {
    printLog('No release notification to finish.')
    return
  }

  const { steps } = notification
  const unfinished = (Object.keys(steps) as ReleaseStepId[]).filter((id) => steps[id].status === 'running')
  if (unfinished.length === 0) {
    return
  }
  // The job of these steps stopped without its after_script (e.g. a runner failure).
  for (const id of unfinished) {
    steps[id] = { ...steps[id], status: 'failed' }
  }
  await saveReleaseNotification(notification, steps)
  printLog(`Marked as failed: ${unfinished.map(getStepLabel).join(', ')}`)
}

async function findReleaseNotification(): Promise<ReleaseNotification | undefined> {
  const [notification] = await findNotifications({ channel: CHANNELS[0], type: getNotificationType() })
  if (!notification) {
    return undefined
  }
  return { uuid: notification.uuid, steps: parseReleaseSteps(notification.descriptions) }
}

/**
 * Update the release message, or send it when this is the first step of the release.
 */
async function saveReleaseNotification(
  notification: ReleaseNotification | undefined,
  steps: ReleaseSteps
): Promise<string> {
  const message: CindyMessage = renderReleaseMessage(browserSdkVersion, steps)
  if (notification) {
    await updateNotification(notification.uuid, message)
    return notification.uuid
  }
  return sendNotification(message, { channels: CHANNELS, type: getNotificationType() })
}

function getNotificationType(): string {
  return `browser-sdk-release-v${browserSdkVersion}`
}

/**
 * The pipelines of the release tag: the deploy-manual child pipeline is there.
 */
function getReleasePipelinesUrl(): string {
  const projectUrl = process.env.CI_PROJECT_URL ?? 'https://gitlab.ddbuild.io/DataDog/browser-sdk'
  const ref = process.env.CI_COMMIT_TAG ?? process.env.CI_COMMIT_REF_NAME ?? `v${browserSdkVersion}`
  return `${projectUrl}/-/pipelines?ref=${encodeURIComponent(ref)}`
}
