import { browserSdkVersion } from '../lib/browserSdkVersion.ts'
import {
  findNotifications,
  replyToNotification,
  sendNotification,
  updateNotification,
  waitForDelivery,
} from '../lib/cindy.ts'
import { printLog, runMain } from '../lib/executionUtils.ts'
import { fetchPipelineJobs } from '../lib/gitlabJobs.ts'
import { getJobResult, ignoreNotificationErrors } from '../lib/notifyJob.ts'
import { readCordonSkip } from './lib/checkCordons.ts'
import {
  getReleaseSteps,
  getStepLabel,
  renderReleaseMessage,
  renderStepCordonedReply,
  renderStepFailedReply,
  renderStepRerunReply,
  type ReleaseStep,
  type StepStatus,
} from './lib/releaseMessage.ts'

/**
 * Keep one live Slack message per release, sent through CINDY. Each step of the deploy-auto pipeline
 * renders the whole message again from the GitLab jobs, so there is no state to store.
 * Usage:
 * node notify-release.ts start   # before_script of a release step
 * node notify-release.ts end     # after_script of a release step
 *
 * A notification never fails the job.
 */
export const CHANNELS = ['browser-sdk-deploy', 'rum-browser-sdk-ops']
const NOTIFICATION_TYPE = `browser-sdk-release-v${browserSdkVersion}`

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
  const { uuid, step } = await refreshReleaseMessage('running')
  if (step && step.attempt > 1) {
    await replyToNotification(uuid, renderStepRerunReply(step, process.env.GITLAB_USER_LOGIN))
  }
}

async function end(): Promise<void> {
  const result = getJobResult()
  const cordonSkip = result === 'failure' ? readCordonSkip() : undefined
  const label = getStepLabel(getJobName())

  if (result === 'success') {
    await refreshReleaseMessage('done')
  } else if (result === 'canceled') {
    await refreshReleaseMessage('canceled')
  } else if (cordonSkip) {
    const { uuid } = await refreshReleaseMessage('cordoned')
    await replyToNotification(uuid, renderStepCordonedReply(label, cordonSkip, getReleasePipelinesUrl()))
  } else {
    const { uuid } = await refreshReleaseMessage('failed')
    await replyToNotification(uuid, renderStepFailedReply(label, process.env.CI_JOB_URL ?? ''))
  }
}

/**
 * Update the release message, or send it when this is the first step of the release.
 */
async function refreshReleaseMessage(status: StepStatus): Promise<{ uuid: string; step: ReleaseStep | undefined }> {
  const jobName = getJobName()
  const steps = getReleaseSteps(await fetchPipelineJobs(), { jobName, status })
  const message = renderReleaseMessage(browserSdkVersion, steps)

  const [notification] = await findNotifications({ channel: CHANNELS[0], type: NOTIFICATION_TYPE })
  let uuid: string
  if (notification) {
    uuid = notification.uuid
    await updateNotification(uuid, message)
  } else {
    uuid = await sendNotification(message, { channels: CHANNELS, type: NOTIFICATION_TYPE })
    await waitForDelivery(uuid, CHANNELS.length)
  }
  printLog(`Release notification ${uuid}: ${jobName} ${status}`)

  return { uuid, step: steps.find((step) => step.label === getStepLabel(jobName)) }
}

function getJobName(): string {
  return process.env.CI_JOB_NAME ?? ''
}

/**
 * The pipelines of all the release tags, latest first: each has its deploy-manual child pipeline.
 */
function getReleasePipelinesUrl(): string {
  return `${process.env.CI_PROJECT_URL}/-/pipelines?scope=tags`
}
