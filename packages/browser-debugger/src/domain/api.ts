import { globalObject, generateUUID } from '@datadog/js-core/util'
import type { Batch } from '@datadog/browser-core'
import type { ContextValue } from '@datadog/js-core/util'
import { timeStampNow } from '@datadog/js-core/time'
import { monitorError } from '@datadog/js-core/monitor'
import { buildDebugIdByUrl, buildTag, mergeArrays } from '@datadog/browser-core'
import type { BrowserWindow, DebuggerInitConfiguration } from '../entries/main'
import { capture, captureFields } from './capture'
import type { CaptureContext, CaptureOptions } from './capture'
import type { InitializedProbe } from './probes'
import {
  checkConditionErrorBudget,
  checkGlobalSnapshotBudget,
  enforceProbeLifetimeBudget,
  recordProbeEventSent,
  resetProbeBudgetConfiguration,
  setProbeBudgetConfiguration,
} from './probes'
import type {
  ActiveEntry,
  CallableInvocationHandle,
  EntryArgs,
  ExitFrame,
  InvocationHandle,
  ProbeEntryFn,
} from './invocation'
import type { StackFrame } from './stacktrace'
import { captureStackTrace } from './stacktrace'
import { evaluateProbeMessage } from './template'
import { evaluateProbeCondition, isConditionEvaluationError } from './condition'
import type { EvaluationError } from './condition'
import { display } from './display'
import { formatThrowable } from './error'
import type { Throwable } from './error'
import { evaluateCaptureExpressions } from './captureExpressions'
import { addExitProbeRumAction, startProbeRumAction, stopProbeRumAction } from './rumAction'

const globalObj = globalObject as BrowserWindow

const threadName = detectThreadName() // eslint-disable-line local-rules/disallow-side-effects

const SNAPSHOT_TIMEOUT_MS = 10

let debuggerBatch: Batch | undefined
let debuggerConfig: DebuggerInitConfiguration | undefined
let cachedDDtags: string | undefined

export function initDebuggerTransport(config: DebuggerInitConfiguration, batch: Batch): void {
  debuggerConfig = config
  debuggerBatch = batch
  cachedDDtags = undefined
  setProbeBudgetConfiguration(config)
}

export function resetDebuggerTransport(): void {
  debuggerBatch = undefined
  debuggerConfig = undefined
  cachedDDtags = undefined
  resetProbeBudgetConfiguration()
}

interface ProbeVariableNames {
  paramNames?: readonly string[]
  localNames?: readonly string[]
}

interface HydratedArgsResult {
  args: Record<string, any>
  error?: EvaluationError
}

interface PartitionedExitFrame {
  args: Record<string, any>
  locals: Record<string, any>
  error?: EvaluationError
}

const PARAM_NAMES_UNAVAILABLE_ERROR: EvaluationError = {
  expr: 'arguments',
  message: 'Parameter names unavailable; positional arguments not captured',
}
const PARAM_NAMES_MISMATCH_ERROR: EvaluationError = {
  expr: 'arguments',
  message: 'Parameter names do not match positional arguments; arguments not captured',
}
const EXIT_FRAME_UNAVAILABLE_ERROR: EvaluationError = {
  expr: 'locals',
  message: 'Variable names unavailable; positional exit frame not captured',
}
const EXIT_FRAME_MISMATCH_ERROR: EvaluationError = {
  expr: 'locals',
  message: 'Variable names do not match positional exit frame; exit frame not captured',
}

const NUMERIC_KEY_REGEX = /^\d+$/

function isValidNameArray(value: unknown): value is readonly string[] {
  if (!Array.isArray(value)) {
    return false
  }
  for (let i = 0; i < value.length; i++) {
    const entry = value[i]
    if (typeof entry !== 'string' || entry.length === 0 || NUMERIC_KEY_REGEX.test(entry)) {
      return false
    }
  }
  return true
}

function appendEvaluationError(
  existing: EvaluationError[] | undefined,
  error: EvaluationError | undefined
): EvaluationError[] | undefined {
  if (!error) {
    return existing
  }
  if (existing?.some((entry) => entry.expr === error.expr && entry.message === error.message)) {
    return existing
  }
  return existing ? existing.concat(error) : [error]
}

/**
 * Create the entry hook registered on `globalThis.$dd1.<functionId>` for a function's active probes.
 */
export function createProbeEntry(probes: InitializedProbe[]): ProbeEntryFn {
  const variableNames = resolveProbeVariableNames(probes)
  return (args?: EntryArgs, self?: unknown): CallableInvocationHandle | undefined =>
    // `|| undefined` keeps the call out of tail position so Safari's PTC cannot drop this frame
    // and shift the `skipFrames = 2` stack offset.
    onEntry(probes, args, self, 2, variableNames) || undefined
}

function hydratePositionalArgs(
  rawArgs: EntryArgs | undefined,
  paramNames: readonly string[] | undefined,
  requireExactLength: boolean
): HydratedArgsResult {
  if (!rawArgs || typeof rawArgs !== 'object') {
    if (requireExactLength && isValidNameArray(paramNames) && paramNames.length > 0) {
      return { args: {}, error: PARAM_NAMES_MISMATCH_ERROR }
    }
    return { args: {} }
  }
  if (!Array.isArray(rawArgs)) {
    return { args: rawArgs }
  }
  if (rawArgs.length === 0) {
    if (requireExactLength && isValidNameArray(paramNames) && paramNames.length > 0) {
      return { args: {}, error: PARAM_NAMES_MISMATCH_ERROR }
    }
    return { args: {} }
  }
  if (!isValidNameArray(paramNames)) {
    return { args: {}, error: PARAM_NAMES_UNAVAILABLE_ERROR }
  }
  if (requireExactLength ? rawArgs.length !== paramNames.length : rawArgs.length > paramNames.length) {
    return { args: {}, error: PARAM_NAMES_MISMATCH_ERROR }
  }
  const hydrated: Record<string, any> = Object.create(null)
  for (let i = 0; i < rawArgs.length; i++) {
    if (Object.prototype.hasOwnProperty.call(rawArgs, i)) {
      hydrated[paramNames[i]] = rawArgs[i]
    }
  }
  return { args: hydrated }
}

/**
 * Hydrate positional argument arrays (`[a, b]` or sparse `[, b]`) into a null-prototype record
 * keyed by `paramNames`. Fails closed (returning an empty record, never numeric keys) when
 * `paramNames` is unavailable or shorter than the array so unnamed values cannot bypass intake
 * field-name redaction. Named object literals are returned as-is; `0` and `undefined` yield `{}`.
 */
export function hydrateArgs(rawArgs: EntryArgs | undefined, paramNames?: readonly string[]): Record<string, any> {
  return hydratePositionalArgs(rawArgs, paramNames, false).args
}

function variableNamesConflict(previous?: readonly string[], current?: readonly string[]): boolean {
  return (
    previous !== undefined &&
    current !== undefined &&
    (previous.length !== current.length || previous.some((name, index) => name !== current[index]))
  )
}

function resolveProbeVariableNames(probes: InitializedProbe[]): ProbeVariableNames {
  // Resolve `{ paramNames, localNames }` atomically from one probe (preferring a probe with both)
  // so we never mix arrays across probes. Reject a probe outright if an explicitly provided field
  // is malformed, and fail closed if valid probes disagree on the function's positional layout.
  let complete: ProbeVariableNames | undefined
  let fallback: ProbeVariableNames | undefined
  let seenParamNames: readonly string[] | undefined
  let seenLocalNames: readonly string[] | undefined
  for (let i = probes.length - 1; i >= 0; i--) {
    const where = probes[i].where
    if (
      (where.paramNames !== undefined && !isValidNameArray(where.paramNames)) ||
      (where.localNames !== undefined && !isValidNameArray(where.localNames))
    ) {
      continue
    }
    const paramNames = where.paramNames
    const localNames = where.localNames
    if (variableNamesConflict(seenParamNames, paramNames) || variableNamesConflict(seenLocalNames, localNames)) {
      return {}
    }
    seenParamNames ??= paramNames
    seenLocalNames ??= localNames
    if (!complete && paramNames && localNames) {
      complete = { paramNames, localNames }
    }
    if (!fallback && (paramNames || localNames)) {
      fallback = { paramNames, localNames }
    }
  }
  return complete ?? fallback ?? {}
}

/**
 * Called when entering an instrumented function via `globalThis.$dd1.<functionId>(args?, self?)`.
 *
 * Returns a callable per-invocation handle `p(value?, frame?, self?)` (with `p.$ddt(error, args?,
 * self?)` attached for exceptions), or `undefined` when no probe captured the call. The handle
 * retains the entry receiver and arguments so exit hooks only receive reassigned parameters or an
 * updated receiver when they may have changed.
 *
 * Never throws (load-bearing): instrumented code runs this before `try` so an error here would
 * escape the user's function directly without reaching the injected `catch`.
 *
 * @param probes - Array of probes for this function
 * @param rawArgs - Function arguments array/object, or `0` / `undefined` when the function has no parameters
 * @param self - The 'this' context
 * @param skipFrames - Stack frames to skip above `captureStackTrace` (1 for direct calls, 2 via `$dd1`)
 * @param preResolvedVariableNames - Optional pre-validated variable names cached at probe registration
 * @returns A callable handle for this invocation, or undefined if no probe captured it
 */
export function onEntry(
  probes: InitializedProbe[],
  rawArgs?: EntryArgs,
  self?: any,
  skipFrames = 1,
  preResolvedVariableNames?: ProbeVariableNames
): CallableInvocationHandle | undefined {
  const start = performance.now()
  const captureCtx: CaptureContext = { deadline: start + SNAPSHOT_TIMEOUT_MS, timedOut: false }
  let invocation: InvocationHandle | undefined

  try {
    let resolvedVariableNames = preResolvedVariableNames
    let hydratedArgsResult: HydratedArgsResult | undefined

    // TODO: A lot of repeated work performed for each probe that could be shared between probes
    for (const probe of probes) {
      if (!enforceProbeLifetimeBudget(probe)) {
        continue
      }

      // Skip if sampling budget is exceeded
      if (
        start - probe.lastCaptureMs < probe.msBetweenSampling ||
        !checkGlobalSnapshotBudget(start, isSnapshotProducingProbe(probe))
      ) {
        continue
      }

      // Update last capture time
      probe.lastCaptureMs = start

      // Hydrate lazily after lifetime and sampling checks so sampled-out calls do not allocate.
      resolvedVariableNames ??= resolveProbeVariableNames(probes)
      hydratedArgsResult ??= hydratePositionalArgs(rawArgs, resolvedVariableNames.paramNames, true)
      const { args, error: entryArgsError } = hydratedArgsResult

      let timestamp: number | undefined
      let message: string | undefined
      let entryCaptureExpressions: Record<string, any> | undefined
      let evaluationErrors: ActiveEntry['evaluationErrors'] | undefined
      if (probe.evaluateAt === 'ENTRY') {
        if (entryArgsError) {
          // Positional entry arguments could not be safely named: never evaluate `when` against an
          // incomplete context (missing identifiers fall back to `globalObject` and `isDefined`
          // absorbs missing references).
          if (probe.condition) {
            if (checkConditionErrorBudget(probe, start)) {
              queueDebuggerSnapshot({
                probe,
                start,
                timestamp: timeStampNow(),
                evaluationErrors: [{ expr: probe.when!.dsl, message: entryArgsError.message }],
              })
            }
            continue
          }

          timestamp = timeStampNow()
          message = probe.template
          if (probe.evaluateTemplate) {
            evaluationErrors = appendEvaluationError(evaluationErrors, entryArgsError)
          }
          if (probe.compiledCaptureExpressions?.length) {
            evaluationErrors = appendEvaluationError(evaluationErrors, entryArgsError)
          }
        } else {
          // Build context for condition and message evaluation
          const context = { ...args, this: self }

          try {
            // Check condition - if it fails, don't evaluate or capture anything
            if (!evaluateProbeCondition(probe, context)) {
              continue
            }
          } catch (error) {
            if (isConditionEvaluationError(error) && checkConditionErrorBudget(probe, start)) {
              queueDebuggerSnapshot({
                probe,
                start,
                timestamp: timeStampNow(),
                evaluationErrors: [error.evaluationError],
              })
            }
            continue
          }

          timestamp = timeStampNow()
          message = evaluateProbeMessage(probe, context)

          const captureExpressionsResult = evaluateCaptureExpressions(probe, context, captureCtx)
          if (captureExpressionsResult) {
            entryCaptureExpressions = captureExpressionsResult.values
            evaluationErrors = captureExpressionsResult.evaluationErrors
            if (captureCtx.timedOut) {
              continue
            }
          }
        }
      }

      // Special case for evaluateAt=EXIT with a condition: we only capture the return snapshot
      const shouldCaptureEntrySnapshot = probe.captureSnapshot && (probe.evaluateAt === 'ENTRY' || !probe.condition)
      let entry: ActiveEntry['entry'] | undefined
      if (shouldCaptureEntrySnapshot) {
        if (entryArgsError) {
          evaluationErrors = appendEvaluationError(evaluationErrors, entryArgsError)
        }
        entry = {
          arguments: captureArguments(args, self, probe.capture, captureCtx),
        }
      } else if (entryCaptureExpressions) {
        entry = {
          captureExpressions: entryCaptureExpressions,
        }
      }

      invocation ??= {
        entries: [],
        self,
        args,
        paramNames: resolvedVariableNames.paramNames,
        localNames: resolvedVariableNames.localNames,
        entryArgsError,
      }
      invocation.entries.push({
        probe,
        start,
        timestamp,
        message,
        evaluationErrors,
        entry,
        stack: isSnapshotProducingProbe(probe) ? captureStackTrace(skipFrames) : undefined,
        rumAction: shouldTrackProbeHitsAsRumActions() ? startProbeRumAction(probe) : undefined,
      })
    }
  } catch (error) {
    // Entries already collected are complete, so they still report.
    monitorError(error)
  }

  if (!invocation) {
    return undefined
  }

  return createInvocationHandle(invocation)
}

function createInvocationHandle(invocation: InvocationHandle): CallableInvocationHandle {
  const handle = (<T = undefined>(value?: T, frame?: ExitFrame, exitSelf?: any): T =>
    onReturn(invocation, value, frame, exitSelf) as T) as CallableInvocationHandle
  handle.$ddt = (error: unknown, exitArgs?: EntryArgs, exitSelf?: any): void => {
    onThrow(invocation, error, exitArgs, exitSelf)
  }
  return handle
}

/**
 * Release the receiver and the arguments that an invocation handle keeps from the function's entry,
 * so the handle doesn't keep them alive once the function has exited. The exit hooks get them again
 * when they may have changed: the arguments when the function may reassign a parameter, and the
 * receiver when it's the alias that `super()` sets in a derived class constructor.
 *
 * The return hook releases them once it has reported every probe: if it throws first, the generated
 * catch hands the same handle to the throw hook, which reports the remaining probes with them. No
 * exit hook runs after the throw hook, so it releases them before reporting.
 */
function releaseInvocationContext(invocation: InvocationHandle): void {
  invocation.self = undefined
  invocation.args = undefined
  invocation.paramNames = undefined
  invocation.localNames = undefined
  invocation.entryArgsError = undefined
}

/**
 * Take a probe's entry state out of an invocation handle. Emptying the slot keeps one snapshot per
 * probe per invocation when a function reaches two exit hooks (`try { return a } finally
 * { return b }`, or an exit hook that throws into the generated catch): the first exit wins.
 *
 * Also stops the entry's RUM action, even if the probe was discarded, so it isn't left open.
 */
function consumeEntry(
  entries: InvocationHandle['entries'],
  index: number,
  outcome: 'return' | 'throw',
  error?: unknown
): ActiveEntry | undefined {
  const entry = entries[index]
  if (!entry) {
    return undefined
  }
  entries[index] = undefined
  if (entry.rumAction) {
    stopProbeRumAction(entry.rumAction, outcome, error)
  }
  return entry.probe.discarded ? undefined : entry
}

/**
 * Partition the combined exit `frame` (in-scope locals + reassigned parameters, which are disjoint).
 *
 * Positional array frames lay out locals in `0 .. localCount - 1` (eliding out-of-scope slots with
 * sparse holes) followed by reassigned parameters at `localCount + j` indexed by `paramNames`.
 * Fails closed (rejecting the entire frame without numeric keys or `localCount = 0` guessing) when
 * `localNames` is missing or the frame exceeds the declared name bounds.
 *
 * Known limitation (by design): because the flat exit-frame ABI omits an explicit `localCount`
 * delimiter to keep injected bundle size minimal, `frame.length <= localCount + paramNames.length`
 * cannot detect stale metadata whose `localNames.length` differs from the instrumented function
 * when entry arity still matches (an extra local can land in a reassigned-parameter slot, or vice
 * versa), just as arity checks cannot detect same-length variable renames or reorders. Correct
 * name alignment therefore relies on per-build SymDB resolution (`debugId` / immutable `version`)
 * in the delivery API rather than runtime exit-frame framing.
 *
 * Named object frames fall back to partitioning against the keys captured in `entryArgs`.
 */
function partitionExitFrame(
  entryArgs: Record<string, any>,
  frame?: ExitFrame,
  paramNames?: readonly string[],
  localNames?: readonly string[]
): PartitionedExitFrame {
  if (!frame || typeof frame !== 'object') {
    return { args: entryArgs, locals: {} }
  }
  if (Array.isArray(frame)) {
    if (frame.length === 0) {
      return { args: entryArgs, locals: {} }
    }
    if (!isValidNameArray(localNames)) {
      // Without `localNames`, the boundary between locals and reassigned params is unknown; reject
      // the frame and avoid presenting retained entry args as current exit args.
      return { args: {}, locals: {}, error: EXIT_FRAME_UNAVAILABLE_ERROR }
    }
    const localCount = localNames.length
    const hasReassignedParamSlots = frame.length > localCount
    if (hasReassignedParamSlots) {
      if (!isValidNameArray(paramNames)) {
        return { args: {}, locals: {}, error: EXIT_FRAME_UNAVAILABLE_ERROR }
      }
      if (frame.length > localCount + paramNames.length) {
        return { args: {}, locals: {}, error: EXIT_FRAME_MISMATCH_ERROR }
      }
    }

    let updatedArgs: Record<string, any> | undefined
    const locals: Record<string, any> = Object.create(null)
    for (let i = 0; i < frame.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(frame, i)) {
        continue
      }
      if (i < localCount) {
        locals[localNames[i]] = frame[i]
      } else {
        if (!updatedArgs) {
          const target: Record<string, any> = Object.create(null)
          updatedArgs = Object.assign(target, entryArgs)
        }
        updatedArgs[paramNames![i - localCount]] = frame[i]
      }
    }
    return { args: updatedArgs ?? entryArgs, locals }
  }
  const recordFrame = frame as Record<string, any>
  let updatedArgs: Record<string, any> | undefined
  const locals: Record<string, any> = Object.create(null)
  for (const key of Object.keys(recordFrame)) {
    if (Object.prototype.hasOwnProperty.call(entryArgs, key)) {
      if (!updatedArgs) {
        const target: Record<string, any> = Object.create(null)
        updatedArgs = Object.assign(target, entryArgs)
      }
      updatedArgs[key] = recordFrame[key]
    } else {
      locals[key] = recordFrame[key]
    }
  }
  return { args: updatedArgs ?? entryArgs, locals }
}

/**
 * Called when exiting an instrumented function normally via `handle(value?, frame?, self?)`.
 *
 * @param invocation - Internal state for the invocation that is exiting
 * @param value - Return value
 * @param frame - Combined in-scope locals and reassigned parameters, or `0` / `undefined` when empty
 * @param self - Updated 'this' context (derived class constructors), or `undefined` to reuse entry `self`
 * @returns The return value (passed through)
 */
function onReturn(invocation: InvocationHandle, value?: any, frame?: ExitFrame, self?: any): any {
  const entries = invocation.entries
  // `try { return 1 } finally { return 2 }` (or `finally { throw }`) invokes exit twice;
  // keeping the first snapshot avoids re-running against cleared invocation state.
  if (!entries.some(Boolean)) {
    return value
  }
  const entryArgs = invocation.args ?? {}
  const entryArgsError = invocation.entryArgsError
  const rawExitFrame = partitionExitFrame(entryArgs, frame, invocation.paramNames, invocation.localNames)
  let args = rawExitFrame.args
  let locals = rawExitFrame.locals
  let exitFrameError = rawExitFrame.error
  if (entryArgsError && Array.isArray(frame) && frame.length > 0) {
    // Entry hydration already proved the probe's variable-name metadata is missing or stale;
    // never label positional exit slots under untrusted `localNames` / `paramNames`.
    args = {}
    locals = {}
    exitFrameError ??=
      entryArgsError === PARAM_NAMES_UNAVAILABLE_ERROR ? EXIT_FRAME_UNAVAILABLE_ERROR : EXIT_FRAME_MISMATCH_ERROR
  }
  const exitHydrationError = exitFrameError ?? entryArgsError
  const effectiveSelf = self === undefined ? invocation.self : self
  const end = performance.now()
  const captureCtx: CaptureContext = { deadline: performance.now() + SNAPSHOT_TIMEOUT_MS, timedOut: false }

  // TODO: A lot of repeated work performed for each probe that could be shared between probes
  for (let i = 0; i < entries.length; i++) {
    const result = consumeEntry(entries, i, 'return')
    if (!result) {
      continue
    }
    const probe = result.probe

    result.duration = end - result.start

    if (probe.evaluateAt === 'EXIT') {
      result.timestamp = timeStampNow()

      if (exitHydrationError) {
        if (probe.condition) {
          if (checkConditionErrorBudget(probe, end)) {
            queueDebuggerSnapshot({
              probe,
              start: result.start,
              timestamp: result.timestamp,
              duration: result.duration,
              evaluationErrors: [{ expr: probe.when!.dsl, message: exitHydrationError.message }],
            })
          }
          continue
        }

        result.message = probe.template
        if (probe.evaluateTemplate) {
          result.evaluationErrors = appendEvaluationError(result.evaluationErrors, exitHydrationError)
        }
        if (!probe.captureSnapshot && probe.compiledCaptureExpressions?.length) {
          result.evaluationErrors = appendEvaluationError(result.evaluationErrors, exitHydrationError)
        }
      } else {
        const context = {
          ...args,
          ...locals,
          this: effectiveSelf,
          $dd_duration: result.duration,
          $dd_return: value,
        }

        try {
          if (!evaluateProbeCondition(probe, context)) {
            continue
          }
        } catch (error) {
          if (isConditionEvaluationError(error) && checkConditionErrorBudget(probe, end)) {
            queueDebuggerSnapshot({
              probe,
              start: result.start,
              timestamp: result.timestamp,
              duration: result.duration,
              evaluationErrors: [error.evaluationError],
            })
          }
          continue
        }

        result.message = evaluateProbeMessage(probe, context)

        if (!probe.captureSnapshot) {
          const captureExpressionsResult = evaluateCaptureExpressions(probe, context, captureCtx)
          if (captureExpressionsResult) {
            if (captureExpressionsResult.values) {
              result.return = {
                captureExpressions: captureExpressionsResult.values,
              }
            }
            result.evaluationErrors = mergeArrays(result.evaluationErrors, captureExpressionsResult.evaluationErrors)
            if (captureCtx.timedOut) {
              continue
            }
          }
        }
      }

      if (shouldTrackProbeHitsAsRumActions()) {
        result.rumAction = addExitProbeRumAction(probe, 'return')
      }
    }

    if (probe.captureSnapshot) {
      result.evaluationErrors = appendEvaluationError(result.evaluationErrors, entryArgsError)
      result.evaluationErrors = appendEvaluationError(result.evaluationErrors, exitFrameError)
      result.return = {
        arguments: captureArguments(args, effectiveSelf, probe.capture, captureCtx),
        locals: {
          ...captureFields(locals, probe.capture, captureCtx),
          '@return': capture(value, probe.capture, captureCtx),
        },
      }
    }

    queueDebuggerSnapshot(result)
  }

  releaseInvocationContext(invocation)
  return value
}

/**
 * Called when exiting an instrumented function via exception via `handle.$ddt(error, args?, self?)`.
 * Builds with Exception Replay call `globalThis.$dc1?.<id>?.(...)` instead, which invokes `handle.$ddt`.
 *
 * @param invocation - Internal state for the invocation that is exiting
 * @param error - The thrown value
 * @param exitArgs - Reassigned parameters (or full arguments from `onCatch`), or `0` / `undefined`
 * @param self - Updated 'this' context (derived class constructors), or `undefined` to reuse entry `self`
 */
function onThrow(invocation: InvocationHandle, error: unknown, exitArgs?: EntryArgs, self?: any): void {
  const entries = invocation.entries
  if (!entries.some(Boolean)) {
    return
  }
  const entryArgs = invocation.args ?? {}
  const entryArgsError = invocation.entryArgsError
  let args: Record<string, any>
  let throwHydrationError: EvaluationError | undefined
  if (exitArgs && typeof exitArgs === 'object') {
    if (Array.isArray(exitArgs)) {
      // `$ddt` emits reassigned parameters as a sparse positional array with trailing holes
      // trimmed, so `exitArgs.length <= paramNames.length` (not exact equality) is expected.
      const hydratedExit = hydratePositionalArgs(exitArgs, invocation.paramNames, false)
      if (hydratedExit.error) {
        args = {}
        throwHydrationError = hydratedExit.error
      } else if (entryArgsError) {
        args = {}
        throwHydrationError = entryArgsError
      } else {
        args = Object.assign(Object.create(null), entryArgs, hydratedExit.args)
      }
    } else {
      // Named object (e.g. Exception Replay `$dc1` or legacy build) carries full real names.
      args = Object.assign(Object.create(null), entryArgs, exitArgs)
    }
  } else {
    args = entryArgs
    throwHydrationError = entryArgsError
  }
  const effectiveSelf = self === undefined ? invocation.self : self
  releaseInvocationContext(invocation)
  const end = performance.now()
  const captureCtx: CaptureContext = { deadline: performance.now() + SNAPSHOT_TIMEOUT_MS, timedOut: false }

  // TODO: A lot of repeated work performed for each probe that could be shared between probes
  for (let i = 0; i < entries.length; i++) {
    const result = consumeEntry(entries, i, 'throw', error)
    if (!result) {
      continue
    }
    const probe = result.probe

    result.duration = end - result.start
    result.exception = error

    if (probe.evaluateAt === 'EXIT') {
      result.timestamp = timeStampNow()

      if (throwHydrationError) {
        if (probe.condition) {
          if (checkConditionErrorBudget(probe, end)) {
            queueDebuggerSnapshot({
              probe,
              start: result.start,
              timestamp: result.timestamp,
              duration: result.duration,
              evaluationErrors: [{ expr: probe.when!.dsl, message: throwHydrationError.message }],
            })
          }
          continue
        }

        result.message = probe.template
        if (probe.evaluateTemplate) {
          result.evaluationErrors = appendEvaluationError(result.evaluationErrors, throwHydrationError)
        }
        if (!probe.captureSnapshot && probe.compiledCaptureExpressions?.length) {
          result.evaluationErrors = appendEvaluationError(result.evaluationErrors, throwHydrationError)
        }
      } else {
        const context = {
          ...args,
          this: effectiveSelf,
          $dd_duration: result.duration,
          $dd_exception: error,
        }

        try {
          if (!evaluateProbeCondition(probe, context)) {
            continue
          }
        } catch (error) {
          if (isConditionEvaluationError(error) && checkConditionErrorBudget(probe, end)) {
            queueDebuggerSnapshot({
              probe,
              start: result.start,
              timestamp: result.timestamp,
              duration: result.duration,
              evaluationErrors: [error.evaluationError],
            })
          }
          continue
        }

        result.message = evaluateProbeMessage(probe, context)

        if (!probe.captureSnapshot) {
          const captureExpressionsResult = evaluateCaptureExpressions(probe, context, captureCtx)
          if (captureExpressionsResult) {
            if (captureExpressionsResult.values) {
              result.return = {
                captureExpressions: captureExpressionsResult.values,
              }
            }
            result.evaluationErrors = mergeArrays(result.evaluationErrors, captureExpressionsResult.evaluationErrors)
            if (captureCtx.timedOut) {
              continue
            }
          }
        }
      }

      if (shouldTrackProbeHitsAsRumActions()) {
        result.rumAction = addExitProbeRumAction(probe, 'throw', error)
      }
    }

    let throwArguments: Record<string, any> | undefined
    if (probe.captureSnapshot) {
      result.evaluationErrors = appendEvaluationError(result.evaluationErrors, throwHydrationError)
      throwArguments = captureArguments(args, effectiveSelf, probe.capture, captureCtx)
    }

    const throwable = formatThrowable(error)
    if (throwArguments) {
      result.return = { arguments: throwArguments, throwable }
    } else if (result.return?.captureExpressions) {
      result.return = { captureExpressions: result.return.captureExpressions, throwable }
    } else {
      result.return = { throwable }
    }

    queueDebuggerSnapshot(result)
  }
}

/**
 * Queue a debugger snapshot for delivery via the debugger's own transport.
 *
 * @param result - The result of the probe execution
 */
function queueDebuggerSnapshot(result: ActiveEntry): void {
  const probe = result.probe
  if (!debuggerBatch || !debuggerConfig) {
    display.warn('Transport is not initialized. Make sure DD_DEBUGGER.init() has been called.')
    return
  }

  const version = globalObj.DD_DEBUGGER!.version
  const captures = (
    result.entry || result.return
      ? {
          entry: result.entry,
          return: result.return,
        }
      : undefined
  ) as ContextValue
  const debugIds = buildSnapshotDebugIds(result)

  const payload = {
    message: result.message,
    service: debuggerConfig.service,
    ddtags: getDebuggerDDtags(version),
    _dd: (debugIds ? { debug_ids: debugIds } : undefined) as ContextValue,
    // TODO: Fill out logger with the right information
    logger: {
      name: probe.where.typeName,
      method: probe.where.methodName,
      version,
      // thread_id: 1,
      thread_name: threadName,
    },
    debugger: {
      snapshot: {
        id: result.rumAction?.snapshotId ?? generateUUID(),
        timestamp: result.timestamp!,
        probe: {
          id: probe.id,
          version: probe.version,
          location: {
            method: probe.where.methodName,
            type: probe.where.typeName,
          },
        },
        evaluationErrors: result.evaluationErrors,
        stack: result.stack,
        language: 'javascript',
        duration: result.duration === undefined ? undefined : result.duration * 1e6, // to nanoseconds (might be undefined in case of eval errors)
        captures,
      },
    },
  }

  debuggerBatch.add(payload)
  recordProbeEventSent(probe)
}

/**
 * A snapshot that no probe produced: Exception Replay captures one for each instrumented frame an
 * exception leaves (see `exceptionReplay.ts`).
 */
export interface ExceptionSnapshot {
  id: string
  exceptionId: string
  timestamp: number
  message: string
  /**
   * ID of the instrumented function, as the build plugin generates it. It's opaque: the SDK doesn't
   * know the function's file and name.
   */
  functionId: string
  stack: StackFrame[]
  arguments: Record<string, any>
  throwable: Throwable
}

/**
 * Whether snapshots can be sent, which requires `DD_DEBUGGER.init()` to have been called.
 */
export function isDebuggerTransportInitialized(): boolean {
  return debuggerBatch !== undefined && debuggerConfig !== undefined
}

/**
 * Queue an Exception Replay snapshot for delivery via the debugger's own transport. Does nothing
 * until `DD_DEBUGGER.init()` has been called.
 */
export function queueExceptionSnapshot(snapshot: ExceptionSnapshot): void {
  if (!debuggerBatch || !debuggerConfig) {
    return
  }

  const version = globalObj.DD_DEBUGGER!.version
  const debugIds = buildDebugIdByUrl(collectStackFrameUrls(snapshot.throwable.stacktrace, snapshot.stack))

  debuggerBatch.add({
    message: snapshot.message,
    service: debuggerConfig.service,
    ddtags: getDebuggerDDtags(version),
    _dd: (debugIds ? { debug_ids: debugIds } : undefined) as ContextValue,
    logger: {
      version,
      thread_name: threadName,
    },
    debugger: {
      snapshot: {
        id: snapshot.id,
        // Marks the snapshot as an Exception Replay snapshot in the Datadog UI
        exceptionId: snapshot.exceptionId,
        timestamp: snapshot.timestamp,
        probe: {
          // No probe produced the snapshot, so like the tracers' Exception Replay, give it a probe
          // ID of its own
          id: generateUUID(),
          version: 0,
          location: { functionId: snapshot.functionId },
        },
        stack: snapshot.stack,
        language: 'javascript',
        captures: {
          return: { arguments: snapshot.arguments, throwable: snapshot.throwable },
        } as ContextValue,
      },
    },
  })
}

function buildSnapshotDebugIds(result: ActiveEntry) {
  return buildDebugIdByUrl(collectStackFrameUrls(result.return?.throwable?.stacktrace, result.stack))
}

function collectStackFrameUrls(...stacks: Array<StackFrame[] | undefined>): string[] {
  const urls: string[] = []
  for (const stack of stacks) {
    appendStackFrameUrls(urls, stack)
  }
  return urls
}

function appendStackFrameUrls(urls: string[], stack: StackFrame[] | undefined): void {
  if (!stack) {
    return
  }

  for (const { fileName } of stack) {
    urls.push(fileName)
  }
}

/**
 * Capture a function's arguments, along with its receiver as `this` unless it's the global object.
 */
export function captureArguments(
  args: Record<string, any>,
  self: any,
  captureOptions: CaptureOptions,
  captureCtx: CaptureContext
): Record<string, any> {
  const fields = captureFields(args, captureOptions, captureCtx)
  if (self !== globalObject) {
    fields.this = capture(self, captureOptions, captureCtx)
  }
  return fields
}

function getDebuggerDDtags(debuggerVersion: string): string {
  if (!cachedDDtags) {
    cachedDDtags = [
      buildTag('sdk_version', debuggerVersion),
      buildTag('debugger_version', debuggerVersion),
      buildTag('env', debuggerConfig?.env),
      buildTag('service', debuggerConfig?.service),
      buildTag('version', debuggerConfig?.version),
    ].join(',')
  }

  return cachedDDtags
}

function detectThreadName() {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    return 'main'
  }
  if (typeof ServiceWorkerGlobalScope !== 'undefined' && self instanceof ServiceWorkerGlobalScope) {
    return 'service-worker'
  }
  if (typeof importScripts === 'function') {
    return 'web-worker'
  }
  return 'unknown'
}

function shouldTrackProbeHitsAsRumActions(): boolean {
  return debuggerConfig !== undefined && debuggerConfig.trackProbeHitsAsRumActions !== false
}

function isSnapshotProducingProbe(probe: InitializedProbe): boolean {
  return probe.captureSnapshot || (probe.compiledCaptureExpressions?.length ?? 0) > 0
}

declare const ServiceWorkerGlobalScope: typeof EventTarget
declare function importScripts(...urls: string[]): void
