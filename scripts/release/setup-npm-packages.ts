import { createInterface } from 'node:readline/promises'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { printError, printLog, runMain } from '../lib/executionUtils.ts'
import { fetchHandlingError } from '../lib/fetchUtils.ts'
import { findPackageJsonFiles } from '../lib/filesUtils.ts'
import { command } from '../lib/command.ts'

const REGISTRY_URL = 'https://registry.npmjs.org'

// Must match `.github/workflows/publish-npm.yml`
export const TRUSTED_PUBLISHER = {
  repository: 'DataDog/browser-sdk',
  file: 'publish-npm.yml',
  environment: 'npm-publish',
}

/**
 * A trust configuration of the npm registry API (`/-/package/<name>/trust`), the API behind
 * `npm trust github` and `npm trust list`.
 */
export interface TrustConfig {
  type: string
  claims?: {
    repository?: string
    workflow_ref?: { file?: string }
    environment?: string
  }
  permissions?: string[]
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
 * 1Password vault). The script asks for the one-time password once.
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
  const accessToken = findAccessTokenFromNpmrc()
  if (!accessToken) {
    printError('Could not find the npm token in ~/.npmrc. Run `npm login` and try again.')
    process.exit(1)
  }

  const packageNames = findPublicPackageNames()

  for (const packageName of await findMissingPackages(packageNames)) {
    publishPlaceholderPackage(packageName)
  }

  const otp = await prompt('npmjs.com OTP: ')
  const callTrustApi = (packageName: string, init: { method?: string; body?: string } = {}) =>
    fetchHandlingError(`${REGISTRY_URL}/-/package/${packageName.replace('/', '%2f')}/trust`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'npm-otp': otp,
      },
    })

  const trustConfigs = await Promise.all(
    packageNames.map(async (packageName) => (await callTrustApi(packageName)).json() as Promise<TrustConfig[]>)
  )

  for (const [index, packageName] of packageNames.entries()) {
    if (hasTrustedPublisher(trustConfigs[index])) {
      printLog(`${packageName}: trusted publisher already set`)
      continue
    }
    printLog(`${packageName}: adding the trusted publisher`)
    await callTrustApi(packageName, { method: 'POST', body: JSON.stringify([buildTrustConfig()]) })
  }

  printLog('All done!')
}

export function buildTrustConfig(): TrustConfig {
  return {
    type: 'github',
    claims: {
      repository: TRUSTED_PUBLISHER.repository,
      workflow_ref: { file: TRUSTED_PUBLISHER.file },
      environment: TRUSTED_PUBLISHER.environment,
    },
    permissions: ['createPackage'],
  }
}

export function hasTrustedPublisher(trustConfigs: TrustConfig[]): boolean {
  return trustConfigs.some(
    ({ type, claims, permissions }) =>
      type === 'github' &&
      permissions?.includes('createPackage') &&
      claims?.repository === TRUSTED_PUBLISHER.repository &&
      claims.workflow_ref?.file === TRUSTED_PUBLISHER.file &&
      claims.environment === TRUSTED_PUBLISHER.environment
  )
}

function getLoggedInUser() {
  try {
    return command`npm whoami`.run().trim()
  } catch {
    return undefined
  }
}

function findAccessTokenFromNpmrc() {
  try {
    return fs
      .readFileSync(path.join(os.homedir(), '.npmrc'), 'utf-8')
      .match(/\/\/registry\.npmjs\.org\/:_authToken=(.*)/)?.[1]
      .trim()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined
    }
    throw error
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
      const response = await fetch(`${REGISTRY_URL}/${encodeURIComponent(packageName)}`)
      return response.status === 404 ? [packageName] : []
    })
  )
  return results.flat()
}

function publishPlaceholderPackage(packageName: string) {
  printLog(`${packageName}: not on npm yet, publishing a 0.0.0 placeholder`)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-sdk-placeholder-'))
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ name: packageName, version: '0.0.0', publishConfig: { access: 'public' } }, null, 2)
    )
    fs.writeFileSync(path.join(tmpDir, 'README.md'), `Placeholder for package ${packageName}\n`)
    // Attached to the terminal, so npm can show its own login prompt
    command`npm publish`.withCurrentWorkingDirectory(tmpDir).withLogs().run()
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function prompt(question: string) {
  const readline = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  const value = await readline.question(question)
  readline.close()
  return value
}
