import { runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { getOrg2ApiKey } from '../lib/secrets.ts'

/**
 * Run a test command in CI and report each test to Datadog Test Optimization with dd-trace.
 * Usage:
 * node run-with-test-optimization.ts <command> [arguments...]
 */
runMain(() => {
  const testCommand = process.argv.slice(2)
  if (testCommand.length === 0) {
    throw new Error('Usage: run-with-test-optimization.ts <command> [arguments...]')
  }

  command`${testCommand}`
    .withEnvironment({
      NODE_OPTIONS: `--import dd-trace/register.js -r dd-trace/ci/init ${process.env.NODE_OPTIONS ?? ''}`,
      DD_CIVISIBILITY_AGENTLESS_ENABLED: 'true',
      DD_API_KEY: getOrg2ApiKey(),
      DD_SERVICE: 'browser-sdk',
      // The Test Optimization settings (Early Flake Detection, Auto Test Retries, Code Coverage...)
      // are configured for this env
      DD_ENV: 'ci',
      // Only report the tests: don't trace the test servers (Vitest server, e2e intake and app
      // servers) and the requests made to them
      DD_TRACE_DISABLED_PLUGINS: 'http,dns,net,fetch,undici,express,router',
      // The e2e test apps send their RUM events to a local intake, so linking them to the tests is
      // useless: don't wait for RUM to flush its events after each test
      DD_CIVISIBILITY_RUM_FLUSH_WAIT_MILLIS: '0',
    })
    .withLogs()
    .run()
})
