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
    // Don't trace the Vitest server's own requests (the browser loading test modules)
    DD_TRACE_DISABLED_PLUGINS: 'http,dns,net',
  }
}
