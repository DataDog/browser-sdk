// Tests a version of the Datadog RUM managed package (see `packages/browser-rum-salesforce/`) in a new scratch org
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { parseArgs } from 'node:util'

import { command } from './lib/command.ts'
import { printLog, runMain } from './lib/executionUtils.ts'
import { forEachFile, modifyFile } from './lib/filesUtils.ts'
import { authenticate } from './lib/salesforce.ts'
import { verifySdkBundleFile } from './lib/salesforcePackage.ts'

const repositoryRoot = resolve(import.meta.dirname, '..')
const SANDBOX = 'sf-lwc-ci'
const SCRATCH_ORG = 'rum-package-e2e'
const SITE_NAME = 'SF Experience Cloud App'
const METADATA_DIRECTORY = 'force-app/main/default'

// The IDs are placeholders, because the tests intercept the events
const RUM_PROPERTIES = {
  applicationId: '00000000-0000-0000-0000-000000000000',
  clientToken: 'xxx',
  site: 'datadoghq.com',
  service: 'sf-package-app',
  env: 'dev',
}

runMain(async () => {
  const { values } = parseArgs({ options: { package: { type: 'string' } } })
  if (!values.package) {
    throw new Error('Usage: yarn salesforce:test-package --package <04t version id>')
  }

  const projectDirectory = mkdtempSync(resolve(tmpdir(), 'sf-package-app-'))
  try {
    await createProject(projectDirectory)
    await testInScratchOrg(projectDirectory, values.package)
  } finally {
    rmSync(projectDirectory, { recursive: true, force: true })
  }
})

/**
 * Creates a Salesforce project with the existing test apps, using the package instead of their init
 * component.
 */
async function createProject(projectDirectory: string) {
  const metadataDirectory = resolve(projectDirectory, METADATA_DIRECTORY)
  mkdirSync(metadataDirectory, { recursive: true })
  writeFileSync(
    resolve(projectDirectory, 'sfdx-project.json'),
    JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }], sourceApiVersion: '65.0' })
  )

  printLog(`Retrieving the "${SITE_NAME}" site...`)
  authenticate(SANDBOX, projectDirectory)
  // The site is not in the repository. It also uses a component that only exists in the sandbox.
  const siteMetadata = [
    'DigitalExperienceBundle:site/SF_Experience_Cloud_App1',
    'LightningComponentBundle:experienceSecondPageActions',
  ]
  command`sf project retrieve start --target-org ${SANDBOX} ${siteMetadata.flatMap((name) => ['--metadata', name])}`
    .withCurrentWorkingDirectory(projectDirectory)
    .run()

  for (const app of ['sf-lwc-app', 'sf-experience-app']) {
    cpSync(resolve(repositoryRoot, 'test/apps', app, METADATA_DIRECTORY), metadataDirectory, { recursive: true })
  }
  for (const unused of ['staticresources', 'lwc/datadogInit', 'lwc/experienceDatadogInit']) {
    rmSync(resolve(metadataDirectory, unused), { recursive: true })
  }

  await addPackageToLightningApp(metadataDirectory)
  await addPackageToSite(metadataDirectory)
  await usePackageApi(resolve(metadataDirectory, 'lwc/customActionButtons/customActionButtons'))
  await usePackageApi(resolve(metadataDirectory, 'lwc/experienceHomeActions/experienceHomeActions'))
}

async function addPackageToLightningApp(metadataDirectory: string) {
  const properties = Object.entries(RUM_PROPERTIES).map(
    ([name, value]) =>
      `<componentInstanceProperties><name>${name}</name><value>${value}</value></componentInstanceProperties>`
  )
  await replaceInFile(resolve(metadataDirectory, 'flexipages/SF_LWC_App_UtilityBar.flexipage-meta.xml'), [
    ['<componentInstance>', `<componentInstance>${properties.join('')}`],
    ['<componentName>datadogInit<', '<componentName>datadog:datadogRum<'],
  ])
}

async function addPackageToSite(metadataDirectory: string) {
  const siteDirectory = resolve(metadataDirectory, 'digitalExperiences/site/SF_Experience_Cloud_App1')

  await forEachFile(resolve(siteDirectory, 'sfdc_cms__themeLayout'), async (filePath) => {
    await modifyFile(filePath, (content) =>
      content.replace(
        /"attributes" : \{ \},(\s*)"definition" : "c:experienceDatadogInit"/,
        `"attributes" : ${JSON.stringify(RUM_PROPERTIES)},$1"definition" : "datadog:datadogRum"`
      )
    )
  })
  // Scratch orgs reject this property
  await replaceInFile(resolve(siteDirectory, 'sfdc_cms__site/SF_Experience_Cloud_App1/content.json'), [
    [/,\s*"geoBotsAllowed" : \w+/, ''],
  ])
}

/**
 * The package namespace has its own `window`, so the components cannot use `window.DD_RUM`
 */
async function usePackageApi(componentPath: string) {
  await replaceInFile(`${componentPath}.js`, [
    [/window\.DD_RUM/g, 'datadogRum'],
    [
      'export default class',
      `import { whenDatadogRumReady, setBeforeSend } from 'datadog/datadogRumApi'

let datadogRum

function beforeSend(event) {
  if (event.type === 'action' && event.action.target?.name === 'custom action 1') {
    event.context = { ...event.context, modifiedByBeforeSend: true, globalRumType: typeof window.DD_RUM }
  }
  return event.type !== 'action' || event.action.target?.name !== 'custom action 2'
}

export default class`,
    ],
    [
      'extends LightningElement {',
      `extends LightningElement {
  isRumReady = false

  connectedCallback() {
    whenDatadogRumReady().then((readyDatadogRum) => {
      datadogRum = readyDatadogRum
      setBeforeSend(beforeSend)
      this.isRumReady = true
    })
  }
`,
    ],
  ])
  // Only show the buttons when the SDK is ready
  await replaceInFile(`${componentPath}.html`, [
    ['data-testid="home-custom-actions"', 'lwc:if={isRumReady} data-testid="home-custom-actions"'],
  ])
}

async function replaceInFile(filePath: string, replacements: Array<[string | RegExp, string]>) {
  await modifyFile(filePath, (content) =>
    replacements.reduce((result, [pattern, replacement]) => {
      const newResult = result.replace(pattern, replacement)
      if (newResult === result) {
        throw new Error(`${String(pattern)} not found in ${filePath}`)
      }
      return newResult
    }, content)
  )
}

async function testInScratchOrg(projectDirectory: string, packageVersionId: string) {
  const definitionPath = resolve(repositoryRoot, 'packages/browser-rum-salesforce/config/project-scratch-def.json')

  printLog('Creating the scratch org...')
  command`sf org create scratch --definition-file ${definitionPath} --alias ${SCRATCH_ORG} --duration-days 1 --wait 15`
    .withCurrentWorkingDirectory(projectDirectory)
    .withLogs()
    .run()

  try {
    printLog(`Creating the "${SITE_NAME}" site...`)
    const siteParameters = [
      ...['--name', SITE_NAME],
      ...['--template-name', 'Build Your Own (LWR)'],
      ...['--url-path-prefix', 'sfexperiencecloud'],
      'templateParams.AuthenticationType=AUTHENTICATED_WITH_PUBLIC_ACCESS_ENABLED',
    ]
    await waitForJob(command`sf community create ${siteParameters} --target-org ${SCRATCH_ORG} --json`.run())

    printLog(`Installing ${packageVersionId}...`)
    command`sf package install --package ${packageVersionId} --target-org ${SCRATCH_ORG} --wait 20 --no-prompt`
      .withCurrentWorkingDirectory(projectDirectory)
      .withLogs()
      .run()

    verifyInstalledSdkBundle(projectDirectory)

    printLog('Deploying the test apps...')
    command`sf project deploy start --target-org ${SCRATCH_ORG} --source-dir force-app --ignore-conflicts --concise`
      .withCurrentWorkingDirectory(projectDirectory)
      .withLogs()
      .run()
    command`sf org assign permset --name SF_LWC_App --target-org ${SCRATCH_ORG}`.run()
    await waitForJob(command`sf community publish --name ${SITE_NAME} --target-org ${SCRATCH_ORG} --json`.run())

    printLog('Running the E2E tests...')
    command`yarn test:e2e --project=chromium -g @salesforce-package`
      .withCurrentWorkingDirectory(repositoryRoot)
      .withEnvironment({
        SF_LWC_INSTANCE_URL: readSfResult<{ instanceUrl: string }>(
          command`sf org display --target-org ${SCRATCH_ORG} --json`.run()
        ).instanceUrl,
        SF_LWC_ACCESS_TOKEN: readSfResult<{ accessToken: string }>(
          command`sf org auth show-access-token --target-org ${SCRATCH_ORG} --no-prompt --json`.run()
        ).accessToken,
      })
      .withLogs()
      .run()
  } finally {
    printLog('Deleting the scratch org...')
    command`sf org delete scratch --target-org ${SCRATCH_ORG} --no-prompt`.withLogs().run()
  }
}

function verifyInstalledSdkBundle(projectDirectory: string) {
  const retrieveDirectory = resolve(projectDirectory, 'retrieved-sdk')
  mkdirSync(retrieveDirectory, { recursive: true })
  command`sf project retrieve start --target-org ${SCRATCH_ORG} --metadata StaticResource:datadog__datadog_rum_sdk --output-dir ${retrieveDirectory}`
    .withCurrentWorkingDirectory(projectDirectory)
    .run()

  const staticResourcesDirectory = resolve(retrieveDirectory, 'staticresources')
  const bundleFile = readdirSync(staticResourcesDirectory).find((file) => !file.endsWith('-meta.xml'))
  if (!bundleFile) {
    throw new Error(`Could not find retrieved datadog__datadog_rum_sdk static resource in ${staticResourcesDirectory}`)
  }

  const metadata = verifySdkBundleFile(resolve(staticResourcesDirectory, bundleFile))
  printLog(`Verified installed SDK bundle v${metadata.version} (SHA-256: ${metadata.sha256}).`)
}

/**
 * Site creation and publication are asynchronous
 */
async function waitForJob(commandOutput: string) {
  const { jobId } = readSfResult<{ jobId: string }>(commandOutput)
  const query = `SELECT Status, Error FROM BackgroundOperation WHERE Id = '${jobId}'`

  for (let attempt = 0; attempt < 60; attempt += 1) {
    const { records } = readSfResult<{ records: Array<{ Status: string; Error: string | null }> }>(
      command`sf data query --query ${query} --target-org ${SCRATCH_ORG} --json`.run()
    )
    if (records[0]?.Status === 'Complete') {
      return
    }
    if (records[0]?.Error) {
      throw new Error(`Salesforce job ${jobId} failed: ${records[0].Error}`)
    }
    await setTimeout(5000)
  }
  throw new Error(`Salesforce job ${jobId} did not finish in time`)
}

function readSfResult<T>(output: string): T {
  return (JSON.parse(output) as { result: T }).result
}
