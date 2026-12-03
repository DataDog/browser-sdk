import { globalObject } from '@datadog/js-core/util'
import { mockClock, mockSourceCodeContext, registerCleanupTask } from '@datadog/browser-core/test'
import { onEntry, onReturn, onThrow, initDebuggerTransport, resetDebuggerTransport } from './api'
import { display } from './display'
import type { InvocationHandle } from './invocation'
import { addProbe, removeProbe, getProbes, clearProbes } from './probes'
import type { Probe } from './probes'
import { createProbe } from './probe.specHelper'
import { captureStackTrace } from './stacktrace'

const DEFAULT_PROBE_FUNCTION_ID = 'test.js;testMethod'
const thisArg = {}

describe('api', () => {
  let mockBatchAdd: jasmine.Spy
  let warnSpy: jasmine.Spy

  function initTransport(overrides: Record<string, unknown> = {}) {
    resetDebuggerTransport()
    initDebuggerTransport(
      { service: 'test-service', env: 'test-env', ...overrides } as any,
      {
        add: mockBatchAdd,
      } as any
    )
  }

  beforeEach(() => {
    clearProbes()

    warnSpy = spyOn(display, 'warn')
    mockBatchAdd = jasmine.createSpy('batchAdd')
    initTransport()
    ;(window as any).DD_DEBUGGER = {
      version: '0.0.1',
    }

    registerCleanupTask(() => {
      delete (window as any).DD_DEBUGGER
      resetDebuggerTransport()
      clearProbes()
    })
  })

  describe('onEntry and onReturn', () => {
    it('should capture this inside arguments.fields', () => {
      addProbe(createProbe())

      const self = { name: 'testObj' }
      const args = { a: 1, b: 2 }
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, self, args)!
      onReturn(invocation, 'result')

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot

      // Verify entry.arguments structure - now flat
      expect(snapshot.captures.entry.arguments).toEqual({
        a: { type: 'number', value: '1' },
        b: { type: 'number', value: '2' },
        this: {
          type: 'Object',
          fields: {
            name: { type: 'string', value: 'testObj' },
          },
        },
      })

      // Verify return.arguments structure - now flat
      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '1' },
        b: { type: 'number', value: '2' },
        this: {
          type: 'Object',
          fields: {
            name: { type: 'string', value: 'testObj' },
          },
        },
      })

      // Verify return.locals structure - also flat
      expect(snapshot.captures.return.locals['@return']).toEqual({
        type: 'string',
        value: 'result',
      })
    })

    it('should not capture this when it is the global object', () => {
      addProbe(createProbe())

      const args = { a: 1 }
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, globalObject, args)!
      onReturn(invocation, 'result')

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot

      expect(snapshot.captures.entry.arguments).toEqual({
        a: { type: 'number', value: '1' },
      })
      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '1' },
      })
    })

    it('should capture entry and return for simple probe', () => {
      addProbe(createProbe())

      const self = { name: 'test' }
      const args = { arg1: 'value1', arg2: 42 }

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, self, args)!
      const result = onReturn(invocation, 'returnValue')

      expect(result).toBe('returnValue')
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      expect(payload.message).toBe('Test message')
      expect(payload.debugger.snapshot).toEqual(
        jasmine.objectContaining({ id: jasmine.any(String), captures: jasmine.any(Object) })
      )
    })

    it('should report the probe location in the method-probe format', () => {
      addProbe(
        createProbe({
          where: { functionId: 'src/utils.js;add', typeName: 'packages/app/src/utils.js', methodName: 'add' },
        })
      )

      const probes = getProbes('src/utils.js;add')!
      onReturn(onEntry(probes, thisArg)!, null)

      expect(mockBatchAdd.calls.mostRecent().args[0].debugger.snapshot.probe.location).toEqual({
        method: 'add',
        type: 'packages/app/src/utils.js',
      })
    })

    it('should capture a snapshot for a probe on an anonymous function', () => {
      addProbe(createProbe({ where: { functionId: 'src/utils.js;<anonymous>@1:11:0', typeName: 'src/utils.js' } }))

      const probes = getProbes('src/utils.js;<anonymous>@1:11:0')!
      onReturn(onEntry(probes, thisArg)!, null)

      expect(mockBatchAdd).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          debugger: jasmine.objectContaining({
            snapshot: jasmine.objectContaining({ probe: jasmine.objectContaining({ id: 'test-probe' }) }),
          }),
        })
      )
    })

    it('should skip probe if sampling budget exceeded', () => {
      // Use a very low sampling rate to ensure budget is exceeded
      addProbe(
        createProbe({
          sampling: { snapshotsPerSecond: 0.5 }, // 0.5 per second = 2000ms between samples
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // First call should work
      onReturn(onEntry(probes, thisArg)!, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      // Second immediate call should be skipped (less than 2000ms passed)
      expect(onEntry(probes, thisArg)).toBeUndefined()

      // Still only one call because sampling budget not refreshed
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should not evaluate ENTRY condition when sampling budget is exceeded', () => {
      addProbe(
        createProbe({
          when: {
            dsl: 'missing.value',
            json: { getmember: [{ ref: 'missing' }, 'value'] },
          },
          sampling: { snapshotsPerSecond: 0.5 },
          evaluateAt: 'ENTRY',
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onReturn(onEntry(probes, thisArg, { missing: { value: true } })!, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      expect(onEntry(probes, thisArg)).toBeUndefined()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should not evaluate EXIT condition when sampling budget is exceeded', () => {
      addProbe(
        createProbe({
          when: {
            dsl: 'missing.value',
            json: { getmember: [{ ref: 'missing' }, 'value'] },
          },
          sampling: { snapshotsPerSecond: 0.5 },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onReturn(onEntry(probes, thisArg, { missing: { value: true } })!, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      expect(onEntry(probes, thisArg)).toBeUndefined()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should evaluate condition at ENTRY', () => {
      const probe = createProbe({
        when: {
          dsl: 'x > 5',
          json: { gt: [{ ref: 'x' }, 5] },
        },
        evaluateAt: 'ENTRY',
      })
      addProbe(probe)

      let probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // Should fire when condition passes
      onReturn(onEntry(probes, thisArg, { x: 10 })!, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      clearProbes()
      addProbe(probe)
      mockBatchAdd.calls.reset()

      probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // Should not fire when condition fails
      expect(onEntry(probes, thisArg, { x: 3 })).toBeUndefined()
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    it('should evaluate condition at EXIT with @return', () => {
      const probe = createProbe({
        when: {
          dsl: '@return > 10',
          json: { gt: [{ ref: '@return' }, 10] },
        },
      })
      addProbe(probe)

      let probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // Should fire when return value > 10
      onReturn(onEntry(probes, thisArg)!, 15)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      clearProbes()
      addProbe(probe)
      mockBatchAdd.calls.reset()

      probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // Should not fire when return value <= 10
      onReturn(onEntry(probes, thisArg)!, 5)
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    it('should capture expressions at ENTRY', () => {
      addProbe(
        createProbe({
          captureSnapshot: false,
          captureExpressions: [
            { name: 'argValue', expr: { dsl: 'arg.value', json: { getmember: [{ ref: 'arg' }, 'value'] } } },
            { name: 'limited', expr: { dsl: 'longString', json: { ref: 'longString' } }, capture: { maxLength: 3 } },
          ],
          sampling: { snapshotsPerSecond: Infinity },
          evaluateAt: 'ENTRY',
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg, { arg: { value: 42 }, longString: 'abcdef' })!
      onReturn(invocation, null)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures).toEqual({
        entry: {
          captureExpressions: {
            argValue: { type: 'number', value: '42' },
            limited: { type: 'string', value: 'abc', truncated: true, size: 6 },
          },
        },
        return: undefined,
      })
    })

    it('should capture expressions at EXIT with @return and locals', () => {
      addProbe(
        createProbe({
          captureSnapshot: false,
          captureExpressions: [
            { name: 'returnValue', expr: { dsl: '@return', json: { ref: '@return' } } },
            { name: 'localValue', expr: { dsl: 'local.value', json: { getmember: [{ ref: 'local' }, 'value'] } } },
          ],
          sampling: { snapshotsPerSecond: Infinity },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, { nested: 'return' }, { local: { value: 'data' } })

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures).toEqual({
        entry: undefined,
        return: {
          captureExpressions: {
            returnValue: { type: 'Object', fields: { nested: { type: 'string', value: 'return' } } },
            localValue: { type: 'string', value: 'data' },
          },
        },
      })
    })

    it('should report capture expression evaluation errors without dropping successful expressions', () => {
      addProbe(
        createProbe({
          captureSnapshot: false,
          captureExpressions: [
            { name: 'existing', expr: { dsl: 'existing', json: { ref: 'existing' } } },
            {
              name: 'missing.value',
              expr: { dsl: 'missing.value', json: { getmember: [{ ref: 'missing' }, 'value'] } },
            },
          ],
          sampling: { snapshotsPerSecond: Infinity },
          evaluateAt: 'ENTRY',
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg, { existing: 'value' })!
      onReturn(invocation, null)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.entry.captureExpressions).toEqual({
        existing: { type: 'string', value: 'value' },
      })
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'missing.value',
          message: jasmine.stringMatching(/^ReferenceError: /),
        },
      ])
    })

    it('should capture both entry and return snapshots for ENTRY evaluation', () => {
      addProbe(createProbe({ evaluateAt: 'ENTRY' }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, { name: 'obj' }, { arg: 'value' })!
      onReturn(invocation, 'result', { local: 'data' })

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures).toEqual({
        entry: {
          arguments: {
            arg: { type: 'string', value: 'value' },
            this: { type: 'Object', fields: { name: { type: 'string', value: 'obj' } } },
          },
        },
        return: {
          arguments: {
            arg: { type: 'string', value: 'value' },
            this: { type: 'Object', fields: { name: { type: 'string', value: 'obj' } } },
          },
          locals: {
            local: { type: 'string', value: 'data' },
            '@return': { type: 'string', value: 'result' },
          },
        },
      })
    })

    it('should capture both entry and return snapshots for EXIT evaluation with no condition', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, { name: 'obj' }, { arg: 'value' })!
      onReturn(invocation, 'result', { local: 'data' })

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures).toEqual({
        entry: {
          arguments: {
            arg: { type: 'string', value: 'value' },
            this: { type: 'Object', fields: { name: { type: 'string', value: 'obj' } } },
          },
        },
        return: {
          arguments: {
            arg: { type: 'string', value: 'value' },
            this: { type: 'Object', fields: { name: { type: 'string', value: 'obj' } } },
          },
          locals: {
            local: { type: 'string', value: 'data' },
            '@return': { type: 'string', value: 'result' },
          },
        },
      })
    })

    it('should only capture return snapshot for EXIT evaluation with condition', () => {
      addProbe(
        createProbe({
          when: {
            dsl: '@return === true',
            json: { eq: [{ ref: '@return' }, true] },
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg, { arg: 'value' })!
      onReturn(invocation, true)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.entry).toBeUndefined()
      expect(snapshot.captures.return).toBeDefined()
    })

    it('should include duration in snapshot', () => {
      const clock = mockClock()

      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!

      clock.tick(10)

      onReturn(invocation, null)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.duration).toBe(10_000_000) // Should be in nanoseconds (10ms)
    })

    it('should report ENTRY condition evaluation errors without capturing a snapshot', () => {
      addProbe(
        createProbe({
          when: {
            dsl: 'missing.value',
            json: { getmember: [{ ref: 'missing' }, 'value'] },
          },
          sampling: { snapshotsPerSecond: Infinity },
          evaluateAt: 'ENTRY',
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      expect(onEntry(probes, thisArg)).toBeUndefined()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(payload.message).toBeUndefined()
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'missing.value',
          message: jasmine.stringMatching(/^ReferenceError: /),
        },
      ])
      expect(snapshot.duration).toBeUndefined()
      expect(snapshot.captures).toBeUndefined()
      expect(snapshot.stack).toBeUndefined()
    })

    it('should report EXIT condition evaluation errors without capturing a return snapshot', () => {
      addProbe(
        createProbe({
          when: {
            dsl: 'missing.value',
            json: { getmember: [{ ref: 'missing' }, 'value'] },
          },
          sampling: { snapshotsPerSecond: Infinity },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, null)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(payload.message).toBeUndefined()
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'missing.value',
          message: jasmine.stringMatching(/^ReferenceError: /),
        },
      ])
      expect(snapshot.captures).toBeUndefined()
      expect(snapshot.stack).toBeUndefined()
    })

    it('should rate limit repeated condition evaluation errors', () => {
      const clock = mockClock()
      addProbe(
        createProbe({
          when: {
            dsl: 'missing.value',
            json: { getmember: [{ ref: 'missing' }, 'value'] },
          },
          sampling: { snapshotsPerSecond: Infinity },
          evaluateAt: 'ENTRY',
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onEntry(probes, thisArg)
      onEntry(probes, thisArg)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      clock.tick(5 * 60 * 1000)

      onEntry(probes, thisArg)
      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
    })
  })

  describe('debug IDs', () => {
    function makeStack(topFrameUrl: string) {
      return `Error: context
    at init (${topFrameUrl}:41:27)
    at HTMLButtonElement.onclick (http://source-code-context-spec.example.com/runtime.js:107:146)`
    }

    it('should attach atomic URL and debug ID pairs at the top level', () => {
      const entryUrl = captureStackTrace()[0].fileName
      mockSourceCodeContext({
        [makeStack(entryUrl)]: { service: 'entry-service', version: '1.2.3', ddDebugId: 'entry-id' },
      })

      addProbe(createProbe())
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, null)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      expect(payload._dd).toEqual({ debug_ids: [{ url: entryUrl, id: 'entry-id' }] })
    })

    it('should attach debug IDs from throwable and entry frame URLs', () => {
      const entryUrl = captureStackTrace()[0].fileName
      const throwableUrl = 'http://throwable.example.com/bundle.js?cache=1'
      mockSourceCodeContext({
        [makeStack(entryUrl)]: { ddDebugId: 'entry-id' },
        [makeStack(throwableUrl)]: { ddDebugId: 'throwable-id' },
      })

      const error = new Error('boom')
      error.stack = `Error: boom
    at throwFn (${throwableUrl}:10:2)`

      addProbe(createProbe())
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onThrow(invocation, error)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      expect(payload._dd.debug_ids).toEqual(
        jasmine.arrayWithExactContents([
          { url: throwableUrl, id: 'throwable-id' },
          { url: entryUrl, id: 'entry-id' },
        ])
      )
    })

    it('should omit _dd when no source code context matches', () => {
      mockSourceCodeContext({
        [makeStack('http://unrelated.example.com/bundle.js')]: { ddDebugId: 'unrelated-id' },
      })

      addProbe(createProbe())
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, null)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      expect(payload._dd).toBeUndefined()
    })
  })

  describe('onThrow', () => {
    it('should capture this inside arguments.fields for exceptions', () => {
      addProbe(createProbe())

      const self = { name: 'testObj' }
      const args = { a: 1, b: 2 }
      const error = new Error('Test error')
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, self, args)!
      onThrow(invocation, error)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot

      // Verify return.arguments structure - now flat
      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '1' },
        b: { type: 'number', value: '2' },
        this: {
          type: 'Object',
          fields: {
            name: { type: 'string', value: 'testObj' },
          },
        },
      })

      // Verify throwable is still present
      expect(snapshot.captures.return.throwable).toEqual({
        message: 'Test error',
        stacktrace: jasmine.any(Array),
      })
      for (const frame of snapshot.captures.return.throwable.stacktrace) {
        expect(frame).toEqual(
          jasmine.objectContaining({
            fileName: jasmine.any(String),
            function: jasmine.any(String),
            lineNumber: jasmine.any(Number),
            columnNumber: jasmine.any(Number),
          })
        )
      }
    })

    it('should not capture this for exceptions when it is the global object', () => {
      addProbe(createProbe())

      const args = { a: 1 }
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, globalObject, args)!
      onThrow(invocation, new Error('Test error'))

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot

      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '1' },
      })
      expect(snapshot.captures.return.throwable).toEqual({
        message: 'Test error',
        stacktrace: jasmine.any(Array),
      })
    })

    it('should capture exception details', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const error = new Error('Test error')
      const invocation = onEntry(probes, thisArg, { arg: 'value' })!
      onThrow(invocation, error)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.return.throwable).toEqual({
        message: 'Test error',
        stacktrace: jasmine.any(Array),
      })
      for (const frame of snapshot.captures.return.throwable.stacktrace) {
        expect(frame).toEqual(
          jasmine.objectContaining({
            fileName: jasmine.any(String),
            function: jasmine.any(String),
            lineNumber: jasmine.any(Number),
            columnNumber: jasmine.any(Number),
          })
        )
      }
    })

    it('should capture non-Error thrown values', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onThrow(invocation, 'Test error')

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.return.throwable).toEqual({
        message: 'Test error',
        stacktrace: [],
      })
    })

    it('should capture cross-realm Error thrown values', () => {
      addProbe(createProbe())

      const iframe = document.createElement('iframe')
      document.body.appendChild(iframe)
      registerCleanupTask(() => iframe.remove())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const iframeWindow = iframe.contentWindow as Window & { Error: ErrorConstructor }
      const error = new iframeWindow.Error('Iframe error')
      const invocation = onEntry(probes, thisArg)!
      onThrow(invocation, error)

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.return.throwable).toEqual({
        message: 'Iframe error',
        stacktrace: jasmine.any(Array),
      })
    })

    it('should capture thrown values that cannot be coerced to strings', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      expect(() => onThrow(invocation, Object.create(null))).not.toThrow()

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.return.throwable).toEqual({
        message: '{}',
        stacktrace: [],
      })
    })

    it('should capture thrown values that cannot be coerced or sanitized', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const error = {
        toString() {
          throw new Error('Cannot coerce')
        },
        get x() {
          throw new Error('Cannot sanitize')
        },
      }
      const invocation = onEntry(probes, {}, {})!
      expect(() => onThrow(invocation, error)).not.toThrow()

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.return.throwable).toEqual({
        message: '<error: unable to stringify thrown value>',
        stacktrace: [],
      })
    })

    it('should capture Error-like thrown values with hostile message getters', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const error = {
        [Symbol.toStringTag]: 'Error',
        get message() {
          throw new Error('Cannot read message')
        },
      }
      const invocation = onEntry(probes, {}, {})!
      expect(() => onThrow(invocation, error)).not.toThrow()

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.return.throwable).toEqual({
        message: '[object Error]',
        stacktrace: [],
      })
    })

    it('should evaluate EXIT condition with @exception', () => {
      addProbe(
        createProbe({
          when: {
            dsl: '@exception.message',
            json: { getmember: [{ ref: '@exception' }, 'message'] },
          },
          template: 'Exception captured',
          captureSnapshot: false,
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const error = new Error('Test error')
      const invocation = onEntry(probes, thisArg)!
      onThrow(invocation, error)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should capture expressions at EXIT with @exception', () => {
      addProbe(
        createProbe({
          captureSnapshot: false,
          captureExpressions: [
            {
              name: 'exceptionMessage',
              expr: { dsl: '@exception.message', json: { getmember: [{ ref: '@exception' }, 'message'] } },
            },
          ],
          sampling: { snapshotsPerSecond: Infinity },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onThrow(invocation, new Error('Test error'))

      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures).toEqual({
        entry: undefined,
        return: {
          captureExpressions: {
            exceptionMessage: { type: 'string', value: 'Test error' },
          },
          throwable: {
            message: 'Test error',
            stacktrace: jasmine.any(Array),
          },
        },
      })
    })

    it('should report EXIT condition evaluation errors on throw without capturing a snapshot', () => {
      addProbe(
        createProbe({
          when: {
            dsl: 'missing.value',
            json: { getmember: [{ ref: 'missing' }, 'value'] },
          },
          sampling: { snapshotsPerSecond: Infinity },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onThrow(invocation, new Error('Test error'))

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(payload.message).toBeUndefined()
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'missing.value',
          message: jasmine.stringMatching(/^ReferenceError: /),
        },
      ])
      expect(snapshot.captures).toBeUndefined()
      expect(snapshot.stack).toBeUndefined()
    })
  })

  describe('global snapshot budget', () => {
    it('should respect global snapshot rate limit', () => {
      const probes: Probe[] = []
      for (let i = 0; i < 30; i++) {
        const probe = createProbe({
          id: `probe-${i}`,
          where: { functionId: `test.js;method${i}` },
          sampling: { snapshotsPerSecond: 5000 },
        })
        addProbe(probe)
        probes.push(probe)
      }

      // Try to fire 30 probes rapidly
      for (let i = 0; i < 30; i++) {
        const probes = getProbes(`test.js;method${i}`)!
        const invocation = onEntry(probes, thisArg)
        if (invocation) {
          onReturn(invocation, null)
        }
      }

      // Should only get 25 calls (global limit)
      expect(mockBatchAdd).toHaveBeenCalledTimes(25)
    })

    it('should respect configured global snapshot rate limit', () => {
      initTransport({ maxSnapshotsPerSecondGlobally: 2 })

      for (let i = 0; i < 3; i++) {
        const probe = createProbe({
          id: `configured-global-probe-${i}`,
          where: { functionId: `test.js;configuredGlobal${i}` },
          sampling: { snapshotsPerSecond: 5000 },
        })
        addProbe(probe)
      }

      for (let i = 0; i < 3; i++) {
        const probes = getProbes(`test.js;configuredGlobal${i}`)!
        const invocation = onEntry(probes, thisArg)
        if (invocation) {
          onReturn(invocation, null)
        }
      }

      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
    })

    it('should apply the global snapshot rate limit to capture-expression probes', () => {
      for (let i = 0; i < 30; i++) {
        addProbe(
          createProbe({
            where: { functionId: `test.js;captureExpressionGlobal${i}` },
            captureSnapshot: false,
            captureExpressions: [{ name: 'x', expr: { dsl: 'x', json: { ref: 'x' } } }],
            sampling: { snapshotsPerSecond: 5000 },
          })
        )
      }

      for (let i = 0; i < 30; i++) {
        const probes = getProbes(`test.js;captureExpressionGlobal${i}`)!
        const invocation = onEntry(probes, thisArg, { x: i })
        if (invocation) {
          onReturn(invocation, null)
        }
      }

      expect(mockBatchAdd).toHaveBeenCalledTimes(25)
    })
  })

  describe('configured per-second budgets', () => {
    it('should respect configured default snapshot per-probe rate limit', () => {
      initTransport({ maxSnapshotsPerSecondPerProbe: 0.5 })

      addProbe(createProbe({ sampling: undefined }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onReturn(onEntry(probes, thisArg)!, null)
      expect(onEntry(probes, thisArg)).toBeUndefined()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should respect configured default non-snapshot per-probe rate limit', () => {
      initTransport({ maxNonSnapshotsPerSecondPerProbe: 1 })

      addProbe(
        createProbe({
          captureSnapshot: false,
          sampling: undefined,
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onReturn(onEntry(probes, thisArg)!, null)
      expect(onEntry(probes, thisArg)).toBeUndefined()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should use the configured default snapshot per-probe rate limit for capture-expression probes', () => {
      initTransport({ maxSnapshotsPerSecondPerProbe: 0.5 })

      addProbe(
        createProbe({
          captureSnapshot: false,
          captureExpressions: [{ name: 'x', expr: { dsl: 'x', json: { ref: 'x' } } }],
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onReturn(onEntry(probes, thisArg, { x: 1 })!, null)
      expect(onEntry(probes, thisArg, { x: 2 })).toBeUndefined()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })
  })

  describe('probe lifetime budgets', () => {
    it('should stop sending snapshot events after maxSnapshotsPerProbeLifetime', () => {
      initTransport({ maxSnapshotsPerProbeLifetime: 1 })

      const probe = createProbe({
        // Disable per-probe rate limiting so the second invocation exercises the
        // lifetime cap rather than the per-second cap.
        sampling: { snapshotsPerSecond: Infinity },
      })
      addProbe(probe)

      // First invocation: probe sends its single allowed event.
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      // Second invocation: the lifetime budget is now exhausted. Nothing is captured, so no new
      // event is queued, and the probe is auto-unregistered.
      expect(onEntry(probes, thisArg)).toBeUndefined()
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()
    })

    it('should skip snapshot collection once the lifetime budget is exhausted', () => {
      initTransport({ maxSnapshotsPerProbeLifetime: 1 })

      const getterSpy = jasmine.createSpy('argGetter').and.returnValue('value')
      const args = {}
      Object.defineProperty(args, 'arg', {
        enumerable: true,
        get: getterSpy,
      })
      addProbe(
        createProbe({
          // Disable per-probe rate limiting so the second invocation isn't sampled out
          // by it — we want to exercise the lifetime cap, not the rate cap.
          sampling: { snapshotsPerSecond: Infinity },
        })
      )

      // First invocation does the full pipeline: 2 reads from entry capture
      // (context spread + captureFields) + 1 read from return capture = 3 reads.
      // This exhausts the lifetime budget.
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onReturn(onEntry(probes, thisArg, args)!, null)

      // Second invocation: onEntry detects the exhausted budget up front and skips all capture
      // work — no further reads from args.
      expect(onEntry(probes, thisArg, args)).toBeUndefined()

      expect(getterSpy).toHaveBeenCalledTimes(3)
    })

    it('should stop sending non-snapshot events after maxNonSnapshotsPerProbeLifetime', () => {
      initTransport({ maxNonSnapshotsPerProbeLifetime: 1 })

      addProbe(
        createProbe({
          captureSnapshot: false,
          // Disable per-probe rate limiting so the second invocation exercises the
          // lifetime cap rather than the per-second cap.
          sampling: { snapshotsPerSecond: Infinity },
        })
      )

      // First invocation: probe sends its single allowed event.
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      // Second invocation: the lifetime budget is now exhausted. Nothing is captured, so no new
      // event is queued, and the probe is auto-unregistered.
      expect(onEntry(probes, thisArg)).toBeUndefined()
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()
    })

    it('should finish in-flight recursive entries after the lifetime budget is exhausted', () => {
      initTransport({ maxNonSnapshotsPerProbeLifetime: 1 })

      addProbe(
        createProbe({
          captureSnapshot: false,
          sampling: { snapshotsPerSecond: Infinity },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const outerInvocation = onEntry(probes, thisArg)!
      const innerInvocation = onEntry(probes, thisArg)!

      onReturn(innerInvocation, null)
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()

      // The lifetime budget gates new entries, but already accepted in-flight
      // entries still drain even if another frame exhausts the budget first.
      onReturn(outerInvocation, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
    })

    it('should reset the lifetime budget when a new probe version is delivered', () => {
      initTransport({ maxSnapshotsPerProbeLifetime: 1 })

      const probe = createProbe({ sampling: { snapshotsPerSecond: 5000 } })
      addProbe(probe)

      let probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      // The old probe has reached its lifetime budget and was auto-unregistered.
      // After re-add, the new version should have a fresh budget.
      addProbe({ ...probe, version: 1 })

      probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation2 = onEntry(probes, thisArg)!
      onReturn(invocation2, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
    })

    it('should not emit any event when the lifetime budget is zero', () => {
      initTransport({ maxSnapshotsPerProbeLifetime: 0 })

      addProbe(createProbe({ sampling: { snapshotsPerSecond: 5000 } }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      expect(onEntry(probes, thisArg)).toBeUndefined()

      expect(mockBatchAdd).not.toHaveBeenCalled()
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()
    })

    it('should still process sibling probes when one is removed mid-iteration', () => {
      // Use distinct snapshot/non-snapshot lifetime caps so probeA hits its cap after
      // one event while probeB still has plenty of budget. On the second invocation,
      // probeA's pre-call budget check fails and it gets removed from the shared
      // probes array. This exposes the array mutation hazard: removing probeA
      // mid-iteration must not cause probeB to be skipped.
      initTransport({ maxSnapshotsPerProbeLifetime: 1, maxNonSnapshotsPerProbeLifetime: 1000 })

      // Disable per-probe rate limiting on both probes so the second invocation
      // exercises the lifetime cap rather than the per-second cap.
      const probeA = createProbe({
        id: 'sibling-probe-a',
        template: 'A',
        sampling: { snapshotsPerSecond: Infinity },
      })
      const probeB = createProbe({
        id: 'sibling-probe-b',
        template: 'B',
        captureSnapshot: false,
        sampling: { snapshotsPerSecond: Infinity },
      })
      addProbe(probeA)
      addProbe(probeB)

      // First invocation: both probes emit one event. probeA hits its cap (eventsSent=1,
      // max=1) but is not removed yet — the pre-call budget check still passed.
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(2)

      // Second invocation: probeA's pre-call check now fails and it is queued for
      // removal. probeB must still be processed in the same iteration even though
      // probeA gets spliced out of the probes array.
      mockBatchAdd.calls.reset()
      const probesAfterFirst = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation2 = onEntry(probesAfterFirst, thisArg)!
      onReturn(invocation2, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toEqual([jasmine.objectContaining({ id: 'sibling-probe-b' })])

      // probeB's entry must not leak: exiting the same invocation again is a no-op.
      mockBatchAdd.calls.reset()
      onReturn(invocation2, null)
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })
  })

  describe('invocation handles', () => {
    it('should drain in-flight entries through the removed probe instance', () => {
      const probe = createProbe()
      addProbe(probe)

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!

      removeProbe(probe.id)
      onReturn(invocation, null)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should isolate in-flight entries from a replacement probe with the same id', () => {
      const probe = createProbe()
      addProbe(probe)

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!

      removeProbe(probe.id)
      const replacement = createProbe({ id: probe.id })
      addProbe(replacement)

      // The in-flight invocation reports through the probe instance it entered with, so the
      // replacement does not inherit it.
      onReturn(invocation, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(mockBatchAdd.calls.mostRecent().args[0].debugger.snapshot.probe.version).toBe(probe.version)

      // The replacement starts from a clean slate: its own invocation is independent.
      mockBatchAdd.calls.reset()
      const newProbes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onReturn(onEntry(newProbes, thisArg)!, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should discard in-flight entries when all probes are cleared', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!

      clearProbes()
      addProbe(createProbe())

      onReturn(invocation, null)

      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    // Generated code can reach two exit hooks for one invocation, e.g. `try { return a } finally
    // { return b }`.
    it('should report an invocation once when the return hook runs twice', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      mockBatchAdd.calls.reset()

      onReturn(invocation, null)
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    it('should report an invocation once when the throw hook runs twice', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onThrow(invocation, new Error('test'))
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      mockBatchAdd.calls.reset()

      onThrow(invocation, new Error('test'))
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    it('should report an invocation once when the return hook is followed by the throw hook', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, 'value')
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      mockBatchAdd.calls.reset()

      onThrow(invocation, new Error('test'))
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    // Overlapping async invocations settle in any order, so each snapshot must describe its own
    // invocation: entry state, duration, arguments, return value, locals and exception.
    describe('overlapping invocations', () => {
      function getSnapshots(): Array<Record<string, any>> {
        return mockBatchAdd.calls.allArgs().map(([payload]) => payload.debugger.snapshot as Record<string, any>)
      }

      it('should pair each snapshot with its own entry state when invocations exit in entry order', () => {
        const clock = mockClock()
        addProbe(createProbe({ sampling: { snapshotsPerSecond: Infinity } }))

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const invocationA = onEntry(probes, thisArg, { name: 'A' })!
        clock.tick(10)
        const invocationB = onEntry(probes, thisArg, { name: 'B' })!

        clock.tick(90)
        onReturn(invocationA, 'resultA', { local: 'localA' })
        clock.tick(910)
        onReturn(invocationB, 'resultB', { local: 'localB' })

        const [snapshotA, snapshotB] = getSnapshots()
        expect(snapshotA.captures.entry.arguments.name.value).toBe('A')
        expect(snapshotA.captures.return.arguments.name.value).toBe('A')
        expect(snapshotA.captures.return.locals.local.value).toBe('localA')
        expect(snapshotA.captures.return.locals['@return'].value).toBe('resultA')
        expect(snapshotA.duration).toBe(100 * 1e6)

        expect(snapshotB.captures.entry.arguments.name.value).toBe('B')
        expect(snapshotB.captures.return.arguments.name.value).toBe('B')
        expect(snapshotB.captures.return.locals.local.value).toBe('localB')
        expect(snapshotB.captures.return.locals['@return'].value).toBe('resultB')
        expect(snapshotB.duration).toBe(1000 * 1e6)
      })

      it('should pair each snapshot with its own entry state when invocations exit in reverse entry order', () => {
        const clock = mockClock()
        addProbe(createProbe({ sampling: { snapshotsPerSecond: Infinity } }))

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const invocationA = onEntry(probes, thisArg, { name: 'A' })!
        clock.tick(10)
        const invocationB = onEntry(probes, thisArg, { name: 'B' })!

        clock.tick(90)
        onReturn(invocationB, 'resultB')
        clock.tick(910)
        onReturn(invocationA, 'resultA')

        const [snapshotB, snapshotA] = getSnapshots()
        expect(snapshotB.captures.entry.arguments.name.value).toBe('B')
        expect(snapshotB.captures.return.locals['@return'].value).toBe('resultB')
        expect(snapshotB.duration).toBe(90 * 1e6)

        expect(snapshotA.captures.entry.arguments.name.value).toBe('A')
        expect(snapshotA.captures.return.locals['@return'].value).toBe('resultA')
        expect(snapshotA.duration).toBe(1010 * 1e6)
      })

      it('should pair the throwing invocation with its own entry state while another returns', () => {
        addProbe(createProbe({ sampling: { snapshotsPerSecond: Infinity } }))

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const invocationA = onEntry(probes, thisArg, { name: 'A' })!
        const invocationB = onEntry(probes, thisArg, { name: 'B' })!

        onReturn(invocationA, 'resultA')
        onThrow(invocationB, new Error('failed B'))

        const [snapshotA, snapshotB] = getSnapshots()
        expect(snapshotA.captures.entry.arguments.name.value).toBe('A')
        expect(snapshotA.captures.return.locals['@return'].value).toBe('resultA')
        expect(snapshotA.captures.return.throwable).toBeUndefined()

        expect(snapshotB.captures.entry.arguments.name.value).toBe('B')
        expect(snapshotB.captures.return.throwable.message).toBe('failed B')
        expect(snapshotB.captures.return.locals).toBeUndefined()
      })

      it('should keep each probe paired with its own entry state when several probes watch the function', () => {
        addProbe(createProbe({ id: 'probe-a', template: 'A', sampling: { snapshotsPerSecond: Infinity } }))
        addProbe(createProbe({ id: 'probe-b', template: 'B', sampling: { snapshotsPerSecond: Infinity } }))

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const invocationFirst = onEntry(probes, thisArg, { name: 'first' })!
        const invocationSecond = onEntry(probes, thisArg, { name: 'second' })!

        onReturn(invocationFirst, 'resultFirst')
        onReturn(invocationSecond, 'resultSecond')

        expect(
          getSnapshots().map((snapshot) => [
            String(snapshot.probe.id),
            String(snapshot.captures.entry.arguments.name.value),
            String(snapshot.captures.return.locals['@return'].value),
          ])
        ).toEqual([
          ['probe-a', 'first', 'resultFirst'],
          ['probe-b', 'first', 'resultFirst'],
          ['probe-a', 'second', 'resultSecond'],
          ['probe-b', 'second', 'resultSecond'],
        ])
      })

      it('should report the probes that captured an invocation when a sibling probe is sampled out', () => {
        // sampled-probe only captures the first invocation; unsampled-probe captures both.
        addProbe(createProbe({ id: 'unsampled-probe', sampling: { snapshotsPerSecond: Infinity } }))
        addProbe(createProbe({ id: 'sampled-probe', sampling: { snapshotsPerSecond: 0.5 } }))

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const invocationFirst = onEntry(probes, thisArg, { name: 'first' })!
        const invocationSecond = onEntry(probes, thisArg, { name: 'second' })!

        onReturn(invocationFirst, 'resultFirst')
        onReturn(invocationSecond, 'resultSecond')

        expect(
          getSnapshots().map((snapshot) => [
            String(snapshot.probe.id),
            String(snapshot.captures.entry.arguments.name.value),
          ])
        ).toEqual([
          ['unsampled-probe', 'first'],
          ['sampled-probe', 'first'],
          ['unsampled-probe', 'second'],
        ])
      })

      it('should leave an in-flight invocation untouched when a later one is skipped by its entry condition', () => {
        addProbe(
          createProbe({
            when: { dsl: 'x > 5', json: { gt: [{ ref: 'x' }, 5] } },
            evaluateAt: 'ENTRY',
            sampling: { snapshotsPerSecond: Infinity },
          })
        )

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const invocationPassing = onEntry(probes, thisArg, { x: 10 })!
        expect(onEntry(probes, thisArg, { x: 3 })).toBeUndefined()

        onReturn(invocationPassing, 'result')

        const [snapshot] = getSnapshots()
        expect(getSnapshots().length).toBe(1)
        expect(snapshot.captures.entry.arguments.x.value).toBe('10')
        expect(snapshot.captures.return.locals['@return'].value).toBe('result')
      })

      it('should give each frame of a synchronous recursion its own entry state', () => {
        const clock = mockClock()
        addProbe(createProbe({ sampling: { snapshotsPerSecond: Infinity } }))

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const outerInvocation = onEntry(probes, thisArg, { depth: 2 })!
        clock.tick(10)
        const innerInvocation = onEntry(probes, thisArg, { depth: 1 })!

        // Recursive frames exit innermost-first.
        clock.tick(10)
        onReturn(innerInvocation, 'inner')
        clock.tick(10)
        onReturn(outerInvocation, 'outer')

        const [innerSnapshot, outerSnapshot] = getSnapshots()
        expect(innerSnapshot.captures.entry.arguments.depth.value).toBe('1')
        expect(innerSnapshot.captures.return.locals['@return'].value).toBe('inner')
        expect(innerSnapshot.duration).toBe(10 * 1e6)

        expect(outerSnapshot.captures.entry.arguments.depth.value).toBe('2')
        expect(outerSnapshot.captures.return.locals['@return'].value).toBe('outer')
        expect(outerSnapshot.duration).toBe(30 * 1e6)
      })
    })
  })

  // The exit hooks only get the arguments again when the function may have reassigned a parameter,
  // and the receiver when it's the alias that `super()` sets in a derived class constructor
  describe('arguments and receiver at exit', () => {
    const self = { name: 'obj' }
    const capturedSelf = { type: 'Object', fields: { name: { type: 'string', value: 'obj' } } }

    function exitArguments() {
      const snapshot = mockBatchAdd.calls.mostRecent().args[0].debugger.snapshot
      return snapshot.captures.return.arguments as Record<string, unknown>
    }

    beforeEach(() => {
      addProbe(createProbe())
    })

    it('should capture the arguments and the receiver of the entry when the return hook does not get them', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, { a: 1 })!

      onReturn(invocation, 'result', { local: 'value' })

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    it('should capture the arguments that the return hook gets', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, { a: 1 })!

      onReturn(invocation, 'result', undefined, { a: 2 })

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '2' }, this: capturedSelf })
    })

    it('should capture the receiver that the return hook gets', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, undefined, { a: 1 })!

      onReturn(invocation, 'result', undefined, undefined, self)

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    it('should evaluate EXIT conditions on the arguments that the return hook gets', () => {
      clearProbes()
      addProbe(createProbe({ when: { dsl: 'a == 2', json: { eq: [{ ref: 'a' }, 2] } } }))
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, { a: 1 })!

      onReturn(invocation, 'result', undefined, { a: 2 })

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should capture the arguments and the receiver of the entry when the throw hook does not get them', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, { a: 1 })!

      onThrow(invocation, new Error('boom'))

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    it('should capture the arguments and the receiver that the throw hook gets', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, undefined, { a: 1 })!

      onThrow(invocation, new Error('boom'), { a: 2 }, self)

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '2' }, this: capturedSelf })
    })

    it('should capture the receiver that the throw hook gets', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, undefined, { a: 1 })!

      onThrow(invocation, new Error('boom'), undefined, self)

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    it('should report a return without a value', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, { a: 1 })!

      onReturn(invocation)

      const snapshot = mockBatchAdd.calls.mostRecent().args[0].debugger.snapshot
      expect(snapshot.captures.return.locals).toEqual({ '@return': { type: 'undefined' } })
      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    // The generated catch then hands the same handle to the throw hook
    it('should keep the arguments and the receiver for the probes left when the return hook throws', () => {
      clearProbes()
      addProbe(createProbe({ id: 'first-probe' }))
      addProbe(createProbe({ id: 'second-probe' }))
      const batchError = new Error('batch')
      let addCount = 0
      mockBatchAdd.and.callFake(() => {
        addCount++
        if (addCount === 1) {
          throw batchError
        }
      })
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, { a: 1 })!

      expect(() => {
        onReturn(invocation, 'result')
      }).toThrow(batchError)
      onThrow(invocation, batchError)

      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
      expect(invocation).toEqual({ entries: [undefined, undefined], self: undefined, args: undefined })
    })

    it('should release the arguments and the receiver when the throw hook throws', () => {
      mockBatchAdd.and.throwError(new Error('batch'))
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, { a: 1 })!

      expect(() => onThrow(invocation, new Error('boom'))).toThrowError('batch')

      expect(invocation).toEqual({ entries: [undefined], self: undefined, args: undefined })
    })

    // Builds made before build-plugins#664 pass the receiver where the hooks now expect the locals
    // (return hook) or the arguments (throw hook), and it can be `null`.
    // TODO: remove once web-ui no longer serves them (DEBUG-6659).
    it('should not throw when a build made before the current hooks calls the return hook with a null receiver', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, null, { a: 1 })!

      expect(onReturn(invocation, 'result', null, { a: 1 }, { sum: 1 })).toBe('result')

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should not throw when a build made before the current hooks calls the throw hook with a null receiver', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, null, { a: 1 })!

      onThrow(invocation, new Error('boom'), null, { a: 1 })

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should ignore a handle that is still the probes of the function', () => {
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const registeredProbes = [...probes]
      const handle = probes as unknown as InvocationHandle

      expect(onReturn(handle, 'result')).toBe('result')
      onThrow(handle, new Error('boom'))

      expect(mockBatchAdd).not.toHaveBeenCalled()
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toEqual(registeredProbes)
    })

    it('should keep the arguments and the receiver in the handle until the function exits', () => {
      const args = { a: 1 }

      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, args)!

      expect(invocation.self).toBe(self)
      expect(invocation.args).toBe(args)
    })

    it('should release the arguments and the receiver once the return hook consumes the handle', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, { a: 1 })!

      onReturn(invocation, 'result')

      expect(invocation).toEqual({ entries: [undefined], self: undefined, args: undefined })
    })

    it('should release the arguments and the receiver once the throw hook consumes the handle', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, self, { a: 1 })!

      onThrow(invocation, new Error('boom'))

      expect(invocation).toEqual({ entries: [undefined], self: undefined, args: undefined })
    })
  })

  describe('snapshot timeout', () => {
    function hasTimeoutMarker(value: any): boolean {
      if (!value || typeof value !== 'object') {
        return false
      }
      if (value.notCapturedReason === 'timeout') {
        return true
      }
      if (Array.isArray(value)) {
        return value.some(hasTimeoutMarker)
      }
      return Object.values(value).some(hasTimeoutMarker)
    }

    it('should send partial snapshot when entry capture exceeds timeout', () => {
      addProbe(createProbe({ sampling: { snapshotsPerSecond: 5000 } }))

      let callCount = 0
      const realNow = performance.now.bind(performance)
      spyOn(performance, 'now').and.callFake(() => {
        callCount++
        // Let the first few calls (start time, deadline creation) use real time,
        // then jump past the deadline to simulate slow capture.
        if (callCount <= 3) {
          return realNow()
        }
        return realNow() + 20
      })

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const deepObj = { level1: { level2: { level3: { level4: 'deep' } } } }
      const invocation = onEntry(probes, thisArg, { arg: deepObj })!
      onReturn(invocation, null)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(hasTimeoutMarker(snapshot.captures.entry)).toBe(true)
    })

    it('should send partial snapshot when return capture exceeds timeout', () => {
      addProbe(createProbe({ sampling: { snapshotsPerSecond: 5000 } }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!

      // Let onEntry succeed with real time
      const invocation = onEntry(probes, thisArg, { x: 1 })!

      // Now make performance.now jump forward so the return capture times out
      let callCount = 0
      const realNow = performance.now.bind(performance)
      spyOn(performance, 'now').and.callFake(() => {
        callCount++
        if (callCount <= 2) {
          return realNow()
        }
        return realNow() + 20
      })

      onReturn(invocation, null, { local: 'value' })

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(hasTimeoutMarker(snapshot.captures.return)).toBe(true)
    })

    it('should send partial snapshot when throw capture exceeds timeout', () => {
      addProbe(createProbe({ sampling: { snapshotsPerSecond: 5000 } }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!

      // Let onEntry succeed with real time
      const invocation = onEntry(probes, thisArg, { x: 1 })!

      // Now make performance.now jump forward so the throw capture times out
      let callCount = 0
      const realNow = performance.now.bind(performance)
      spyOn(performance, 'now').and.callFake(() => {
        callCount++
        if (callCount <= 2) {
          return realNow()
        }
        return realNow() + 20
      })

      onThrow(invocation, new Error('test'))

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.calls.mostRecent().args[0]
      const snapshot = payload.debugger.snapshot
      expect(hasTimeoutMarker(snapshot.captures.return.arguments)).toBe(true)
      expect(snapshot.captures.return.throwable.message).toBe('test')
    })

    it('should not affect non-snapshot probes', () => {
      addProbe(
        createProbe({
          captureSnapshot: false,
          sampling: { snapshotsPerSecond: 5000 },
        })
      )

      // Spike performance.now to simulate slow execution
      let callCount = 0
      const realNow = performance.now.bind(performance)
      spyOn(performance, 'now').and.callFake(() => {
        callCount++
        if (callCount <= 2) {
          return realNow()
        }
        return realNow() + 20
      })

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!
      onReturn(invocation, null)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should still report an invocation whose entry capture timed out', () => {
      addProbe(createProbe({ sampling: { snapshotsPerSecond: 5000 } }))

      let shouldTimeout = true
      let callCount = 0
      const realNow = performance.now.bind(performance)
      spyOn(performance, 'now').and.callFake(() => {
        callCount++
        if (!shouldTimeout || callCount <= 3) {
          return realNow()
        }
        return realNow() + 20
      })

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // This onEntry will time out but should still record the partial snapshot entry
      const invocation = onEntry(probes, thisArg, { x: 1 })!

      // onReturn should consume the timed-out entry and send its partial snapshot
      shouldTimeout = false
      callCount = 0
      onReturn(invocation, null)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should mark subsequent snapshot probes as timed out but still process non-snapshot probes', () => {
      const snapshotProbe1 = createProbe({
        id: 'snapshot-probe-1',
        sampling: { snapshotsPerSecond: 5000 },
      })
      const nonSnapshotProbe = createProbe({
        id: 'non-snapshot-probe',
        captureSnapshot: false,
        sampling: { snapshotsPerSecond: 5000 },
      })
      const snapshotProbe2 = createProbe({
        id: 'snapshot-probe-2',
        sampling: { snapshotsPerSecond: 5000 },
      })
      addProbe(snapshotProbe1)
      addProbe(nonSnapshotProbe)
      addProbe(snapshotProbe2)

      let callCount = 0
      const realNow = performance.now.bind(performance)
      spyOn(performance, 'now').and.callFake(() => {
        callCount++
        if (callCount <= 3) {
          return realNow()
        }
        return realNow() + 20
      })

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg, { x: { nested: 'value' } })!
      onReturn(invocation, null)

      // All probes should still send, with snapshot probes marked as timed out
      const calls = mockBatchAdd.calls.allArgs()
      expect(calls.length).toBe(3)
      expect(calls[1][0].debugger.snapshot.probe.id).toBe(nonSnapshotProbe.id)
      expect(calls[2][0].debugger.snapshot.captures.entry.arguments).toEqual({
        x: { type: 'Object', notCapturedReason: 'timeout' },
        this: { type: 'Object', notCapturedReason: 'timeout' },
      })
    })

    it('should share deadline across probes and mark the second snapshot as timed out immediately', () => {
      addProbe(
        createProbe({
          id: 'timeout-probe-sharedDeadline1',
          sampling: { snapshotsPerSecond: 5000 },
        })
      )
      addProbe(
        createProbe({
          id: 'timeout-probe-sharedDeadline2',
          sampling: { snapshotsPerSecond: 5000 },
        })
      )

      let callCount = 0
      const realNow = performance.now.bind(performance)
      spyOn(performance, 'now').and.callFake(() => {
        callCount++
        if (callCount <= 3) {
          return realNow()
        }
        return realNow() + 20
      })

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg, { x: { nested: 'value' } })!
      onReturn(invocation, null)

      // Both snapshot probes share the deadline, so the second probe should send a timeout marker immediately.
      const calls = mockBatchAdd.calls.allArgs()
      expect(calls.length).toBe(2)
      expect(calls[1][0].debugger.snapshot.captures.entry.arguments).toEqual({
        x: { type: 'Object', notCapturedReason: 'timeout' },
        this: { type: 'Object', notCapturedReason: 'timeout' },
      })
    })
  })

  describe('RUM actions', () => {
    let addActionSpy: jasmine.Spy
    let startActionSpy: jasmine.Spy
    let stopActionSpy: jasmine.Spy

    function installRum() {
      ;(window as any).DD_RUM = { addAction: addActionSpy, startAction: startActionSpy, stopAction: stopActionSpy }
    }

    beforeEach(() => {
      addActionSpy = jasmine.createSpy('addAction')
      startActionSpy = jasmine.createSpy('startAction')
      stopActionSpy = jasmine.createSpy('stopAction')
      installRum()

      registerCleanupTask(() => {
        delete (window as any).DD_RUM
      })
    })

    function createEntryProbe(overrides: Partial<Probe> = {}) {
      return createProbe({ evaluateAt: 'ENTRY', sampling: { snapshotsPerSecond: Infinity }, ...overrides })
    }

    function callProbedFunction(args: Record<string, any> = {}) {
      // Like instrumented code, skip the exit hook when no probe captured the invocation
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, thisArg, args)
      if (invocation) {
        onReturn(invocation, null)
      }
    }

    it('should start an action on entry and stop it on return', () => {
      addProbe(createEntryProbe({ id: 'probe-1', version: 2 }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, thisArg)!

      expect(startActionSpy).toHaveBeenCalledOnceWith('probe: testMethod (test.js)', {
        actionKey: jasmine.any(String),
        context: {
          debugger: {
            probe: { id: 'probe-1', version: 2, location: { method: 'testMethod', type: 'test.js' } },
            snapshot: { id: jasmine.any(String) },
          },
        },
      })
      expect(stopActionSpy).not.toHaveBeenCalled()

      onReturn(invocation, null)

      const { actionKey } = startActionSpy.calls.argsFor(0)[1]
      expect(stopActionSpy).toHaveBeenCalledOnceWith('probe: testMethod (test.js)', {
        actionKey,
        context: { debugger: { outcome: 'return', error: undefined } },
      })
      expect(addActionSpy).not.toHaveBeenCalled()
    })

    it('should name the action after the function ID when the probe has no method or type name', () => {
      addProbe(createEntryProbe({ where: { functionId: DEFAULT_PROBE_FUNCTION_ID } }))

      onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, thisArg)

      expect(startActionSpy).toHaveBeenCalledOnceWith(`probe: ${DEFAULT_PROBE_FUNCTION_ID}`, jasmine.any(Object))
    })

    it('should link the action to the snapshot sent for the same hit', () => {
      addProbe(createEntryProbe())

      callProbedFunction()

      const snapshotId = mockBatchAdd.calls.mostRecent().args[0].debugger.snapshot.id
      expect(startActionSpy.calls.argsFor(0)[1].context.debugger.snapshot.id).toBe(snapshotId)
    })

    it('should stop the action with the error type when the function throws', () => {
      addProbe(createEntryProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onThrow(onEntry(probes, thisArg)!, new TypeError('secret message'))

      expect(stopActionSpy).toHaveBeenCalledOnceWith(jasmine.any(String), {
        actionKey: jasmine.any(String),
        context: { debugger: { outcome: 'throw', error: { type: 'TypeError' } } },
      })
    })

    it('should omit the error type when the thrown value is not an error', () => {
      addProbe(createEntryProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onThrow(onEntry(probes, thisArg)!, 'not an error')

      expect(stopActionSpy.calls.argsFor(0)[1].context).toEqual({
        debugger: { outcome: 'throw', error: undefined },
      })
    })

    it('should only start an action on the first hit of a probe', () => {
      addProbe(createEntryProbe())

      callProbedFunction()
      callProbedFunction()

      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
      expect(startActionSpy).toHaveBeenCalledTimes(1)
      expect(stopActionSpy).toHaveBeenCalledTimes(1)
    })

    it('should not start an action when the condition is false, and wait for a hit where it is true', () => {
      addProbe(
        createEntryProbe({
          when: {
            dsl: 'x > 5',
            json: { gt: [{ ref: 'x' }, 5] },
          },
        })
      )

      callProbedFunction({ x: 1 })
      expect(startActionSpy).not.toHaveBeenCalled()

      callProbedFunction({ x: 10 })
      expect(startActionSpy).toHaveBeenCalledTimes(1)
    })

    it('should not start an action when the hit is sampled out', () => {
      const clock = mockClock()
      addProbe(createEntryProbe({ sampling: { snapshotsPerSecond: 1 } }))
      delete (window as any).DD_RUM

      // Sampled in, but RUM is not loaded yet: the probe stays armed
      callProbedFunction()
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      // RUM is loaded, but the hit is sampled out
      installRum()
      callProbedFunction()
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(startActionSpy).not.toHaveBeenCalled()

      clock.tick(1000)
      callProbedFunction()
      expect(startActionSpy).toHaveBeenCalledTimes(1)
    })

    it('should not start an action when the condition fails to evaluate', () => {
      addProbe(
        createEntryProbe({
          when: {
            dsl: 'missing.value',
            json: { getmember: [{ ref: 'missing' }, 'value'] },
          },
        })
      )

      callProbedFunction()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(startActionSpy).not.toHaveBeenCalled()
    })

    it('should start a new action once the probe is replaced', () => {
      const probe = createEntryProbe()
      addProbe(probe)
      callProbedFunction()

      removeProbe(probe.id)
      addProbe(createEntryProbe({ id: probe.id, version: 1 }))
      callProbedFunction()

      expect(startActionSpy).toHaveBeenCalledTimes(2)
      expect(startActionSpy.calls.argsFor(1)[1].context.debugger.probe.version).toBe(1)
    })

    it('should give each action its own key so a replacement probe cannot stop an in-flight action', () => {
      const probe = createEntryProbe()
      addProbe(probe)
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, thisArg)!

      removeProbe(probe.id)
      addProbe(createEntryProbe({ id: probe.id, version: 1 }))
      callProbedFunction()
      onReturn(invocation, null)

      const startKeys = startActionSpy.calls.allArgs().map(([, options]) => options.actionKey as string)
      const stopKeys = stopActionSpy.calls.allArgs().map(([, options]) => options.actionKey as string)
      expect(startKeys[0]).not.toBe(startKeys[1])
      expect(stopKeys).toEqual([startKeys[1], startKeys[0]])
    })

    it('should only stop the action from the invocation that started it', () => {
      addProbe(createEntryProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocationA = onEntry(probes, thisArg)!
      const invocationB = onEntry(probes, thisArg)!

      onReturn(invocationB, null)
      expect(stopActionSpy).not.toHaveBeenCalled()

      onReturn(invocationA, null)
      expect(stopActionSpy).toHaveBeenCalledTimes(1)
    })

    it('should stop an in-flight action when all probes are cleared', () => {
      addProbe(createEntryProbe())

      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, thisArg)!
      clearProbes()
      onReturn(invocation, null)

      expect(mockBatchAdd).not.toHaveBeenCalled()
      expect(stopActionSpy).toHaveBeenCalledTimes(1)
    })

    it('should stop the action only once when the exit hooks run twice', () => {
      addProbe(createEntryProbe())

      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, thisArg)!
      onReturn(invocation, null)
      onThrow(invocation, new Error('test'))

      expect(stopActionSpy).toHaveBeenCalledTimes(1)
    })

    it('should not start an action when trackProbeHitsAsRumActions is false', () => {
      initTransport({ trackProbeHitsAsRumActions: false })
      addProbe(createEntryProbe())

      callProbedFunction()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(startActionSpy).not.toHaveBeenCalled()
    })

    it('should still send the snapshot when the RUM API throws', () => {
      startActionSpy.and.throwError('start failed')
      stopActionSpy.and.throwError('stop failed')
      addProbe(createEntryProbe())

      expect(() => callProbedFunction()).not.toThrow()
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    describe('for EXIT probes', () => {
      function createExitProbe(overrides: Partial<Probe> = {}) {
        return createProbe({ evaluateAt: 'EXIT', sampling: { snapshotsPerSecond: Infinity }, ...overrides })
      }

      it('should add a point-in-time action on return instead of starting one on entry', () => {
        addProbe(createExitProbe({ id: 'probe-1', version: 2 }))

        const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, thisArg)!
        expect(addActionSpy).not.toHaveBeenCalled()

        onReturn(invocation, null)

        expect(addActionSpy).toHaveBeenCalledOnceWith('probe: testMethod (test.js)', {
          debugger: {
            probe: { id: 'probe-1', version: 2, location: { method: 'testMethod', type: 'test.js' } },
            snapshot: { id: jasmine.any(String) },
            outcome: 'return',
            error: undefined,
          },
        })
        expect(startActionSpy).not.toHaveBeenCalled()
        expect(stopActionSpy).not.toHaveBeenCalled()
      })

      it('should link the action to the snapshot sent for the same hit', () => {
        addProbe(createExitProbe())

        callProbedFunction()

        const snapshotId = mockBatchAdd.calls.mostRecent().args[0].debugger.snapshot.id
        expect(addActionSpy.calls.argsFor(0)[1].debugger.snapshot.id).toBe(snapshotId)
      })

      it('should add the action with the error type when the function throws', () => {
        addProbe(createExitProbe())

        onThrow(onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, thisArg)!, new TypeError('secret message'))

        const context = addActionSpy.calls.argsFor(0)[1]
        expect(context.debugger.outcome).toBe('throw')
        expect(context.debugger.error).toEqual({ type: 'TypeError' })
        expect(context.debugger.snapshot.id).toBe(mockBatchAdd.calls.mostRecent().args[0].debugger.snapshot.id)
      })

      it('should only add an action on the first hit of a probe', () => {
        addProbe(createExitProbe())

        callProbedFunction()
        callProbedFunction()

        expect(mockBatchAdd).toHaveBeenCalledTimes(2)
        expect(addActionSpy).toHaveBeenCalledTimes(1)
      })

      it('should not add an action when the condition is false, and wait for a hit where it is true', () => {
        addProbe(
          createExitProbe({
            when: {
              dsl: 'x > 5',
              json: { gt: [{ ref: 'x' }, 5] },
            },
          })
        )

        callProbedFunction({ x: 1 })
        expect(addActionSpy).not.toHaveBeenCalled()

        callProbedFunction({ x: 10 })
        expect(addActionSpy).toHaveBeenCalledTimes(1)
      })

      it('should not add an action when the condition fails to evaluate', () => {
        addProbe(
          createExitProbe({
            when: {
              dsl: 'missing.value',
              json: { getmember: [{ ref: 'missing' }, 'value'] },
            },
          })
        )

        callProbedFunction()

        expect(mockBatchAdd).toHaveBeenCalledTimes(1)
        expect(addActionSpy).not.toHaveBeenCalled()
      })

      it('should keep the probe armed until RUM is loaded', () => {
        addProbe(createExitProbe())
        delete (window as any).DD_RUM

        callProbedFunction()

        installRum()
        callProbedFunction()

        expect(mockBatchAdd).toHaveBeenCalledTimes(2)
        expect(addActionSpy).toHaveBeenCalledTimes(1)
      })

      it('should not add an action when trackProbeHitsAsRumActions is false', () => {
        initTransport({ trackProbeHitsAsRumActions: false })
        addProbe(createExitProbe())

        callProbedFunction()

        expect(mockBatchAdd).toHaveBeenCalledTimes(1)
        expect(addActionSpy).not.toHaveBeenCalled()
      })

      it('should still send the snapshot when the RUM API throws', () => {
        addActionSpy.and.throwError('add failed')
        addProbe(createExitProbe())

        expect(() => callProbedFunction()).not.toThrow()
        expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      })
    })
  })

  describe('error handling', () => {
    it('should handle missing DD_RUM gracefully', () => {
      delete (window as any).DD_RUM

      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      expect(() => {
        const invocation = onEntry(probes, thisArg)!
        onReturn(invocation, null)
      }).not.toThrow()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should handle uninitialized debugger transport gracefully', () => {
      resetDebuggerTransport()

      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      expect(() => {
        const invocation = onEntry(probes, thisArg)!
        onReturn(invocation, null)
      }).not.toThrow()
      expect(warnSpy).toHaveBeenCalledWith(
        'Transport is not initialized. Make sure DD_DEBUGGER.init() has been called.'
      )
    })
  })
})
