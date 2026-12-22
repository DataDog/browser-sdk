// The CI job runs this script without installing the dependencies. Thus, only import Node.js
// built-in modules here, directly or through other files.
import { printError, printLog, runMain } from '../lib/executionUtils.ts'
import { findMissingPackages, findPublicPackageNames } from './lib/npmRegistry.ts'

const RUNBOOK_URL =
  'https://datadoghq.atlassian.net/wiki/spaces/CS0/pages/1509917362/Dev+release+workflow#Publish-to-NPM'

/**
 * Fail when a public package is not on npm yet. npm trusted publishing (OIDC) works only for a
 * package that exists on npm, so the release would fail to publish it.
 * Usage:
 * node scripts/release/check-npm-packages.ts
 */
if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => main())
}

export async function main(): Promise<void> {
  const missingPackages = await findMissingPackages(findPublicPackageNames())

  if (missingPackages.length > 0) {
    printError(formatMissingPackagesMessage(missingPackages))
    process.exit(1)
  }

  printLog('All public packages are on npm.')
}

export function formatMissingPackagesMessage(missingPackages: string[]): string {
  return [
    'These public packages are not on npm yet:',
    ...missingPackages.map((packageName) => `  - ${packageName}`),
    '',
    'The release publishes npm packages with trusted publishing (OIDC), which works only for a package',
    'that is already on npm.',
    '',
    '1. Keep a new package private until its first release: set `"private": true` in its',
    '   package.json, and remove its `version` and its `extra-files` entry in',
    '   release-please-config.json (like @datadog/browser-debugger).',
    '2. Just before a planned release, open a PR that makes the package public (revert step 1).',
    '   Log in to npm as the `datadog` account (credentials in the `Shared-Robot-NPM-frontend`',
    '   1Password vault) and run `node scripts/release/setup-npm-packages.ts`: it publishes a',
    '   placeholder and adds the trusted publisher. Then merge the PR and release.',
    '',
    ...formatBox([
      'WARNING: RELEASE WITHIN 2 DAYS AFTER YOU RUN setup-npm-packages.ts',
      '',
      'A new trusted publisher expires if no publish succeeds within 2 days.',
      'If it expires, the release fails to publish the package.',
      'Thus, run the script only when you are ready to merge and release.',
      'If it expired, delete it in the npm package settings and run the script again.',
    ]),
    '',
    `Runbook: ${RUNBOOK_URL}`,
  ].join('\n')
}

function formatBox(lines: string[]): string[] {
  const width = Math.max(...lines.map((line) => line.length))
  const border = `+${'-'.repeat(width + 2)}+`
  return [border, ...lines.map((line) => `| ${line.padEnd(width)} |`), border]
}
