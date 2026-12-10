// This script runs in the job that holds the npm OIDC token. This job does not install the
// dependencies, so that no third-party code can use the token. Thus, only import Node.js built-in
// modules here, directly or through other files (for example, the `command` helper imports `undici`).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { findPublicPackageNames, getTarballName, MANIFEST_FILE } from './lib/npmPackages.ts'

const REPOSITORY_DIRECTORY = path.resolve(import.meta.dirname, '../..')
const ALREADY_PUBLISHED_ERROR = 'You cannot publish over the previously published versions'

/**
 * Publish the tarballs made by `pack-npm.ts`, in the order of the manifest. Versions already on npm
 * are skipped, thus a retry is safe.
 *
 * The pack job runs dependency code, thus this script only takes the publish order from it: the
 * package list comes from the checkout, and the tarball paths come from the package names. npm runs
 * no lifecycle scripts.
 *
 * No auth token is set: in GitHub Actions, npm exchanges the workflow OIDC token for a short-lived
 * npm token (npm trusted publishing). For the first publish of a new package, publish it with a token
 * instead.
 * Usage:
 * node publish-npm.ts --dir <directory> [--dry-run]
 */
if (!process.env.NODE_TEST_CONTEXT) {
  runMain(main)
}

export function main(args = process.argv.slice(2)): void {
  const {
    values: { dir, 'dry-run': dryRun },
  } = parseArgs({
    args,
    options: {
      dir: { type: 'string', default: 'npm-packages' },
      'dry-run': { type: 'boolean', default: false },
    },
  })

  const packageNames = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST_FILE), 'utf-8')) as unknown
  checkPackageNames(packageNames, findPublicPackageNames(REPOSITORY_DIRECTORY))

  for (const name of packageNames) {
    // Absolute path: npm reads a relative path like `npm-packages/x.tgz` as a GitHub repository
    const tarball = path.resolve(dir, getTarballName(name))
    if (!fs.lstatSync(tarball, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`The tarball of ${name} is missing or is not a file: ${tarball}`)
    }

    console.log(`Publishing ${name}${dryRun ? ' (dry run)' : ''}`)
    const { status, stdout, stderr, error } = spawnSync(
      'npm',
      ['publish', tarball, '--access', 'public', '--provenance', '--ignore-scripts', ...(dryRun ? ['--dry-run'] : [])],
      { encoding: 'utf-8' }
    )
    process.stdout.write(stdout ?? '')
    process.stderr.write(stderr ?? '')

    if (status === 0) {
      continue
    }
    if (stderr?.includes(ALREADY_PUBLISHED_ERROR)) {
      console.log(`Skipping ${name}: this version is already published`)
      continue
    }
    throw new Error(
      `Failed to publish ${name}. Check the trusted publisher settings of the package on npmjs.com ` +
        '(repository DataDog/browser-sdk, workflow publish-npm.yml, environment npm-publish) and retry.',
      { cause: error ?? new Error(`npm publish exited with status ${status}`) }
    )
  }
}

/**
 * Make sure that the manifest lists the public packages of the checkout, each one time.
 */
function checkPackageNames(packageNames: unknown, expectedNames: string[]): asserts packageNames is string[] {
  const expected = [...expectedNames].sort()
  const actual = Array.isArray(packageNames) ? packageNames.map(String).sort() : undefined
  if (actual?.join('\n') !== expected.join('\n')) {
    throw new Error(
      'The manifest does not list the public packages of the checkout.\n' +
        `Expected: ${expected.join(', ')}\nGot: ${JSON.stringify(packageNames)}`
    )
  }
}

// Same as `runMain` from `executionUtils.ts`, which imports `undici`
function runMain(mainFunction: () => void): void {
  try {
    mainFunction()
  } catch (error) {
    console.error('\nScript exited with error:', error)
    process.exit(1)
  }
}
