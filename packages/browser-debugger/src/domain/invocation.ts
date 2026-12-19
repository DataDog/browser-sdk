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

export type EntryArgs = Record<string, any> | readonly unknown[] | 0
export type ExitFrame = Record<string, any> | readonly unknown[] | 0

/**
 * Callable per-invocation handle returned by `globalThis.$dd1.<functionId>(args?, self?)`.
 *
 * Calling `handle(value?, frame?, self?)` reports a normal return and passes `value` through.
 * Calling `handle.$ddt(error, args?, self?)` reports an exception leaving the function.
 * Both close only over the mutable `InvocationHandle` state so `releaseInvocationContext` can
 * drop references to `self` and `args` once the invocation finishes.
 */
export interface CallableInvocationHandle {
  <T = undefined>(value?: T, frame?: ExitFrame, self?: any): T
  $ddt: (error: unknown, args?: EntryArgs, self?: any) => void
}

export type ProbeEntryFn = (args?: EntryArgs, self?: unknown) => CallableInvocationHandle | undefined
export type ProbeRegistry = Record<string, ProbeEntryFn | undefined>
export type CatchProxy = Record<
  string,
  (error: unknown, handle?: CallableInvocationHandle, args?: EntryArgs, self?: unknown) => void
>

/**
 * Internal state for one invocation of an instrumented function.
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
  /**
   * Ordered parameter and local variable names from SymDB / Remote Config, used to hydrate
   * positional argument and exit-frame arrays into named records.
   */
  paramNames?: readonly string[]
  localNames?: readonly string[]
  /**
   * Set when entry positional argument hydration failed closed (missing or mismatched `paramNames`),
   * so exit hooks can avoid evaluating variables or silently claiming omitted args were captured.
   */
  entryArgsError?: EvaluationError
}
