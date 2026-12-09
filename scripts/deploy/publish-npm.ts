// This script runs in the job that holds the npm OIDC token. This job does not install the
// dependencies, so that no third-party code can use the token. Thus, only import Node.js built-in
// modules here, directly or through other files (for example, the `command` helper imports `undici`).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { MANIFEST_FILE, type PackedPackage } from './lib/npmPackages.ts'

/**
 * Publish the tarballs made by `pack-npm.ts`, in the order of the manifest. Versions already on npm
 * are skipped, thus a retry is safe.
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

  const packages = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST_FILE), 'utf-8')) as PackedPackage[]

  for (const { name, version, file } of packages) {
    if (isPublished(name, version)) {
      console.log(`Skipping ${name}@${version}: already published`)
      continue
    }

    console.log(`Publishing ${name}@${version}${dryRun ? ' (dry run)' : ''}`)
    try {
      execFileSync(
        'npm',
        ['publish', path.resolve(dir, file), '--access', 'public', '--provenance', ...(dryRun ? ['--dry-run'] : [])],
        { stdio: 'inherit' }
      )
    } catch (error) {
      throw new Error(
        `Failed to publish ${name}@${version}. Check the trusted publisher settings of the package on ` +
          'npmjs.com (repository DataDog/browser-sdk, workflow publish-npm.yml, environment npm-publish) and retry.',
        { cause: error as Error }
      )
    }
  }
}

function isPublished(name: string, version: string): boolean {
  try {
    const output = execFileSync('npm', ['view', `${name}@${version}`, 'version'], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return output.trim() === version
  } catch (error) {
    // npm fails with E404 when the version, or the whole package, is not on npm
    if (String((error as { stderr?: unknown }).stderr).includes('E404')) {
      return false
    }
    throw error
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
