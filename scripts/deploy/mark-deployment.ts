import { parseArgs } from 'node:util'
import { printLog, printWarning, runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { getBuildEnvSdkVersion } from '../lib/buildEnv.ts'
import { getOrg2ApiKey } from '../lib/secrets.ts'

/**
 * Mark the current CI job as a deployment in CD Visibility (org2).
 * The job duration and status become the deployment duration and status.
 * Usage:
 * BUILD_MODE=canary|release node mark-deployment.ts --env canary|prod [--datacenter us1|minor-dcs|...]
 */

// `datadog-ci deployment mark` tags the CI job, so a job can only be the deployment of one service. Each deployment
// ships every package, so we use the main service.
// datadog-ci joins the `--tags` values in one `datadog_cd_visibility.custom_tags` tag, and the API rejects a tag
// longer than 300 characters. Thus, do not list the packages: they are the same for each deployment.
// CD Visibility keeps only the last value of a tag key, so a job that deploys several datacenters uses the name of the
// datacenter group (for example `minor-dcs`).
const SERVICE = 'browser-rum-sdk'

if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => main(...process.argv.slice(2)))
}

export function main(...args: string[]): void {
  const {
    values: { env, datacenter },
  } = parseArgs({
    args,
    options: {
      env: { type: 'string' },
      datacenter: { type: 'string' },
    },
  })

  if (!env) {
    throw new Error('--env argument is required')
  }

  const revision = getBuildEnvSdkVersion()
  const tags = ['team:rum-browser', ...(datacenter ? [`datacenter:${datacenter}`] : [])]

  printLog(`Marking the job as a ${SERVICE} deployment to ${env} (revision ${revision})...`)

  // A CD Visibility issue (API key lookup, intake error) must not block a deployment
  try {
    command`
    datadog-ci deployment mark --no-fail
      --service ${SERVICE}
      --env ${env}
      --revision ${revision}
      ${tags.flatMap((tag) => ['--tags', tag])}
  `
      .withEnvironment({
        DD_API_KEY: getOrg2ApiKey(),
        DD_SITE: 'datadoghq.com',
        DD_BETA_COMMANDS_ENABLED: '1',
      })
      .withLogs()
      .run()
  } catch (error) {
    printWarning('Failed to mark the deployment in CD Visibility:', error)
  }
}
