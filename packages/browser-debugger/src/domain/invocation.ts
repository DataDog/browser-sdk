import type { StackFrame } from './stacktrace'
import type { EvaluationError } from './condition'
import type { Throwable } from './error'
import type { InitializedProbe } from './probes'
import type { ProbeRumAction } from './rumAction'

type CapturedFields = Record<string, any>

interface ActiveEntryThrowable {
  throwable?: Throwable
}

type ActiveEntryEntry =
  { arguments: CapturedFields; captureExpressions?: never } | { arguments?: never; captureExpressions: CapturedFields }

type ActiveEntryReturn =
  | (ActiveEntryThrowable & {
      arguments: CapturedFields
      locals?: CapturedFields
      captureExpressions?: never
    })
  | (ActiveEntryThrowable & {
      arguments?: never
      locals?: never
      captureExpressions: CapturedFields
    })
  | (ActiveEntryThrowable & {
      arguments?: never
      locals?: never
      captureExpressions?: never
      throwable: NonNullable<ActiveEntryThrowable['throwable']>
    })

export interface ActiveEntry {
  probe: InitializedProbe
  start: number
  timestamp?: number
  message?: string
  evaluationErrors?: EvaluationError[]
  entry?: ActiveEntryEntry
  stack?: StackFrame[]
  duration?: number
  return?: ActiveEntryReturn
  exception?: unknown
  rumAction?: ProbeRumAction
}

/**
 * Opaque handle identifying one invocation of an instrumented function. Instrumented code stores
 * what `onEntry` returns and hands it back to the exit hooks, pairing each exit with its own
 * invocation.
 */
export interface InvocationHandle {
  /**
   * One entry per probe that captured; slots are emptied as exit hooks consume them.
   */
  entries: Array<ActiveEntry | undefined>
  /**
   * The receiver and the arguments the function got. The exit hooks only get them again when they
   * may have changed, so they use these otherwise. An exit hook releases them once no other exit
   * hook can need them, so the handle doesn't keep them alive once the function has exited.
   */
  self: unknown
  args: CapturedFields | undefined
}
