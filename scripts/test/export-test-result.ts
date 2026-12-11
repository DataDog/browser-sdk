import { printLog, runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { getOrg2ApiKey } from '../lib/secrets.ts'

/**
 * Upload test result to datadog
 * Usage:
 * node export-test-result.ts testType [--skip-junit]
 *
 * Use --skip-junit when dd-trace already reported the test results, to only upload the coverage.
 */

const testType = process.argv[2]
const skipJunit = process.argv.includes('--skip-junit')
const resultFolder = `test-report/${testType}/`
const coverageFolder = `coverage/${testType}/`

runMain(() => {
  if (!skipJunit) {
    command`datadog-ci junit upload --service browser-sdk --env ci --tags test.type:${testType} ${resultFolder}`
      .withEnvironment({
        DATADOG_API_KEY: getOrg2ApiKey(),
      })
      .withLogs()
      .run()
  }
  command`datadog-ci coverage upload --flags service:browser-sdk --flags env:ci --flags test.type:${testType} ${coverageFolder}`
    .withEnvironment({
      DATADOG_API_KEY: getOrg2ApiKey(),
    })
    .withLogs()
    .run()

  printLog(`Export ${testType} tests done.`)
})
