import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const repositoryRoot = resolve(import.meta.dirname, '../..')

export const SALESFORCE_PACKAGE_DIR = resolve(repositoryRoot, 'packages/browser-rum-salesforce')
export const SDK_METADATA_PATH = resolve(SALESFORCE_PACKAGE_DIR, 'sdk-bundle.json')
export const SDK_BUNDLE_PATH = resolve(
  SALESFORCE_PACKAGE_DIR,
  'force-app/main/default/staticresources/datadog_rum_sdk.js'
)

export interface SdkBundleMetadata {
  version: string
  sha256: string
}

export function readSdkBundleMetadata(): SdkBundleMetadata {
  return JSON.parse(readFileSync(SDK_METADATA_PATH, 'utf8')) as SdkBundleMetadata
}

export function computeSha256(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex')
}

export function verifySdkBundleFile(bundlePath: string = SDK_BUNDLE_PATH): SdkBundleMetadata {
  if (!existsSync(bundlePath)) {
    throw new Error(`SDK bundle not found at ${bundlePath}. Run "yarn salesforce:prepare-package" first.`)
  }
  const metadata = readSdkBundleMetadata()
  const actualSha256 = computeSha256(readFileSync(bundlePath))
  if (actualSha256 !== metadata.sha256) {
    throw new Error(
      `SDK bundle SHA-256 mismatch for v${metadata.version}: expected ${metadata.sha256}, got ${actualSha256}`
    )
  }
  return metadata
}
