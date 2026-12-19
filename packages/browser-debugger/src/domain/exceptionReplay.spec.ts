import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { computeStackTrace } from '@datadog/browser-core'
import { mockClock, registerCleanupTask } from '@datadog/browser-core/test'
import type { Clock } from '@datadog/browser-core/test'
import { initDebuggerTransport, onEntry, resetDebuggerTransport } from './api'
import {
  collectExceptionReplay,
  createCatchProxy,
  onCatch,
  registerExceptionReplayPlugin,
  resetExceptionReplay,
  sendExceptionReplay,
} from './exceptionReplay'
import type { CallableInvocationHandle } from './invocation'
import { addProbe, checkGlobalSnapshotBudget, clearProbes, getProbes } from './probes'
import { createProbe } from './probe.specHelper'

// The build plugin generates opaque hashes as function IDs, like these
const THROWING_FUNCTION_ID = 'm1pJX-uI2AIf'
const CALLING_FUNCTION_ID = 'Qc4vT9_wLs0e'

interface SentSnapshot {
  id: string
  exceptionId: string
  probe: { location: { functionId: string } }
  captures: { return: { arguments: Record<string, unknown>; throwable: { message: string } } }
}

describe('exceptionReplay', () => {
  let mockBatchAdd: Mock

  function initTransport(overrides: Record<string, unknown> = {}) {
    resetDebuggerTransport()
    initDebuggerTransport(
      { service: 'test-service', env: 'test-env', ...overrides } as any,
      { add: mockBatchAdd } as any
    )
  }

  // The functions below stand in for instrumented code: the build plugin calls `$dc1.<id>` from the
  // catch block it wraps around each function body, then rethrows.

  function throwingFunction(value: number, secret?: string) {
    try {
      throw new Error(`boom ${value}`)
    } catch (e) {
      onCatch(THROWING_FUNCTION_ID, e, undefined, { value, secret })
      throw e
    }
  }

  function callingFunction(a: number, b: number) {
    try {
      return throwingFunction(a + b)
    } catch (e) {
      onCatch(CALLING_FUNCTION_ID, e, undefined, { a, b })
      throw e
    }
  }

  function outerFunction() {
    try {
      return callingFunction(1, 2)
    } catch (e) {
      onCatch('src/outer.ts;outerFunction', e, undefined, {})
      throw e
    }
  }

  function outermostFunction() {
    try {
      return outerFunction()
    } catch (e) {
      onCatch('src/outermost.ts;outermostFunction', e, undefined, {})
      throw e
    }
  }

  // Reading its argument advances the clock, like a capture that takes `ms` and can't be interrupted
  function slowFunction(clock: Clock, ms: number) {
    const args = {
      get value() {
        clock.tick(ms)
        return 1
      },
    }
    try {
      throw new Error('slow')
    } catch (e) {
      onCatch('src/slow.ts;slowFunction', e, undefined, args)
      throw e
    }
  }

  function catchError(fn: () => unknown): unknown {
    let error: unknown
    try {
      fn()
    } catch (e) {
      error = e
    }
    expect(error).toBeDefined()
    return error
  }

  // Like RUM: assemble the error event, then collect it
  function reportError(error: unknown) {
    const attributes = collectExceptionReplay(error)
    sendExceptionReplay(error)
    return attributes
  }

  // Whether, once an async function resumes from an `await` that rejects, its stack shows the
  // function awaiting it on the line of its `await`. Chrome and Edge 80 (V8 8.0) only show it after
  // an `await` that fulfills.
  async function hasAsyncCallersOnAwaitLine(): Promise<boolean> {
    async function resumedFunction() {
      try {
        await Promise.reject(new Error())
        return []
      } catch {
        return computeStackTrace(new Error()).stack
      }
    }
    async function awaitingCaller() {
      return [computeStackTrace(new Error()).stack[0].line, await resumedFunction()] as const
    }
    const [awaitLine, resumedFrames] = await awaitingCaller()
    return resumedFrames.some((frame) => frame.func?.includes('awaitingCaller') && frame.line === awaitLine)
  }

  function stackIndexOf(error: unknown, functionName: string): number {
    return computeStackTrace(error).stack.findIndex((frame) => frame.func?.includes(functionName))
  }

  function sentSnapshots(): SentSnapshot[] {
    return mockBatchAdd.mock.calls.map(
      ([payload]) => (payload as { debugger: { snapshot: SentSnapshot } }).debugger.snapshot
    )
  }

  beforeEach(() => {
    clearProbes()
    mockBatchAdd = vi.fn()
    initTransport()
    ;(window as any).DD_DEBUGGER = { version: '0.0.1' }
    registerExceptionReplayPlugin(() => true)

    registerCleanupTask(() => {
      delete (window as any).DD_DEBUGGER
      resetExceptionReplay()
      resetDebuggerTransport()
      clearProbes()
    })
  })

  it('should send a snapshot for each captured frame, and link them to the reported error', () => {
    const error = catchError(() => callingFunction(1, 2))

    const attributes = reportError(error)!

    expect(attributes.frames.map(({ index }) => index)).toEqual([
      stackIndexOf(error, 'throwingFunction'),
      stackIndexOf(error, 'callingFunction'),
    ])
    const snapshots = sentSnapshots()
    expect(snapshots.map(({ id }) => id)).toEqual(attributes.frames.map(({ snapshotId }) => snapshotId))
    expect(snapshots.map(({ exceptionId }) => exceptionId)).toEqual([attributes.exceptionId, attributes.exceptionId])
  })

  it('should capture the arguments of each frame', () => {
    const error = catchError(() => callingFunction(1, 2))

    reportError(error)

    const [throwingSnapshot, callingSnapshot] = sentSnapshots()
    expect(throwingSnapshot.probe.location).toEqual({ functionId: THROWING_FUNCTION_ID })
    expect(throwingSnapshot.captures.return.arguments.value).toEqual({ type: 'number', value: '3' })
    expect(throwingSnapshot.captures.return.throwable.message).toBe('boom 3')
    expect(callingSnapshot.probe.location).toEqual({ functionId: CALLING_FUNCTION_ID })
    expect(callingSnapshot.captures.return.arguments).toEqual(
      expect.objectContaining({ a: { type: 'number', value: '1' }, b: { type: 'number', value: '2' } })
    )
  })

  it('should send snapshots in the same envelope as probe snapshots', () => {
    const error = catchError(() => throwingFunction(1))

    reportError(error)

    const payload = mockBatchAdd.mock.lastCall![0]
    expect(payload).toEqual(
      expect.objectContaining({
        message: 'Error: boom 1',
        service: 'test-service',
        ddtags: expect.stringContaining('env:test-env'),
        // The function ID is opaque, so the SDK doesn't know the function's file and name
        logger: { version: '0.0.1', thread_name: 'main' },
      })
    )
    expect(payload.debugger.snapshot).toEqual(
      expect.objectContaining({
        language: 'javascript',
        probe: { id: expect.any(String), version: 0, location: expect.any(Object) },
        stack: expect.arrayContaining([
          expect.objectContaining({ function: expect.stringContaining('throwingFunction') }),
        ]),
      })
    )
  })

  it('should redact sensitive arguments', () => {
    const error = catchError(() => throwingFunction(1, 'hunter2'))

    reportError(error)

    expect(sentSnapshots()[0].captures.return.arguments.secret).toEqual({
      type: 'string',
      notCapturedReason: 'redactedIdent',
    })
  })

  it('should only capture the three innermost frames', () => {
    const error = catchError(outermostFunction)

    const attributes = reportError(error)!

    expect(attributes.frames.map(({ index }) => index)).toEqual([
      stackIndexOf(error, 'throwingFunction'),
      stackIndexOf(error, 'callingFunction'),
      stackIndexOf(error, 'outerFunction'),
    ])
  })

  it('should capture async functions', async () => {
    async function asyncThrowingFunction() {
      try {
        await Promise.resolve()
        throw new Error('async boom')
      } catch (e) {
        onCatch('src/async.ts;asyncThrowingFunction', e, undefined, {})
        throw e
      }
    }

    const error = await asyncThrowingFunction().then(
      () => undefined,
      (e: unknown) => e
    )

    const attributes = reportError(error)!

    // The error is created in `asyncThrowingFunction`, so its frame is the innermost one. Some
    // browsers, like Safari 14, leave the function's name out of the stack after an `await`.
    expect(attributes.frames[0].index).toBe(0)
  })

  it('should capture an async function awaiting a callee that throws before its first await', async () => {
    async function asyncCallee(value: number) {
      try {
        if (value > 0) {
          throw new Error('boom')
        }
        await Promise.resolve()
      } catch (e) {
        onCatch('src/async.ts;asyncCallee', e, undefined, { value })
        throw e
      }
    }
    async function asyncCaller() {
      try {
        await asyncCallee(1)
      } catch (e) {
        onCatch('src/async.ts;asyncCaller', e, undefined, {})
        throw e
      }
    }
    let error: unknown
    async function awaitingFunction() {
      try {
        await asyncCaller()
      } catch (e) {
        error = e
      }
    }

    await awaitingFunction()
    const attributes = reportError(error)!

    const indexes = attributes.frames.map(({ index }) => index)
    // `asyncCallee` throws before its first `await`, so its frame is the innermost one. Once
    // `asyncCaller` resumes, its stack shows `awaitingFunction` as an async frame located at the
    // `await`, while the error's stack has it at the call. Browsers that don't show it on that line,
    // or don't show it at all, leave `asyncCaller` without a snapshot, but never put it elsewhere.
    if (await hasAsyncCallersOnAwaitLine()) {
      expect(indexes).toEqual([0, 1])
    } else {
      expect([[0], [0, 1]]).toContainEqual(indexes)
    }
  })

  it('should not link a function without callers to an unrelated frame of the same script', async () => {
    function rejectLater() {
      return new Promise((_, reject) => {
        setTimeout(function timerCallback() {
          reject(new Error('boom'))
        })
      })
    }
    async function awaitingFunction() {
      try {
        await rejectLater()
      } catch (e) {
        onCatch('src/async.ts;awaitingFunction', e, undefined, {})
        throw e
      }
    }

    // Not awaited, so `awaitingFunction` has no callers once it resumes
    const error = await new Promise((resolve) => {
      awaitingFunction().catch(resolve)
    })

    // The error's only frame is `timerCallback`, from the same script as `awaitingFunction`
    expect(reportError(error)).toBeUndefined()
  })

  it('should not link an unnamed function without callers to a named frame of the same script', async () => {
    function rejectLater() {
      return new Promise((_, reject) => {
        setTimeout(function timerCallback() {
          reject(new Error('boom'))
        })
      })
    }

    // An anonymous function defined after `timerCallback`, with no callers once it resumes
    const error = await new Promise((resolve) => {
      ;(async () => {
        try {
          await rejectLater()
        } catch (e) {
          onCatch('src/async.ts;<anonymous>', e, undefined, {})
          throw e
        }
      })().catch(resolve)
    })

    expect(reportError(error)).toBeUndefined()
  })

  it('should not send snapshots for exceptions that are not reported', () => {
    catchError(() => callingFunction(1, 2))

    expect(mockBatchAdd).not.toHaveBeenCalled()
  })

  it('should only send snapshots once RUM collects the error event', () => {
    const error = catchError(() => callingFunction(1, 2))

    const attributes = collectExceptionReplay(error)!
    expect(mockBatchAdd).not.toHaveBeenCalled()

    sendExceptionReplay(error)
    expect(sentSnapshots().map(({ id }) => id)).toEqual(attributes.frames.map(({ snapshotId }) => snapshotId))
  })

  it('should not send snapshots for an error event that RUM drops', () => {
    const dropped = catchError(() => throwingFunction(1))
    expect(collectExceptionReplay(dropped)).toBeDefined()

    expect(mockBatchAdd).not.toHaveBeenCalled()
    // The fingerprint wasn't reported, so it isn't cooling down
    expect(reportError(catchError(() => throwingFunction(2)))).toBeDefined()
  })

  it('should send the snapshots of an error once RUM collects it, after dropping it once', () => {
    const error = catchError(() => throwingFunction(1))
    const attributes = collectExceptionReplay(error)!

    expect(reportError(error)).toBe(attributes)
    expect(sentSnapshots().map(({ id }) => id)).toEqual(attributes.frames.map(({ snapshotId }) => snapshotId))
  })

  it('should not send the snapshots of a dropped error once another error with its fingerprint is reported', () => {
    const dropped = catchError(() => throwingFunction(1))
    expect(collectExceptionReplay(dropped)).toBeDefined()
    expect(reportError(catchError(() => throwingFunction(2)))).toBeDefined()
    mockBatchAdd.mockClear()

    expect(reportError(dropped)).toBeUndefined()
    expect(mockBatchAdd).not.toHaveBeenCalled()
  })

  it('should not capture exceptions in sessions that RUM does not track', () => {
    resetExceptionReplay()
    registerExceptionReplayPlugin(() => false)

    expect(reportError(catchError(() => throwingFunction(1)))).toBeUndefined()
  })

  it('should stop capturing frames once RUM stops tracking the session', () => {
    let tracked = true
    resetExceptionReplay()
    registerExceptionReplayPlugin(() => tracked)

    function withdrawingFunction() {
      try {
        throwingFunction(1)
      } catch (e) {
        tracked = false
        onCatch('src/withdrawing.ts;withdrawingFunction', e, undefined, {})
        throw e
      }
    }

    const error = catchError(withdrawingFunction)
    tracked = true

    expect(reportError(error)!.frames.length).toBe(1)
  })

  it('should discard the snapshots of errors reported once RUM stops tracking the session', () => {
    let tracked = true
    resetExceptionReplay()
    registerExceptionReplayPlugin(() => tracked)
    const assembledError = catchError(() => throwingFunction(1))
    const reassembledError = catchError(() => throwingFunction(2))
    const capturedError = catchError(() => throwingFunction(3))
    expect(collectExceptionReplay(assembledError)).toBeDefined()
    expect(collectExceptionReplay(reassembledError)).toBeDefined()

    tracked = false
    expect(collectExceptionReplay(reassembledError)).toBeUndefined()
    expect(collectExceptionReplay(capturedError)).toBeUndefined()
    sendExceptionReplay(assembledError)

    tracked = true
    sendExceptionReplay(reassembledError)
    expect(reportError(assembledError)).toBeUndefined()
    expect(reportError(capturedError)).toBeUndefined()
    expect(mockBatchAdd).not.toHaveBeenCalled()
  })

  it('should not link a frame to another function called from the same call site', () => {
    let created: Error | undefined
    function createError() {
      created = new Error('boom')
    }
    function rethrowError() {
      try {
        throw created!
      } catch (e) {
        onCatch('src/rethrow.ts;rethrowError', e, undefined, {})
        throw e
      }
    }

    const error = catchError(() => {
      // Both functions have the same callers
      for (const fn of [createError, rethrowError]) {
        fn()
      }
    })

    expect(reportError(error)).toBeUndefined()
  })

  it('should reuse the same snapshots when an error is reported twice', () => {
    const error = catchError(() => callingFunction(1, 2))

    const attributes = reportError(error)
    const callCount = mockBatchAdd.mock.calls.length

    expect(reportError(error)).toBe(attributes)
    expect(mockBatchAdd.mock.calls.length).toBe(callCount)
  })

  it('should stop capturing frames once the exception is reported', () => {
    let error: unknown
    function reportingFunction() {
      try {
        throwingFunction(1)
      } catch (e) {
        error = e
        reportError(e)
        onCatch('src/reporting.ts;reportingFunction', e, undefined, {})
      }
    }

    reportingFunction()

    expect(reportError(error)!.frames.length).toBe(1)
    expect(mockBatchAdd).toHaveBeenCalledTimes(1)
  })

  it('should return undefined for errors without captured frames', () => {
    expect(reportError(new Error('not thrown through instrumented code'))).toBeUndefined()
    expect(reportError(undefined)).toBeUndefined()
  })

  it('should ignore exceptions thrown by instrumented code that runs while capturing a frame', () => {
    let nestedArgumentReads = 0
    function rethrowingFunction(error: unknown) {
      try {
        throw error
      } catch (e) {
        onCatch('src/rethrowing.ts;rethrowingFunction', e, undefined, {
          get value() {
            nestedArgumentReads++
            return 1
          },
        })
        throw e
      }
    }
    function throwingFunctionWithGetter() {
      const error = new Error('boom')
      try {
        throw error
      } catch (e) {
        // Capturing this argument runs instrumented code that throws the same error again
        onCatch('src/getter.ts;throwingFunctionWithGetter', e, undefined, {
          get value() {
            catchError(() => rethrowingFunction(error))
            return 1
          },
        })
        throw e
      }
    }

    const error = catchError(throwingFunctionWithGetter)

    expect(nestedArgumentReads).toBe(0)
    expect(reportError(error)!.frames.length).toBe(1)
  })

  it('should not capture thrown objects that are not errors', () => {
    // RUM doesn't report the stack of an object that isn't an `Error`, even if it has one
    const thrown = { message: 'boom', stack: new Error('boom').stack }

    onCatch(THROWING_FUNCTION_ID, thrown, undefined, {})

    expect(reportError(thrown)).toBeUndefined()
  })

  it('should ignore thrown values that are not objects', () => {
    expect(() => onCatch(THROWING_FUNCTION_ID, 'boom', undefined, {})).not.toThrow()

    expect(reportError('boom')).toBeUndefined()
  })

  it('should skip frames that are not in the error stack', () => {
    const preparedError = new Error('created before being thrown')
    function rethrowingFunction() {
      try {
        throw preparedError
      } catch (e) {
        onCatch('src/rethrowing.ts;rethrowingFunction', e, undefined, {})
        throw e
      }
    }

    const error = catchError(rethrowingFunction)

    expect(reportError(error)).toBeUndefined()
    expect(mockBatchAdd).not.toHaveBeenCalled()
  })

  it('should not report snapshots when the debugger transport is not initialized', () => {
    const error = catchError(() => throwingFunction(1))
    resetDebuggerTransport()

    expect(reportError(error)).toBeUndefined()
  })

  it('should neither use nor be limited by the snapshot budget of probes', () => {
    initTransport({ maxSnapshotsPerSecondGlobally: 1 })
    const error = catchError(() => callingFunction(1, 2))

    expect(reportError(error)!.frames.length).toBe(2)
    expect(checkGlobalSnapshotBudget(performance.now(), true)).toBe(true)
  })

  it('should not capture an exception with the same fingerprint for an hour after reporting it', () => {
    const clock = mockClock()

    reportError(catchError(() => throwingFunction(1)))
    expect(reportError(catchError(() => throwingFunction(2)))).toBeUndefined()

    clock.tick(60 * 60 * 1000 + 1)
    expect(reportError(catchError(() => throwingFunction(3)))).toBeDefined()
  })

  it('should only report one of the exceptions with the same fingerprint captured before either is reported', () => {
    const first = catchError(() => throwingFunction(1))
    const second = catchError(() => throwingFunction(2))

    expect(reportError(first)).toBeDefined()
    expect(reportError(second)).toBeUndefined()
    expect(mockBatchAdd).toHaveBeenCalledTimes(1)
  })

  it('should keep capturing an exception that was never reported', () => {
    catchError(() => throwingFunction(1))

    expect(reportError(catchError(() => throwingFunction(2)))).toBeDefined()
  })

  it('should limit the number of exceptions captured per second', () => {
    const clock = mockClock()
    function typeErrorFunction() {
      try {
        throw new TypeError('boom')
      } catch (e) {
        onCatch('src/type-error.ts;typeErrorFunction', e, undefined, {})
        throw e
      }
    }
    const errors = Array.from({ length: 11 }, (_, i) => catchError(() => throwingFunction(i)))

    expect(reportError(errors[10])).toBeUndefined()
    expect(reportError(errors[9])).toBeDefined()
    expect(reportError(catchError(typeErrorFunction))).toBeUndefined()

    clock.tick(1001)
    expect(reportError(catchError(typeErrorFunction))).toBeDefined()
  })

  it('should stop capturing the frames of an exception once the capture time budget is used up', () => {
    const clock = mockClock()
    function callingSlowFunction() {
      try {
        return slowFunction(clock, 30)
      } catch (e) {
        onCatch('src/calling-slow.ts;callingSlowFunction', e, undefined, {})
        throw e
      }
    }

    expect(reportError(catchError(callingSlowFunction))!.frames.length).toBe(1)
  })

  it('should charge the capture time budget when capturing throws', () => {
    const clock = mockClock()
    const args = new Proxy(
      {},
      {
        ownKeys() {
          clock.tick(75)
          throw new Error('ownKeys')
        },
      }
    )
    function throwingWhileCapturing() {
      try {
        throw new Error('boom')
      } catch (e) {
        onCatch('src/proxy.ts;throwingWhileCapturing', e, undefined, args)
        throw e
      }
    }

    catchError(throwingWhileCapturing)
    clock.tick(1500)

    expect(reportError(catchError(() => throwingFunction(1)))).toBeUndefined()
  })

  it('should pause capturing until the time spent beyond the capture time budget is made up', () => {
    const clock = mockClock()
    // 75 ms puts the 25 ms budget 50 ms in debt, which takes 2 s to make up
    expect(reportError(catchError(() => slowFunction(clock, 75)))).toBeDefined()

    clock.tick(1500)
    expect(reportError(catchError(() => throwingFunction(1)))).toBeUndefined()

    clock.tick(600)
    expect(reportError(catchError(() => throwingFunction(2)))).toBeDefined()
  })

  // Builds with Exception Replay call the catch hook instead of the throw hook
  describe('probes', () => {
    const PROBED_FUNCTION_ID = 'Zk2rN7cQe-1u'
    const GETTER_FUNCTION_ID = 'Hb8sW3yPq_2d'
    const thisArg = { name: 'receiver' }

    // Like the code that the build plugin generates with Exception Replay
    function probedFunction(value: number, thrown: unknown = new Error('boom')) {
      const probes = getProbes(PROBED_FUNCTION_ID)
      const handle: CallableInvocationHandle | undefined = probes ? onEntry(probes, { value }, thisArg) : undefined
      try {
        throw thrown
      } catch (e) {
        onCatch(PROBED_FUNCTION_ID, e, handle, { value }, thisArg)
        throw e
      }
    }

    interface ProbeSnapshot {
      captures: {
        entry: { arguments: Record<string, unknown> }
        return: { arguments: Record<string, unknown>; throwable: { message: string; stacktrace: unknown[] } }
      }
    }

    function probeSnapshot() {
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      return mockBatchAdd.mock.lastCall![0].debugger.snapshot as ProbeSnapshot
    }

    beforeEach(() => {
      addProbe(createProbe({ where: { functionId: PROBED_FUNCTION_ID } }))
    })

    it('should report the exception to the probes that captured the call', () => {
      const error = catchError(() => probedFunction(1))

      expect(probeSnapshot().captures.return).toEqual({
        arguments: {
          value: { type: 'number', value: '1' },
          this: { type: 'Object', fields: { name: { type: 'string', value: 'receiver' } } },
        },
        throwable: expect.objectContaining({ message: 'boom' }),
      })
      expect(reportError(error)!.frames.length).toBe(1)
    })

    it('should report the exception to the probes when Exception Replay is not enabled', () => {
      resetExceptionReplay()

      const error = catchError(() => probedFunction(1))

      expect(probeSnapshot().captures.return.throwable.message).toBe('boom')
      expect(reportError(error)).toBeUndefined()
    })

    it('should report the exception to the probes in sessions that RUM does not track', () => {
      resetExceptionReplay()
      registerExceptionReplayPlugin(() => false)

      catchError(() => probedFunction(1))

      expect(probeSnapshot().captures.return.throwable.message).toBe('boom')
    })

    it('should report a thrown value that is not an error to the probes', () => {
      catchError(() => probedFunction(1, 'not an error'))

      expect(probeSnapshot().captures.return.throwable).toEqual({ message: 'not an error', stacktrace: [] })
    })

    it('should report the exception to the probes of a call made while Exception Replay captures a frame', () => {
      let nestedError: unknown
      function throwingFunctionWithGetter() {
        try {
          throw new Error('outer')
        } catch (e) {
          onCatch(GETTER_FUNCTION_ID, e, undefined, {
            get value() {
              nestedError = catchError(() => probedFunction(1))
              return 1
            },
          })
          throw e
        }
      }

      const error = catchError(throwingFunctionWithGetter)

      expect(probeSnapshot().captures.return.throwable.message).toBe('boom')
      // Reporting to the probes leaves Exception Replay ignoring the exceptions its capture throws
      expect(reportError(nestedError)).toBeUndefined()
      expect(reportError(error)!.frames.length).toBe(1)
    })

    it('should capture the arguments and the receiver that the catch hook gets', () => {
      const handle = onEntry(getProbes(PROBED_FUNCTION_ID)!, { value: 1 }, undefined)

      onCatch(PROBED_FUNCTION_ID, new Error('boom'), handle, { value: 2 }, thisArg)

      const captures = probeSnapshot().captures
      expect(captures.entry.arguments.value).toEqual({ type: 'number', value: '1' })
      expect(captures.return.arguments).toEqual({
        value: { type: 'number', value: '2' },
        this: { type: 'Object', fields: { name: { type: 'string', value: 'receiver' } } },
      })
    })

    it('should not capture the exceptions thrown while capturing for the probes', () => {
      const nestedErrors: unknown[] = []
      function probedFunctionWithGetter() {
        const probes = getProbes(PROBED_FUNCTION_ID)
        const handle: CallableInvocationHandle | undefined = probes ? onEntry(probes, 0, thisArg) : undefined
        try {
          throw new Error('boom')
        } catch (e) {
          onCatch(
            PROBED_FUNCTION_ID,
            e,
            handle,
            {
              get value() {
                // Capturing this argument runs instrumented code that throws
                nestedErrors.push(catchError(() => throwingFunction(1)))
                return 1
              },
            },
            thisArg
          )
          throw e
        }
      }

      const error = catchError(probedFunctionWithGetter)

      expect(nestedErrors.length).toBeGreaterThan(0)
      expect(nestedErrors.map(reportError)).toEqual(nestedErrors.map(() => undefined))
      expect(reportError(error)!.frames.length).toBe(1)
    })

    it('should still capture the frame for Exception Replay when reporting to the probes fails', () => {
      mockBatchAdd.mockImplementation(() => {
        throw new Error('batch')
      })

      const error = catchError(() => probedFunction(1))

      expect((error as Error).message).toBe('boom')
      expect(collectExceptionReplay(error)!.frames.length).toBe(1)
    })

    it('should report a call once when the return hook already reported it', () => {
      const handle = onEntry(getProbes(PROBED_FUNCTION_ID)!, { value: 1 }, thisArg)!
      handle('result')
      mockBatchAdd.mockClear()

      onCatch(PROBED_FUNCTION_ID, new Error('boom'), handle, { value: 1 }, thisArg)

      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    it('should not report to probes when no probe captured the call', () => {
      onCatch(PROBED_FUNCTION_ID, new Error('boom'), undefined, { value: 1 }, thisArg)

      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    it('should capture frames and forward probes via the $dc1 catch proxy with the right stack offset', () => {
      const catchProxy = createCatchProxy()
      function proxyProbedThrowing(value: number) {
        const probes = getProbes(PROBED_FUNCTION_ID)
        const handle = probes ? onEntry(probes, { value }, thisArg) : undefined
        try {
          throw new Error(`proxy boom ${value}`)
        } catch (e) {
          catchProxy[PROBED_FUNCTION_ID](e, handle, { value }, thisArg)
          throw e
        }
      }

      const error = catchError(() => proxyProbedThrowing(7))

      expect(probeSnapshot().captures.return.throwable.message).toBe('proxy boom 7')
      const attrs = reportError(error)
      expect(attrs).toBeDefined()
      expect(attrs!.frames).toHaveLength(1)
      expect(attrs!.frames[0].index).toBe(stackIndexOf(error, 'proxyProbedThrowing'))
      const erSnapshot = sentSnapshots()[1]
      expect(erSnapshot.probe.location.functionId).toBe(PROBED_FUNCTION_ID)
      expect(erSnapshot.captures.return.arguments.value).toEqual({ type: 'number', value: '7' })
    })

    it('should return undefined from the $dc1 proxy for symbols, Object.prototype keys, then, and toJSON', () => {
      const catchProxy = createCatchProxy()

      expect(Reflect.get(catchProxy, Symbol.toStringTag)).toBeUndefined()
      expect(Reflect.get(catchProxy, 'then')).toBeUndefined()
      expect(Reflect.get(catchProxy, 'toJSON')).toBeUndefined()
      expect(Reflect.get(catchProxy, 'valueOf')).toBeUndefined()
      expect(Reflect.get(catchProxy, 'toString')).toBeUndefined()
      expect(Reflect.get(catchProxy, 'constructor')).toBeUndefined()
    })

    it('should accept 0 as an omitted arguments placeholder via the $dc1 proxy', () => {
      const catchProxy = createCatchProxy()
      function noParamThrowing() {
        try {
          throw new Error('no-param-boom')
        } catch (e) {
          catchProxy[PROBED_FUNCTION_ID](e, undefined, 0, thisArg)
          throw e
        }
      }

      const error = catchError(() => noParamThrowing())
      const attrs = reportError(error)

      expect(attrs).toBeDefined()
      expect(attrs!.frames).toHaveLength(1)
      expect(sentSnapshots()[0].captures.return.arguments).toEqual({
        this: { type: 'Object', fields: { name: { type: 'string', value: 'receiver' } } },
      })
    })

    it('should preserve the throwing frame through $dc1 when Error.stackTraceLimit is 3', () => {
      const errorCtor = Error as ErrorConstructor & { stackTraceLimit?: number }
      const originalLimit = errorCtor.stackTraceLimit
      let error: unknown
      if (typeof originalLimit === 'number') {
        errorCtor.stackTraceLimit = 3
      }
      try {
        const catchProxy = createCatchProxy()
        function shortStackThrowing(value: number) {
          try {
            throw new Error('short-stack-boom')
          } catch (e) {
            catchProxy[PROBED_FUNCTION_ID](e, undefined, { value }, thisArg)
            throw e
          }
        }
        function shortStackCaller() {
          shortStackThrowing(99)
        }

        error = catchError(() => {
          shortStackCaller()
        })
      } finally {
        if (typeof originalLimit === 'number') {
          errorCtor.stackTraceLimit = originalLimit
        }
      }

      const attrs = reportError(error)

      expect(attrs).toBeDefined()
      expect(attrs!.frames).toHaveLength(1)
      expect(attrs!.frames[0].index).toBe(stackIndexOf(error, 'shortStackThrowing'))
      expect(sentSnapshots()[0].captures.return.arguments.value).toEqual({ type: 'number', value: '99' })
    })

    it('should preserve the last frame of a two-frame stack through $dc1 when an uninstrumented callee throws', () => {
      const errorCtor = Error as ErrorConstructor & { stackTraceLimit?: number }
      const originalLimit = errorCtor.stackTraceLimit
      let error: unknown
      if (typeof originalLimit === 'number') {
        errorCtor.stackTraceLimit = 2
      }
      try {
        const catchProxy = createCatchProxy()
        function uninstrumentedThrower() {
          throw new Error('two-frame-boom')
        }
        function instrumentedCaller(value: number) {
          try {
            uninstrumentedThrower()
          } catch (e) {
            catchProxy[PROBED_FUNCTION_ID](e, undefined, { value }, thisArg)
            throw e
          }
        }
        function outerWrapper() {
          instrumentedCaller(77)
        }

        error = catchError(() => {
          outerWrapper()
        })
      } finally {
        if (typeof originalLimit === 'number') {
          errorCtor.stackTraceLimit = originalLimit
        }
      }

      const attrs = reportError(error)

      expect(attrs).toBeDefined()
      expect(attrs!.frames).toHaveLength(1)
      expect(attrs!.frames[0].index).toBe(stackIndexOf(error, 'instrumentedCaller'))
      expect(sentSnapshots()[0].captures.return.arguments.value).toEqual({ type: 'number', value: '77' })
    })

    it('should preserve short stacks through $dc1 when Error.stackTraceLimit exists without Error.captureStackTrace', () => {
      const errorCtor = Error as ErrorConstructor & {
        captureStackTrace?: (target: object, constructorOpt?: (...args: any[]) => unknown) => void
        stackTraceLimit?: number
      }
      const originalLimit = errorCtor.stackTraceLimit
      const originalCaptureStackTrace = errorCtor.captureStackTrace
      const hasCaptureStackTrace = originalCaptureStackTrace !== undefined
      let error: unknown
      let limitAfterCatch: number | undefined
      if (typeof originalLimit === 'number') {
        errorCtor.stackTraceLimit = 2
      }
      if (hasCaptureStackTrace) {
        errorCtor.captureStackTrace = undefined
      }
      try {
        const catchProxy = createCatchProxy()
        function uninstrumentedThrower() {
          throw new Error('fallback-two-frame-boom')
        }
        function instrumentedCaller(value: number) {
          try {
            uninstrumentedThrower()
          } catch (e) {
            catchProxy[PROBED_FUNCTION_ID](e, undefined, { value }, thisArg)
            throw e
          }
        }
        function outerWrapper() {
          instrumentedCaller(55)
        }

        error = catchError(() => {
          outerWrapper()
        })
        limitAfterCatch = errorCtor.stackTraceLimit
      } finally {
        if (hasCaptureStackTrace) {
          errorCtor.captureStackTrace = originalCaptureStackTrace
        }
        if (typeof originalLimit === 'number') {
          errorCtor.stackTraceLimit = originalLimit
        }
      }

      if (typeof originalLimit === 'number') {
        expect(limitAfterCatch).toBe(2)
      }
      const attrs = reportError(error)

      expect(attrs).toBeDefined()
      expect(attrs!.frames).toHaveLength(1)
      expect(attrs!.frames[0].index).toBe(stackIndexOf(error, 'instrumentedCaller'))
      expect(sentSnapshots()[0].captures.return.arguments.value).toEqual({ type: 'number', value: '55' })
    })

    it('should combine positional entry arrays with named $dc1 catch objects for active probes and ER', () => {
      clearProbes()
      addProbe(
        createProbe({
          where: {
            functionId: PROBED_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'mixedThrowing',
            paramNames: ['count', 'payload'],
          },
        })
      )
      const catchProxy = createCatchProxy()
      function mixedThrowing(count: number, payload: { id: number; secret: string }) {
        const probes = getProbes(PROBED_FUNCTION_ID)
        const handle = probes ? onEntry(probes, [count, payload], thisArg) : undefined
        try {
          count += 1
          throw new Error(`mixed boom ${count}`)
        } catch (e) {
          catchProxy[PROBED_FUNCTION_ID](e, handle, { count, payload }, thisArg)
          throw e
        }
      }

      const error = catchError(() => mixedThrowing(4, { id: 1, secret: 'super-secret' }))

      const probeSnap = probeSnapshot()
      expect(probeSnap.captures.entry.arguments.count).toEqual({ type: 'number', value: '4' })
      expect(probeSnap.captures.return.arguments.count).toEqual({ type: 'number', value: '5' })
      expect(probeSnap.captures.return.arguments.payload).toEqual({
        type: 'Object',
        fields: {
          id: { type: 'number', value: '1' },
          secret: { type: 'string', value: 'super-secret' },
        },
      })

      reportError(error)
      const erSnap = sentSnapshots()[1]
      expect(erSnap.captures.return.arguments.count).toEqual({ type: 'number', value: '5' })
      expect(erSnap.captures.return.arguments.payload).toEqual({
        type: 'Object',
        fields: {
          id: { type: 'number', value: '1' },
          secret: { type: 'string', notCapturedReason: 'redactedIdent' },
        },
      })
    })

    it('should fail closed (no numeric keys) if $dc1 receives a positional array without names', () => {
      const catchProxy = createCatchProxy()
      function unexpectedArrayCatch(password: string) {
        try {
          throw new Error('auth failed')
        } catch (e) {
          catchProxy[THROWING_FUNCTION_ID](e, undefined, [password], thisArg)
          throw e
        }
      }

      const error = catchError(() => unexpectedArrayCatch('hunter2'))
      reportError(error)

      const erSnap = sentSnapshots()[0]
      expect(erSnap.captures.return.arguments).toEqual({
        this: { type: 'Object', fields: { name: { type: 'string', value: 'receiver' } } },
      })
    })

    it('should redact sensitive parameter names when $dc1 receives a named object', () => {
      const catchProxy = createCatchProxy()
      function loginThrowing(username: string, password: string) {
        try {
          throw new Error('auth failed')
        } catch (e) {
          catchProxy[THROWING_FUNCTION_ID](e, undefined, { username, password }, thisArg)
          throw e
        }
      }

      const error = catchError(() => loginThrowing('alice', 'hunter2'))
      reportError(error)

      const erSnap = sentSnapshots()[0]
      expect(erSnap.captures.return.arguments.username).toEqual({ type: 'string', value: 'alice' })
      expect(erSnap.captures.return.arguments.password).toEqual({
        type: 'string',
        notCapturedReason: 'redactedIdent',
      })
    })
  })
})
