import type { CindyMessage } from '../../lib/cindy.ts'
import type { Cordon } from './checkCordons.ts'

const REPOSITORY_URL = 'https://github.com/DataDog/browser-sdk'
const MAX_LISTED_COMMITS = 20

export type CanaryState = 'deployed' | 'failed' | 'skipped'

export interface CanaryCommit {
  sha: string
  subject: string
  authorEmail: string
}

export interface CanaryMessageParams {
  state: CanaryState
  /** Canary version, e.g. `7.22.0-b685515`. */
  version: string
  /** Commits deployed by this job: the commits after the live canary commit. */
  commits: CanaryCommit[]
  /** Cordons that skipped the deploy, for the `skipped` state. */
  cordons?: Cordon[]
  jobName: string
  jobUrl: string
  pipelineUrl: string
}

const TITLES: Record<CanaryState, string> = {
  deployed: '🚀 Canary deployed',
  failed: '🔴 Canary deploy failed',
  skipped: '⏭️ Canary deploy skipped',
}

export function renderCanaryMessage(params: CanaryMessageParams): CindyMessage {
  const descriptions = [formatCommits(params.commits)]

  if (params.state === 'failed') {
    descriptions.push(
      `${pluralize(params.commits.length, 'This PR is', 'These PRs are')} merged, but the canary deploy failed. Failed job: [${params.jobName}](${params.jobUrl})`
    )
  }

  if (params.state === 'skipped') {
    descriptions.push(...formatSkip(params.cordons ?? [], params.commits.length))
  }

  descriptions.push(`[Pipeline](${params.pipelineUrl})`)

  return { title: `${TITLES[params.state]} — ${params.version}`, descriptions }
}

/**
 * Emails to tag when the deploy fails: Datadog authors of the deployed commits, once each.
 */
export function getAuthorEmails(commits: CanaryCommit[]): string[] {
  return [...new Set(commits.map((commit) => commit.authorEmail.toLowerCase()))].filter((email) =>
    email.endsWith('@datadoghq.com')
  )
}

function formatCommits(commits: CanaryCommit[]): string {
  const lines = commits.slice(0, MAX_LISTED_COMMITS).map((commit) => `- ${formatCommit(commit)}`)
  if (commits.length > MAX_LISTED_COMMITS) {
    lines.push(`- … and ${commits.length - MAX_LISTED_COMMITS} more`)
  }
  return lines.join('\n')
}

/**
 * Format a squash commit `title (#1234)` as its title and a link to the PR, or to the commit when
 * the subject has no PR number.
 */
function formatCommit({ sha, subject }: CanaryCommit): string {
  const match = /^(.*?)\s*\(#(\d+)\)$/.exec(subject)
  if (match) {
    const [, title, prNumber] = match
    return `${title} [#${prNumber}](${REPOSITORY_URL}/pull/${prNumber})`
  }
  return `${subject} [${sha.slice(0, 7)}](${REPOSITORY_URL}/commit/${sha})`
}

/**
 * One list item per cordon: its description, name, author and incident.
 */
export function formatCordonLines(cordons: Cordon[]): string[] {
  return cordons.map((cordon) => {
    const details = [
      `cordon \`${cordon.name}\``,
      cordon.createdBy && `created by ${cordon.createdBy}`,
      cordon.incidentId,
    ]
      .filter(Boolean)
      .join(', ')
    return `- **${cordon.description || cordon.name}** (${details})`
  })
}

function formatSkip(cordons: Cordon[], commitCount: number): string[] {
  return [
    ['An active cordon blocks canary deploys:', ...formatCordonLines(cordons)].join('\n'),
    `${pluralize(commitCount, 'This PR is', 'These PRs are')} merged but not on canary. The first canary deploy after the freeze includes ${pluralize(commitCount, 'it', 'them')}.`,
  ]
}

function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural
}
