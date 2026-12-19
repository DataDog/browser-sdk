/* eslint-disable camelcase */

/**
 * Instrumented versions of the functions.
 * These follow the debugger instrumentation pattern where `$dd1` is populated by the
 * debugger SDK whenever at least one probe is active, and `undefined` when dormant.
 */

interface CallableInvocationHandle {
  <T = undefined>(value?: T, frame?: Record<string, any> | 0, self?: any): T
  $ddt: (error: unknown, args?: Record<string, any> | 0, self?: any) => void
}

type ProbeRegistry = Record<
  string,
  ((args?: Record<string, any> | 0, self?: any) => CallableInvocationHandle | undefined) | undefined
>

export function add1(a: number, b: number): number {
  const $dd_p0 = (globalThis as { $dd1?: ProbeRegistry }).$dd1?.['instrumented.ts;add1']?.({ a, b }, null)
  try {
    const result = a + b
    return $dd_p0 ? $dd_p0(result, { result }) : result
  } catch ($dd_e) {
    throw ($dd_p0?.$ddt($dd_e), $dd_e)
  }
}

export function add2(a: number, b: number): number {
  const $dd_p0 = (globalThis as { $dd1?: ProbeRegistry }).$dd1?.['instrumented.ts;add2']?.({ a, b }, null)
  try {
    const result = a + b
    return $dd_p0 ? $dd_p0(result, { result }) : result
  } catch ($dd_e) {
    throw ($dd_p0?.$ddt($dd_e), $dd_e)
  }
}
