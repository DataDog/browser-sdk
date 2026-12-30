import { slackLink, type CindyMessage } from '../../lib/cindy.ts'
import type { GitlabJob } from '../../lib/gitlabJobs.ts'
import { formatCordonLines } from './canaryMessage.ts'
import type { CordonSkip } from './checkCordons.ts'

const REPOSITORY_URL = 'https://github.com/DataDog/browser-sdk'

/**
 * Jobs of the deploy-auto pipeline, in order, with their label in the release message.
 */
const STEP_LABELS: Record<string, string> = {
  'step-1_deploy-prod-minor-dcs': 'Minor DCs',
  'step-2_deploy-prod-private-regions': 'Private regions',
  'step-3_deploy-prod-eu1': 'EU1',
  'step-4_deploy-prod-us1': 'US1',
  'step-5_deploy-prod-gov': 'Gov',
  'step-6_publish-npm': 'npm',
  'step-7_publish-developer-extension': 'Developer extension',
  'step-8_publish-github-release': 'GitHub release',
}

export type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'cordoned' | 'canceled'

export interface ReleaseStep {
  label: string
  status: StepStatus
  /** 1 for the first run, then +1 for each rerun. */
  attempt: number
  /** Last job that ran the step. */
  jobUrl?: string
}

const STATUS_EMOJIS: Record<StepStatus, string> = {
  pending: '⚪',
  running: '⏳',
  done: '✅',
  failed: '❌',
  cordoned: '⚠️',
  canceled: '⏹️',
}

/**
 * Release steps, from the jobs of the deploy-auto pipeline. GitLab still sees the current job as
 * running in its `after_script`, so `current` gives its status.
 */
export function getReleaseSteps(jobs: GitlabJob[], current: { jobName: string; status: StepStatus }): ReleaseStep[] {
  return Object.entries(STEP_LABELS).map(([jobName, label]) => {
    const attempts = jobs.filter((job) => job.name === jobName).sort((a, b) => a.id - b.id)
    const lastJob = attempts.at(-1)
    const status = jobName === current.jobName ? current.status : lastJob ? getStepStatus(lastJob) : 'pending'
    return {
      label,
      status,
      attempt: Math.max(attempts.length, 1),
      jobUrl: status === 'pending' ? undefined : lastJob?.web_url,
    }
  })
}

export function getStepLabel(jobName: string): string {
  return STEP_LABELS[jobName] ?? jobName
}

function getStepStatus({ status, allow_failure: allowFailure }: GitlabJob): StepStatus {
  switch (status) {
    case 'running':
      return 'running'
    case 'success':
      return 'done'
    case 'failed':
      // The only allowed failure is CORDON_SKIP_EXIT_CODE
      return allowFailure ? 'cordoned' : 'failed'
    case 'canceling':
    case 'canceled':
      return 'canceled'
    default:
      return 'pending'
  }
}

/**
 * The live release message: a title with the global state, then one line per step.
 */
export function renderReleaseMessage(version: string, steps: ReleaseStep[]): CindyMessage {
  return {
    title: renderTitle(version, steps),
    descriptions: [
      steps.map(renderStepLine).join('\n'),
      [
        slackLink(`${REPOSITORY_URL}/blob/v${version}/CHANGELOG.md`, 'Changelog'),
        slackLink(`${REPOSITORY_URL}/releases/tag/v${version}`, 'GitHub release'),
      ].join(' · '),
    ],
  }
}

function renderTitle(version: string, steps: ReleaseStep[]): string {
  const find = (status: StepStatus) => steps.find((step) => step.status === status)
  const release = `Release v${version}`

  const failed = find('failed')
  if (failed) {
    return `🔴 ${release} blocked at ${failed.label}`
  }
  const canceled = find('canceled')
  if (canceled) {
    return `⏹️ ${release} stopped at ${canceled.label}`
  }
  if (find('running') || find('pending')) {
    return `🚀 ${release} in progress`
  }
  if (find('cordoned')) {
    return `⚠️ ${release} released, except on cordoned datacenters`
  }
  return `✅ ${release} released`
}

function renderStepLine({ label, status, attempt, jobUrl }: ReleaseStep): string {
  return [
    `${STATUS_EMOJIS[status]} ${jobUrl ? slackLink(jobUrl, label) : label}`,
    status === 'cordoned' && 'cordon, see thread',
    attempt > 1 && `attempt ${attempt}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

export function renderStepFailedReply(label: string, jobUrl: string): CindyMessage {
  return {
    title: `❌ ${label} failed`,
    descriptions: [`Please check the failed job: ${slackLink(jobUrl, label)}`],
  }
}

export function renderStepCordonedReply(label: string, skip: CordonSkip, pipelinesUrl: string): CindyMessage {
  const { cordons, skippedDatacenters = [], deployedDatacenters = [] } = skip
  return {
    title: `⚠️ ${label} ${deployedDatacenters.length > 0 ? 'partly skipped' : 'skipped'} by a cordon`,
    descriptions: [
      [
        `Skipped: ${skippedDatacenters.join(', ')}`,
        deployedDatacenters.length > 0 && `Deployed: ${deployedDatacenters.join(', ')}`,
        ...formatCordonLines(cordons),
      ]
        .filter(Boolean)
        .join('\n'),
      `After the freeze, run the same step from the deploy-manual pipeline of this release: ${slackLink(pipelinesUrl, 'release pipelines')}, unless a newer release was already deployed there. The release message does not show the manual runs.`,
    ],
  }
}

export function renderStepRerunReply({ label, attempt, jobUrl }: ReleaseStep, user: string | undefined): CindyMessage {
  return {
    title: `🔁 ${label} restarted${user ? ` by ${user}` : ''} (attempt ${attempt})`,
    descriptions: jobUrl ? [slackLink(jobUrl, 'Job')] : [],
  }
}
