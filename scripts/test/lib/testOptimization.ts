import { getOrg2ApiKey } from '../../lib/secrets.ts'

/**
 * Environment variables to report each test to Datadog Test Optimization with dd-trace.
 *
 * In Vitest Browser Mode, dd-trace sets `test.type` to `browser`: use the session name to tell
 * the test jobs apart.
 */
export function getTestOptimizationEnvironment(sessionName: string): Record<string, string> {
  return {
    NODE_OPTIONS: `--import dd-trace/register.js -r dd-trace/ci/init ${process.env.NODE_OPTIONS ?? ''}`,
    DD_CIVISIBILITY_AGENTLESS_ENABLED: 'true',
    DD_API_KEY: getOrg2ApiKey(),
    DD_SERVICE: 'browser-sdk',
    DD_ENV: 'ci',
    DD_TEST_SESSION_NAME: sessionName,
    // Only report the tests: don't trace the test servers (Vitest server, e2e intake and app
    // servers) and the requests made to them
    DD_TRACE_DISABLED_PLUGINS: 'http,dns,net,fetch,undici,express,router',
    // The e2e test apps send their RUM events to a local intake, so linking them to the tests is
    // useless: don't wait for RUM to flush its events after each test
    DD_CIVISIBILITY_RUM_FLUSH_WAIT_MILLIS: '0',
    // dd-trace uploads the coverage report when the Code Coverage setting is on. Keep the flags the
    // `datadog-ci coverage upload` command used, so the coverage history stays grouped the same way.
    DD_CODE_COVERAGE_FLAGS: `service:browser-sdk,env:ci,test.type:${sessionName}`,
  }
}
