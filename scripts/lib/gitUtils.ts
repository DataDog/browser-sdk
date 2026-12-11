import { command } from './command.ts'
import {
  getGithubReadToken,
  getGithubReleaseToken,
  getGithubPullRequestToken,
  getGithubCommitToken,
  type OctoStsToken,
} from './secrets.ts'
import { FetchError, fetchHandlingError, findError } from './executionUtils.ts'

interface GitHubPR {
  // eslint-disable-next-line id-denylist
  number: number
  title: string
  body: string
  base: {
    ref: string
  }
}

export interface GitHubRelease {
  id: number
  html_url: string
  tag_name: string
  draft: boolean
}

interface GitHubWorkflowDispatch {
  workflow_run_id: number
  html_url: string
}

export interface GitHubWorkflowRun {
  status: string
  conclusion: string | null
  html_url: string
}

interface GitHubReleaseParams {
  version: string
  body: string
}

export async function fetchPR(localBranch: string): Promise<GitHubPR | null> {
  using readToken = getGithubReadToken()
  const pr = await callGitHubApi<GitHubPR[]>('GET', `pulls?head=DataDog:${localBranch}`, readToken)
  if (pr && pr.length > 1) {
    throw new Error('Multiple pull requests found for the branch')
  }
  return pr ? pr[0] : null
}

/**
 * Create a GitHub release.
 *
 * @param params - The parameters for the GitHub release.
 * @param params.version - The version to create a release for.
 * @param params.body - The body of the release.
 */
export async function createGitHubRelease({ version, body }: GitHubReleaseParams): Promise<GitHubRelease> {
  using readToken = getGithubReadToken()
  try {
    await callGitHubApi('GET', `releases/tags/${version}`, readToken)
    throw new Error(`Release ${version} already exists`)
  } catch (error) {
    const fetchError = findError(error, FetchError)
    if (fetchError?.response.status !== 404) {
      throw error
    }
  }

  // content write
  using releaseToken = getGithubReleaseToken()
  return await callGitHubApi<GitHubRelease>('POST', 'releases', releaseToken, {
    tag_name: version,
    name: version,
    body,
  })
}

/**
 * Find a GitHub release by its tag, including draft releases. Only the 10 most recent releases are
 * considered, which is enough to find the release being deployed.
 *
 * @param tag - The tag of the release, e.g. `v1.2.3`.
 */
export async function findGitHubRelease(tag: string): Promise<GitHubRelease | undefined> {
  // Draft releases are only listed for tokens with push access, and `GET releases/tags/{tag}`
  // ignores them.
  using releaseToken = getGithubReleaseToken()
  const releases = await callGitHubApi<GitHubRelease[]>('GET', 'releases?per_page=10', releaseToken)
  return releases.find((release) => release.tag_name === tag)
}

/**
 * Publish a draft GitHub release.
 *
 * @param releaseId - The id of the draft release.
 * @param options - Publication options.
 * @param options.makeLatest - Whether the release should be marked as the latest release.
 */
export async function publishGitHubRelease(
  releaseId: number,
  { makeLatest }: { makeLatest: boolean }
): Promise<GitHubRelease> {
  using releaseToken = getGithubReleaseToken()
  return await callGitHubApi<GitHubRelease>('PATCH', `releases/${releaseId}`, releaseToken, {
    draft: false,
    make_latest: makeLatest ? 'true' : 'false',
  })
}

/**
 * Dispatch a workflow on the given ref, and return the created run. GitHub returns no run (204) when
 * `return_run_details` is not supported.
 */
export function dispatchWorkflow(
  workflow: string,
  ref: string,
  token: OctoStsToken
): Promise<GitHubWorkflowDispatch | undefined> {
  return callGitHubApi<GitHubWorkflowDispatch | undefined>('POST', `actions/workflows/${workflow}/dispatches`, token, {
    ref,
    return_run_details: true,
  })
}

export function fetchWorkflowRun(runId: number, token: OctoStsToken): Promise<GitHubWorkflowRun> {
  return callGitHubApi<GitHubWorkflowRun>('GET', `actions/runs/${runId}`, token)
}

export function createPullRequest(mainBranch: string, labels?: string[]) {
  using token = getGithubPullRequestToken()
  command`gh auth login --with-token`.withInput(token.value).run()
  const labelArgs = labels?.flatMap((label) => ['--label', label]) ?? []
  const pullRequestUrl = command`gh pr create --fill --base ${mainBranch} ${labelArgs}`.run()
  return pullRequestUrl.trim()
}

/**
 * Push the current HEAD commit to a remote branch as a signed (Verified) commit, using
 * commit-headless to create it through the GitHub API instead of a plain `git push`. Since the
 * remote commit is re-signed, its SHA differs from the local one: `--reset` resets the local
 * branch to it, so callers (e.g. `gh pr create` or subsequent branch refs) see the signed SHA.
 */
export function pushSignedCommit(branch: string, { createBranch = true }: { createBranch?: boolean } = {}): void {
  // `--create-branch` has no default branch point, so `--head-sha` must be given explicitly: the
  // parent of HEAD, i.e. the commit the local branch was created from.
  const headSha = command`git rev-parse HEAD^`.run().trim()
  const createBranchArgs = createBranch ? ['--create-branch'] : []

  using token = getGithubCommitToken()
  command`commit-headless push -T DataDog/browser-sdk --branch ${branch} ${createBranchArgs} --head-sha ${headSha} --reset`
    .withEnvironment({ GITHUB_TOKEN: token.value })
    .withLogs()
    .run()
  if (createBranch) {
    command`git branch --set-upstream-to=origin/${branch} ${branch}`.run()
  }
}

/**
 * Create or force-update a remote branch ref to point at `sha` through the GitHub API.
 */
export async function forceUpdateBranchRef(branch: string, sha: string): Promise<void> {
  using token = getGithubCommitToken()
  try {
    await callGitHubApi('POST', 'git/refs', token, {
      ref: `refs/heads/${branch}`,
      sha,
    })
  } catch (error) {
    const fetchError = findError(error, FetchError)
    if (fetchError?.response.status !== 422) {
      throw error
    }
    await callGitHubApi('PATCH', `git/refs/heads/${branch}`, token, {
      sha,
      force: true,
    })
  }
}

export function getLastCommonCommit(baseBranch: string): string {
  try {
    command`git fetch --depth=100 origin ${baseBranch}`.run()
    const commandOutput = command`git merge-base origin/${baseBranch} HEAD`.run()
    return commandOutput.trim()
  } catch (error) {
    throw new Error('Failed to get last common commit', { cause: error })
  }
}

export function initGitConfig(repository: string): void {
  command`git config user.email ci.browser-sdk@datadoghq.com`.run()
  command`git config user.name ci.browser-sdk`.run()
  command`git remote set-url origin ${repository}`.run()
}
export const LOCAL_BRANCH = process.env.CI_COMMIT_REF_NAME

async function callGitHubApi<T>(method: string, path: string, token: OctoStsToken, body?: any): Promise<T> {
  try {
    const response = await fetchHandlingError(`https://api.github.com/repos/DataDog/browser-sdk/${path}`, {
      method,
      headers: {
        Authorization: `token ${token.value}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    // Some endpoints return no content (204)
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  } catch (error) {
    throw new Error(`Failed to call GitHub API: ${method} ${path}`, { cause: error })
  }
}
