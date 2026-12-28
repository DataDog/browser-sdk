// Downloads the published @datadog/browser-rum Salesforce bundle from npm and verifies its SHA-256
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { command } from './lib/command.ts'
import { printLog, runMain } from './lib/executionUtils.ts'
import { fetchHandlingError } from './lib/fetchUtils.ts'
import { computeSha256, readSdkBundleMetadata, SDK_BUNDLE_PATH, verifySdkBundleFile } from './lib/salesforcePackage.ts'

runMain(async () => {
  const { values } = parseArgs({ options: { verify: { type: 'boolean', default: false } } })

  if (values.verify) {
    const metadata = verifySdkBundleFile()
    const status = command`git status --porcelain --untracked-files=normal`.run().trim()
    if (status) {
      throw new Error('Working tree has uncommitted changes or untracked files. Clean it before creating a version.')
    }
    printLog(`Verified SDK bundle v${metadata.version} (SHA-256: ${metadata.sha256}) on a clean working tree.`)
    return
  }

  const metadata = readSdkBundleMetadata()
  printLog(`Fetching @datadog/browser-rum@${metadata.version} from npm...`)

  const registryResponse = await fetchHandlingError(
    `https://registry.npmjs.org/@datadog/browser-rum/${metadata.version}`
  )
  const packageInfo = (await registryResponse.json()) as { dist: { tarball: string } }
  const tarballResponse = await fetchHandlingError(packageInfo.dist.tarball)
  const tarballBuffer = Buffer.from(await tarballResponse.arrayBuffer())

  const tempDir = mkdtempSync(resolve(tmpdir(), 'dd-sf-sdk-'))
  try {
    const tarballPath = resolve(tempDir, 'package.tgz')
    writeFileSync(tarballPath, tarballBuffer)

    const bundleBuffer = execFileSync('tar', ['-xOf', tarballPath, 'package/bundle/datadog-rum-salesforce.js'], {
      maxBuffer: 10 * 1024 * 1024,
    })
    const actualSha256 = computeSha256(bundleBuffer)
    if (actualSha256 !== metadata.sha256) {
      throw new Error(
        `Downloaded @datadog/browser-rum@${metadata.version} bundle SHA-256 mismatch: expected ${metadata.sha256}, got ${actualSha256}`
      )
    }

    writeFileSync(SDK_BUNDLE_PATH, bundleBuffer)
    printLog(`Prepared ${SDK_BUNDLE_PATH} (v${metadata.version}, SHA-256: ${actualSha256}).`)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
})
