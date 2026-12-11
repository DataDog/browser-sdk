import { runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { getOrg2ApiKey } from '../lib/secrets.ts'

/**
 * Run the unit tests in CI and report each test to Datadog Test Optimization with dd-trace.
 * Usage:
 * node ci-unit.ts
 */
runMain(() => {
  command`yarn test:unit`
    .withEnvironment({
      NODE_OPTIONS: `--import dd-trace/register.js -r dd-trace/ci/init ${process.env.NODE_OPTIONS ?? ''}`,
      DD_CIVISIBILITY_AGENTLESS_ENABLED: 'true',
      DD_API_KEY: getOrg2ApiKey(),
      DD_SERVICE: 'browser-sdk',
      DD_ENV: 'ci',
      DD_TAGS: 'test.type:unit',
      DD_TEST_SESSION_NAME: 'unit',
      // Don't trace the Vitest server's own requests (the browser loading test modules)
      DD_TRACE_DISABLED_PLUGINS: 'http,dns,net',
    })
    .withLogs()
    .run()
})
