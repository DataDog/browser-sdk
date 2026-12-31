import assert from 'node:assert/strict'
import path from 'node:path'
import { before, beforeEach, describe, it, mock } from 'node:test'
import jsCorePackageJson from '../../packages/js-core/package.json' with { type: 'json' }
import { releaseVersion } from '../lib/browserSdkVersion.ts'
import type { GitHubRelease } from '../lib/gitUtils.ts'
import { mockModule } from '../deploy/lib/testHelpers.ts'

const SDK_TAG = `v${releaseVersion}`
const JS_CORE_TAG = `js-core-v${jsCorePackageJson.version}`

describe('publish-github-release', () => {
  const findGitHubReleaseMock = mock.fn<(tag: string) => Promise<GitHubRelease | undefined>>()
  const publishGitHubReleaseMock =
    mock.fn<(releaseId: number, options: { makeLatest: boolean }) => Promise<GitHubRelease>>()
  const sendDoraDeploymentsMock = mock.fn<() => void>()

  let main: () => Promise<void>
  let releases: GitHubRelease[]

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/gitUtils.ts'), {
      findGitHubRelease: findGitHubReleaseMock,
      publishGitHubRelease: publishGitHubReleaseMock,
    })
    await mockModule(path.resolve(import.meta.dirname, '../deploy/lib/doraDeployment.ts'), {
      sendDoraDeployments: sendDoraDeploymentsMock,
    })
    ;({ main } = await import('./publish-github-release.ts'))
  })

  beforeEach(() => {
    releases = []
    findGitHubReleaseMock.mock.resetCalls()
    publishGitHubReleaseMock.mock.resetCalls()
    sendDoraDeploymentsMock.mock.resetCalls()

    findGitHubReleaseMock.mock.mockImplementation((tag) =>
      Promise.resolve(releases.find((release) => release.tag_name === tag))
    )
    publishGitHubReleaseMock.mock.mockImplementation((releaseId) =>
      Promise.resolve({ ...releases.find((release) => release.id === releaseId)!, draft: false })
    )
  })

  function createRelease(id: number, tag: string, { draft }: { draft: boolean }): GitHubRelease {
    return { id, tag_name: tag, draft, html_url: `https://github.com/DataDog/browser-sdk/releases/tag/${tag}` }
  }

  function getPublishCalls() {
    return publishGitHubReleaseMock.mock.calls.map((call) => call.arguments)
  }

  it('publishes the js-core draft, then the SDK draft as the latest release', async () => {
    releases = [createRelease(1, SDK_TAG, { draft: true }), createRelease(2, JS_CORE_TAG, { draft: true })]

    await main()

    assert.deepEqual(getPublishCalls(), [
      [2, { makeLatest: false }],
      [1, { makeLatest: true }],
    ])
    assert.equal(sendDoraDeploymentsMock.mock.callCount(), 1)
  })

  it('does not publish releases that are already published', async () => {
    releases = [createRelease(1, SDK_TAG, { draft: false }), createRelease(2, JS_CORE_TAG, { draft: false })]

    await main()

    assert.deepEqual(getPublishCalls(), [])
    assert.equal(sendDoraDeploymentsMock.mock.callCount(), 0)
  })

  it('publishes the SDK draft when js-core has no release', async () => {
    releases = [createRelease(1, SDK_TAG, { draft: true })]

    await main()

    assert.deepEqual(getPublishCalls(), [[1, { makeLatest: true }]])
  })

  it('fails when the SDK has no release', async () => {
    releases = [createRelease(2, JS_CORE_TAG, { draft: true })]

    await assert.rejects(() => main(), new RegExp(`No GitHub release found for ${SDK_TAG}`))

    assert.deepEqual(getPublishCalls(), [[2, { makeLatest: false }]])
    assert.equal(sendDoraDeploymentsMock.mock.callCount(), 0)
  })
})
