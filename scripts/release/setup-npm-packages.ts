import { createInterface } from 'node:readline/promises'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { printError, printLog, printWarning, runMain } from '../lib/executionUtils.ts'
import { findPackageJsonFiles } from '../lib/filesUtils.ts'
import { command } from '../lib/command.ts'

// Must match `.github/workflows/publish-npm.yml`
export const TRUSTED_PUBLISHER = {
  repository: 'DataDog/browser-sdk',
  file: 'publish-npm.yml',
  environment: 'npm-publish',
}

/**
 * Prepare the public packages for npm trusted publishing. Run it before the first release of a new
 * package.
 *
 * 1. Publish a `0.0.0` placeholder for each package that is not on npm yet: npm accepts a trusted
 * publisher only for a package that exists.
 * 2. Add the trusted publisher (the `publish-npm.yml` GitHub workflow) to each package that does not
 * have it.
 *
 * Log in as the `datadog` npm account first (credentials in the `Shared-Robot-NPM-frontend`
 * 1Password vault).
 * Usage:
 * node scripts/release/setup-npm-packages.ts
 */
if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => main())
}

async function main() {
  if (getLoggedInUser() !== 'datadog') {
    printError('You must be logged in as datadog. Run `npm login` and try again.')
    process.exit(1)
  }

  const packageNames = findPublicPackageNames()
  const otp = createOtpPrompt()

  const missingPackages = await findMissingPackages(packageNames)
  if (missingPackages.length > 0) {
    printWarning("The following packages don't exist yet on the npm registry:")
    for (const packageName of missingPackages) {
      printWarning(`  - ${packageName}`)
    }
    const answer = await prompt('Publish placeholder packages now? [y/N] ')
    if (answer.toLowerCase() !== 'y') {
      printError('Aborting. Either publish the missing packages or mark them as private in their package.json.')
      process.exit(1)
    }
    for (const packageName of missingPackages) {
      await publishPlaceholderPackage(packageName, otp)
    }
  }

  for (const packageName of packageNames) {
    const trustList = await runNpm(['trust', 'list', packageName], otp)
    if (hasTrustedPublisher(trustList)) {
      printLog(`${packageName}: trusted publisher already set`)
      continue
    }
    printLog(`${packageName}: adding the trusted publisher`)
    await runNpm(
      [
        'trust',
        'github',
        packageName,
        '--repo',
        TRUSTED_PUBLISHER.repository,
        '--file',
        TRUSTED_PUBLISHER.file,
        '--env',
        TRUSTED_PUBLISHER.environment,
        '--allow-publish',
        '--yes',
      ],
      otp
    )
  }

  printLog('All done!')
}

/**
 * Returns whether the output of `npm trust list` contains the trusted publisher of the
 * `publish-npm.yml` workflow.
 */
export function hasTrustedPublisher(trustListOutput: string): boolean {
  return trustListOutput.split(/\n\s*\n/).some((entry) => {
    const fields = new Map(
      entry
        .split('\n')
        .map((line) => line.match(/^\s*(\w+):\s*(.*?)\s*$/))
        .filter((match) => match !== null)
        .map((match) => [match[1], match[2]])
    )
    return (
      fields.get('type') === 'github' &&
      fields.get('repository') === TRUSTED_PUBLISHER.repository &&
      fields.get('file') === TRUSTED_PUBLISHER.file &&
      fields.get('environment') === TRUSTED_PUBLISHER.environment
    )
  })
}

function getLoggedInUser() {
  try {
    return command`npm whoami`.run().trim()
  } catch {
    return undefined
  }
}

function findPublicPackageNames() {
  return findPackageJsonFiles()
    .filter(({ content }) => content.version && content.name && !content.private)
    .map(({ content }) => content.name as string)
}

async function findMissingPackages(packageNames: string[]): Promise<string[]> {
  const results = await Promise.all(
    packageNames.map(async (packageName) => {
      const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(packageName)}`)
      return response.status === 404 ? [packageName] : []
    })
  )
  return results.flat()
}

async function publishPlaceholderPackage(packageName: string, otp: OtpPrompt) {
  printLog(`Publishing placeholder for ${packageName}...`)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-sdk-placeholder-'))
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ name: packageName, version: '0.0.0', publishConfig: { access: 'public' } }, null, 2)
    )
    fs.writeFileSync(path.join(tmpDir, 'README.md'), `Placeholder for package ${packageName}\n`)
    await runNpm(['publish', tmpDir], otp)
    printLog(`Published placeholder for ${packageName}`)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

type OtpPrompt = (options?: { renew: boolean }) => Promise<string>

/**
 * Ask for the one-time password once, and ask again only when npm refuses it (it expires after a
 * few seconds).
 */
function createOtpPrompt(): OtpPrompt {
  let otp: string | undefined
  return async ({ renew } = { renew: false }) => {
    if (otp === undefined || renew) {
      otp = await prompt('npmjs.com OTP: ')
    }
    return otp
  }
}

async function runNpm(args: string[], otp: OtpPrompt): Promise<string> {
  try {
    return command`npm ${args} --otp ${await otp()}`.run()
  } catch (error) {
    if (!(error as Error).message.includes('EOTP')) {
      throw error
    }
    printWarning('The one-time password expired.')
    return command`npm ${args} --otp ${await otp({ renew: true })}`.run()
  }
}

async function prompt(question: string) {
  const readline = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  const value = await readline.question(question)
  readline.close()
  return value
}
