import { parseArgs } from 'node:util'
import { printWarning, runMain } from '../lib/executionUtils.ts'
import {
  CORDON_SKIP_EXIT_CODE,
  findActiveCordons,
  formatSkippedTargets,
  writeCordonSkip,
  type CordonTarget,
} from './lib/checkCordons.ts'

/**
 * Check if a cordon is active on the given environment(s) or datacenter(s). Used by the canary deploys.
 * Set OVERRIDE_CORDON=<incident or exception link> to bypass the check for an approved freeze exception.
 *
 * On an active cordon, the script writes the cordons to CORDON_SKIP_FILE and exits with
 * CORDON_SKIP_EXIT_CODE. This fails the job, unless the job allows this exit code (`allow_failure`).
 * Usage:
 * node check-cordons.ts --datacenter us1.prod.dog [--environment prod]
 */
if (!process.env.NODE_TEST_CONTEXT) {
  runMain(async () => {
    const { skipped } = await main(...process.argv.slice(2))
    if (skipped) {
      process.exitCode = CORDON_SKIP_EXIT_CODE
    }
  })
}

export async function main(...args: string[]): Promise<{ skipped: boolean }> {
  const {
    values: { environment = [], datacenter = [] },
  } = parseArgs({
    args,
    options: {
      environment: { type: 'string', multiple: true },
      datacenter: { type: 'string', multiple: true },
    },
  })

  const targets: CordonTarget[] = [
    ...environment.map((name): CordonTarget => ({ type: 'environment', name })),
    ...datacenter.map((name): CordonTarget => ({ type: 'datacenter', name })),
  ]

  if (targets.length === 0) {
    throw new Error('At least one --environment or --datacenter argument is required')
  }

  const cordons = await findActiveCordons(targets)
  if (cordons.length === 0) {
    return { skipped: false }
  }

  printWarning(formatSkippedTargets(targets, cordons))
  writeCordonSkip({ cordons })
  return { skipped: true }
}
