import { runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { getTestOptimizationEnvironment } from './lib/testOptimization.ts'

/**
 * Run the unit tests in CI and report each test to Datadog Test Optimization with dd-trace.
 * Usage:
 * node ci-unit.ts
 */
runMain(() => {
  command`yarn test:unit`.withEnvironment(getTestOptimizationEnvironment('unit')).withLogs().run()
})
