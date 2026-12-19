import { globalObject } from '@datadog/js-core/util'
import { addTelemetryDebug } from '@datadog/browser-core'
import type { BrowserWindow, DebuggerBuildMetadata } from '../entries/main'
import { display } from './display'

export const LIVE_DEBUGGER_ABI = 1
export const LIVE_DEBUGGER_PROBES_GLOBAL = '$dd1'
export const LIVE_DEBUGGER_CATCH_GLOBAL = '$dc1'

// eslint-disable-next-line no-bitwise
const SUPPORTED_ABI_MASK = 1 << (LIVE_DEBUGGER_ABI - 1)
const UPGRADE_PLUGIN_ADVICE = 'Upgrade the Datadog build plugin and rebuild your application.'

let warnedLegacyAbi = false
let warnedUnsupportedMask = 0

/**
 * Check whether any instrumented bundles loaded on `globalThis` advertise an incompatible Live
 * Debugger runtime ABI via `__DD_LIVE_DEBUGGER_BUILD__.abis`.
 *
 * Designed to be called once in `init()` and lazily during Delivery API polling so mismatched or
 * lazily loaded chunks emit a deduplicated warning without blocking startup or affecting hot paths.
 */
export function checkAbiCompatibility(): void {
  const meta: unknown = (globalObject as BrowserWindow).__DD_LIVE_DEBUGGER_BUILD__
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    return
  }

  const abis: unknown = (meta as DebuggerBuildMetadata).abis
  if (!isValidAbiMask(abis)) {
    if (!warnedLegacyAbi) {
      warnedLegacyAbi = true
      display.warn(
        `Detected a bundle instrumented by an older Datadog build plugin without valid runtime ABI metadata (this SDK supports ABI ${LIVE_DEBUGGER_ABI}). Live Debugger hooks in that bundle will stay inactive. ${UPGRADE_PLUGIN_ADVICE}`
      )
      // monitor-until: forever, to track Live Debugger build-plugin/SDK ABI mismatches in the wild
      addTelemetryDebug('Live Debugger runtime ABI mismatch', {
        supportedAbi: LIVE_DEBUGGER_ABI,
        legacyBuild: true,
      })
    }
    return
  }

  // eslint-disable-next-line no-bitwise
  const unsupportedMask = abis & ~SUPPORTED_ABI_MASK & ~warnedUnsupportedMask
  if (unsupportedMask === 0) {
    return
  }

  // eslint-disable-next-line no-bitwise
  warnedUnsupportedMask |= unsupportedMask
  const unsupportedAbis = decodeAbiMask(unsupportedMask)
  display.warn(formatAbiMismatchWarning(unsupportedAbis, LIVE_DEBUGGER_ABI))
  // monitor-until: forever, to track Live Debugger build-plugin/SDK ABI mismatches in the wild
  addTelemetryDebug('Live Debugger runtime ABI mismatch', {
    supportedAbi: LIVE_DEBUGGER_ABI,
    unsupportedAbis,
    detectedAbiMask: abis,
  })
}

export function formatAbiMismatchWarning(unsupportedAbis: readonly number[], supportedAbi: number): string {
  const abiList = unsupportedAbis.join(', ')
  const hasNewer = unsupportedAbis.some((abi) => abi > supportedAbi)
  const hasOlder = unsupportedAbis.some((abi) => abi < supportedAbi)

  let advice: string
  if (hasNewer && hasOlder) {
    advice =
      'Upgrade @datadog/browser-debugger and the Datadog build plugin so all instrumented bundles match the SDK ABI.'
  } else if (hasNewer) {
    advice = 'Upgrade @datadog/browser-debugger to match the build plugin.'
  } else {
    advice = UPGRADE_PLUGIN_ADVICE
  }

  return `Detected bundle(s) instrumented with unsupported Live Debugger runtime ABI ${abiList} (this SDK supports ABI ${supportedAbi}). Live Debugger hooks in incompatible bundles will stay inactive. ${advice}`
}

export function resetAbiCompatibilityState(): void {
  warnedLegacyAbi = false
  warnedUnsupportedMask = 0
}

function isValidAbiMask(value: unknown): value is number {
  /* eslint-disable no-bitwise */
  return typeof value === 'number' && value !== 0 && ((value | 0) === value || value >>> 0 === value)
  /* eslint-enable no-bitwise */
}

function decodeAbiMask(mask: number): number[] {
  const abis: number[] = []
  /* eslint-disable no-bitwise */
  let remaining = mask >>> 0
  let abi = 1
  while (remaining !== 0) {
    if ((remaining & 1) !== 0) {
      abis.push(abi)
    }
    remaining >>>= 1
    abi++
  }
  /* eslint-enable no-bitwise */
  return abis
}
