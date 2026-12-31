// This script runs in the job that holds the npm OIDC token. This job does not install the
// dependencies, so that no third-party code can use the token. Thus, only import Node.js built-in
// modules here, directly or through other files. `publish-npm.spec.ts` checks it.
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { printLog, runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { getTarballName, MANIFEST_FILE } from './lib/npmPackages.ts'

const ALREADY_PUBLISHED_ERROR = 'You cannot publish over the previously published versions'

/**
 * Publish the tarballs made by `pack-npm.ts`, in the order of the manifest. Versions already on npm
 * are skipped, thus a retry is safe.
 *
 * The pack job runs dependency code, thus this script does not take file paths from it (the tarball
 * paths come from the package names), and npm runs no lifecycle scripts.
 *
 * No auth token is set: in GitHub Actions, npm exchanges the workflow OIDC token for a short-lived
 * npm token (npm trusted publishing). For the first publish of a new package, publish it with a token
 * instead.
 * Usage:
 * node publish-npm.ts --dir <directory> [--dry-run]
 */
if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => main())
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

  const packageNames = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST_FILE), 'utf-8')) as string[]

  for (const name of packageNames) {
    // Absolute path: npm reads a relative path like `npm-packages/x.tgz` as a GitHub repository
    const tarball = path.resolve(dir, getTarballName(name))
    if (!fs.lstatSync(tarball, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`The tarball of ${name} is missing or is not a file: ${tarball}`)
    }

    printLog(`Publishing ${name}${dryRun ? ' (dry run)' : ''}`)
    try {
      // Without `withLogs()`, so that the error contains the npm output
      const output =
        command`npm publish ${tarball} --access public --provenance --ignore-scripts ${dryRun ? ['--dry-run'] : []}`.run()
      printLog(output)
    } catch (error) {
      if ((error as Error).message.includes(ALREADY_PUBLISHED_ERROR)) {
        printLog(`Skipping ${name}: this version is already published`)
        continue
      }
      throw new Error(
        `Failed to publish ${name}. Check the trusted publisher settings of the package on npmjs.com ` +
          '(repository DataDog/browser-sdk, workflow publish-npm.yml, environment npm-publish) and retry.',
        { cause: error }
      )
    }
  }
}
