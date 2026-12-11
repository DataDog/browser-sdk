import { runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { getTestOptimizationEnvironment } from './lib/testOptimization.ts'

/**
 * Run a test command in CI and report each test to Datadog Test Optimization with dd-trace.
 * Usage:
 * node run-with-test-optimization.ts <session name> <command> [arguments...]
 */
runMain(() => {
  const [sessionName, ...testCommand] = process.argv.slice(2)
  if (!sessionName || testCommand.length === 0) {
    throw new Error('Usage: run-with-test-optimization.ts <session name> <command> [arguments...]')
  }

  command`${testCommand}`.withEnvironment(getTestOptimizationEnvironment(sessionName)).withLogs().run()
})
