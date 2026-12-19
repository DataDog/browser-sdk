import { slackLink, type CindyMessage } from '../../lib/cindy.ts'
import { formatCordonLines } from './canaryMessage.ts'
import type { Cordon } from './checkCordons.ts'

const REPOSITORY_URL = 'https://github.com/DataDog/browser-sdk'

/**
 * The release steps, in the order of the deploy-auto pipeline. The `id` is the RELEASE_STEP
 * variable of the job.
 */
export const RELEASE_STEPS = [
  { id: 'minor-dcs', label: 'Minor DCs' },
  { id: 'private-regions', label: 'Private regions' },
  { id: 'eu1', label: 'EU1' },
  { id: 'us1', label: 'US1' },
  { id: 'gov', label: 'Gov' },
  { id: 'npm', label: 'npm' },
  { id: 'developer-extension', label: 'Developer extension' },
  { id: 'github-release', label: 'GitHub release' },
] as const

export type ReleaseStepId = (typeof RELEASE_STEPS)[number]['id']

export type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped' | 'canceled'

export interface StepState {
  status: StepStatus
  /** 1 for the first run, then +1 for each rerun. */
  attempt: number
  /** Last job that ran the step. */
  jobUrl?: string
  /** GitLab login of the person who ran the step from the deploy-manual pipeline. */
  manualBy?: string
}

export type ReleaseSteps = Record<ReleaseStepId, StepState>

const STATUS_EMOJIS: Record<StepStatus, string> = {
  pending: '⚪',
  running: '⏳',
  done: '✅',
  failed: '❌',
  skipped: '⏭️',
  canceled: '⏹️',
}

const SEPARATOR = ' · '

export function isReleaseStepId(id: string | undefined): id is ReleaseStepId {
  return RELEASE_STEPS.some((step) => step.id === id)
}

export function getStepLabel(id: ReleaseStepId): string {
  return RELEASE_STEPS.find((step) => step.id === id)!.label
}

export function createReleaseSteps(): ReleaseSteps {
  return Object.fromEntries(RELEASE_STEPS.map(({ id }) => [id, { status: 'pending', attempt: 1 }])) as ReleaseSteps
}

/**
 * The live release message: a title with the global state, then one line per step.
 *
 * The message is the only storage of the release state: `parseReleaseSteps` reads the step lines
 * back, so keep both functions in sync.
 */
export function renderReleaseMessage(version: string, steps: ReleaseSteps): CindyMessage {
  return {
    title: renderTitle(version, steps),
    descriptions: [
      RELEASE_STEPS.map(({ id }) => renderStepLine(id, steps[id])).join('\n'),
      [
        slackLink(`${REPOSITORY_URL}/blob/v${version}/CHANGELOG.md`, 'Changelog'),
        slackLink(`${REPOSITORY_URL}/releases/tag/v${version}`, 'GitHub release'),
      ].join(SEPARATOR),
    ],
  }
}

function renderTitle(version: string, steps: ReleaseSteps): string {
  const statuses = RELEASE_STEPS.map(({ id }) => ({ id, status: steps[id].status }))
  const find = (status: StepStatus) => statuses.find((step) => step.status === status)
  const release = `Release v${version}`

  const failed = find('failed')
  if (failed) {
    return `🔴 ${release} blocked at ${getStepLabel(failed.id)}`
  }
  if (find('running')) {
    return `🚀 ${release} in progress`
  }
  const canceled = find('canceled')
  if (canceled) {
    return `⏹️ ${release} stopped at ${getStepLabel(canceled.id)}`
  }
  if (find('pending')) {
    return `🚀 ${release} in progress`
  }
  const skippedCount = statuses.filter((step) => step.status === 'skipped').length
  if (skippedCount > 0) {
    return `⚠️ ${release} released, ${skippedCount} ${skippedCount === 1 ? 'step' : 'steps'} skipped`
  }
  return `✅ ${release} released`
}

function renderStepLine(id: ReleaseStepId, { status, attempt, jobUrl, manualBy }: StepState): string {
  const label = getStepLabel(id)
  const parts = [`${STATUS_EMOJIS[status]} ${jobUrl ? slackLink(jobUrl, label) : label}`]
  if (attempt > 1) {
    parts.push(`attempt ${attempt}`)
  }
  if (manualBy) {
    parts.push(`run manually by ${manualBy}`)
  }
  return parts.join(SEPARATOR)
}

/**
 * Read the step states back from the descriptions of a release message. A step without a line
 * is pending.
 */
export function parseReleaseSteps(descriptions: string[]): ReleaseSteps {
  const steps = createReleaseSteps()
  const lines = descriptions.flatMap((description) => description.split('\n'))

  for (const line of lines) {
    const step = parseStepLine(line)
    if (step) {
      steps[step.id] = step.state
    }
  }
  return steps
}

function parseStepLine(line: string): { id: ReleaseStepId; state: StepState } | undefined {
  const [head, ...suffixes] = line.split(SEPARATOR)
  const status = (Object.keys(STATUS_EMOJIS) as StepStatus[]).find((key) => head.startsWith(`${STATUS_EMOJIS[key]} `))
  if (!status) {
    return
  }

  const labelPart = head.slice(STATUS_EMOJIS[status].length + 1)
  const link = /^<([^|>]+)\|([^>]+)>$/.exec(labelPart)
  const label = link ? link[2] : labelPart
  const step = RELEASE_STEPS.find((releaseStep) => releaseStep.label === label)
  if (!step) {
    return
  }

  const state: StepState = { status, attempt: 1 }
  if (link) {
    state.jobUrl = link[1]
  }
  for (const suffix of suffixes) {
    const attempt = /^attempt (\d+)$/.exec(suffix)
    if (attempt) {
      state.attempt = Number(attempt[1])
    }
    const manual = /^run manually by (.+)$/.exec(suffix)
    if (manual) {
      state.manualBy = manual[1]
    }
  }
  return { id: step.id, state }
}

export function renderStepFailedReply(id: ReleaseStepId, jobUrl: string): CindyMessage {
  return {
    title: `❌ ${getStepLabel(id)} failed`,
    descriptions: [`Please check the failed job: ${slackLink(jobUrl, getStepLabel(id))}`],
  }
}

export function renderStepSkippedReply(id: ReleaseStepId, cordons: Cordon[], pipelinesUrl: string): CindyMessage {
  return {
    title: `⏭️ ${getStepLabel(id)} skipped`,
    descriptions: [
      ['An active cordon blocks this deploy:', ...formatCordonLines(cordons)].join('\n'),
      `After the freeze, run the same step from the deploy-manual pipeline of this release: ${slackLink(pipelinesUrl, 'release pipelines')}`,
    ],
  }
}

export function renderStepRerunReply(id: ReleaseStepId, state: StepState, user: string | undefined): CindyMessage {
  return {
    title: `🔁 ${getStepLabel(id)} restarted${user ? ` by ${user}` : ''} (attempt ${state.attempt})`,
    descriptions: state.jobUrl ? [slackLink(state.jobUrl, 'Job')] : [],
  }
}
