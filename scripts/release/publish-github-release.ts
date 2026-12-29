import jsCorePackageJson from '../../packages/js-core/package.json' with { type: 'json' }
import { releaseVersion } from '../lib/browserSdkVersion.ts'
import { findGitHubRelease, publishGitHubRelease } from '../lib/gitUtils.ts'
import { printLog, runMain } from '../lib/executionUtils.ts'
import { sendDoraDeployments } from '../deploy/lib/doraDeployment.ts'

if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => main())
}

/**
 * Publish the GitHub releases of the version being deployed. release-please creates them as drafts
 * when the release pull request is merged, so they only become public once the deployment is done.
 */
export async function main(): Promise<void> {
  // Publish js-core first, so the Browser SDK release ends up marked as the latest one.
  await publishDraftRelease(`js-core-v${jsCorePackageJson.version}`, { makeLatest: false })

  const sdkTag = `v${releaseVersion}`
  const sdkReleaseStatus = await publishDraftRelease(sdkTag, { makeLatest: true })
  if (sdkReleaseStatus === 'not-found') {
    throw new Error(`No GitHub release found for ${sdkTag}: release-please should have created it as a draft`)
  }

  // A re-run of this job for an already published release is not a new deployment
  if (sdkReleaseStatus === 'already-published') {
    printLog('Skipping the DORA deployments, the release was already published.')
  } else {
    sendDoraDeployments()
  }
}

type ReleaseStatus = 'not-found' | 'already-published' | 'published'

/**
 * Publish the draft GitHub release of the given tag.
 */
async function publishDraftRelease(tag: string, { makeLatest }: { makeLatest: boolean }): Promise<ReleaseStatus> {
  const release = await findGitHubRelease(tag)
  if (!release) {
    printLog(`No GitHub release found for ${tag}`)
    return 'not-found'
  }

  if (!release.draft) {
    printLog(`GitHub release ${tag} is already published: ${release.html_url}`)
    return 'already-published'
  }

  const publishedRelease = await publishGitHubRelease(release.id, { makeLatest })
  printLog(`GitHub release published: ${publishedRelease.html_url}`)
  return 'published'
}
