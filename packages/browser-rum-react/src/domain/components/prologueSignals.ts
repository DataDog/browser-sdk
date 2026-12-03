import { globalObject } from '@datadog/js-core/util'

/**
 * Timings recorded by the build plugins' runtime (`$dd_rc.signals`, v5+) since the last take, in
 * ms. They are self times: a body or an effect nested in another is excluded from the outer one.
 * Precision is `performance.now()`'s: 0.1 ms in Chrome without cross-origin isolation.
 */
export interface PrologueSignals {
  // Component function bodies, render prologue to epilogue, by component ID. Render attempts that
  // React discards are included.
  bodies: Record<string, [count: number, ms: number]>
  // Effect callbacks, by the ID of the component whose render created them (the hook's caller for
  // effects of custom hooks). Cleanups aren't counted.
  effects: Record<string, [passiveRuns: number, passiveMs: number, layoutRuns: number, layoutMs: number]>
  // `performance.now()` of the earliest start and the latest end of the bodies counted.
  window?: [start: number, end: number]
}

interface RuntimeWithSignals {
  v: number
  signals?: {
    enable: () => boolean
    take: () => PrologueSignals
  }
}

const SIGNALS_RUNTIME_VERSION = 5

function getSignals() {
  const runtime = (globalObject as { $dd_rc?: RuntimeWithSignals }).$dd_rc
  return runtime && runtime.v >= SIGNALS_RUNTIME_VERSION ? runtime.signals : undefined
}

// Starts recording, for the rest of the page load. False when the runtime can't record.
export function enablePrologueSignals(): boolean {
  const signals = getSignals()
  return !!signals && signals.enable()
}

// What was recorded since the last call, which it resets. Undefined without a v5 runtime.
export function takePrologueSignals(): PrologueSignals | undefined {
  return getSignals()?.take()
}
