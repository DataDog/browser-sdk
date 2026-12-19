import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { globalObject } from '@datadog/js-core/util'
import { mockClock, mockSourceCodeContext, registerCleanupTask } from '@datadog/browser-core/test'
import { createProbeEntry, hydrateArgs, onEntry, initDebuggerTransport, resetDebuggerTransport } from './api'
import { display } from './display'
import { addProbe, removeProbe, getProbes, clearProbes } from './probes'
import type { Probe } from './probes'
import { createProbe } from './probe.specHelper'
import { captureStackTrace } from './stacktrace'

const DEFAULT_PROBE_FUNCTION_ID = 'test.js;testMethod'
const thisArg = {}

describe('api', () => {
  let mockBatchAdd: Mock
  let warnSpy: Mock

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

    warnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
    mockBatchAdd = vi.fn()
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
      const invocation = onEntry(probes, args, self)!
      invocation('result')

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, args, globalObject)!
      invocation('result')

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, args, self)!
      const result = invocation('returnValue')

      expect(result).toBe('returnValue')
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      const payload = mockBatchAdd.mock.lastCall![0]
      expect(payload.message).toBe('Test message')
      expect(payload.debugger.snapshot).toEqual(
        expect.objectContaining({ id: expect.any(String), captures: expect.any(Object) })
      )
    })

    it('should report the probe location in the method-probe format', () => {
      addProbe(
        createProbe({
          where: { functionId: 'src/utils.js;add', typeName: 'packages/app/src/utils.js', methodName: 'add' },
        })
      )

      const probes = getProbes('src/utils.js;add')!
      onEntry(probes, undefined, thisArg)!(null)

      expect(mockBatchAdd.mock.lastCall![0].debugger.snapshot.probe.location).toEqual({
        method: 'add',
        type: 'packages/app/src/utils.js',
      })
    })

    it('should capture a snapshot for a probe on an anonymous function', () => {
      addProbe(createProbe({ where: { functionId: 'src/utils.js;<anonymous>@1:11:0', typeName: 'src/utils.js' } }))

      const probes = getProbes('src/utils.js;<anonymous>@1:11:0')!
      onEntry(probes, undefined, thisArg)!(null)

      expect(mockBatchAdd).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          debugger: expect.objectContaining({
            snapshot: expect.objectContaining({ probe: expect.objectContaining({ id: 'test-probe' }) }),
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
      onEntry(probes, undefined, thisArg)!(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      // Second immediate call should be skipped (less than 2000ms passed)
      expect(onEntry(probes, undefined, thisArg)).toBeUndefined()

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
      onEntry(probes, { missing: { value: true } }, thisArg)!(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      expect(onEntry(probes, undefined, thisArg)).toBeUndefined()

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
      onEntry(probes, { missing: { value: true } }, thisArg)!(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      expect(onEntry(probes, undefined, thisArg)).toBeUndefined()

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
      onEntry(probes, { x: 10 }, thisArg)!(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      clearProbes()
      addProbe(probe)
      mockBatchAdd.mockClear()

      probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // Should not fire when condition fails
      expect(onEntry(probes, { x: 3 }, thisArg)).toBeUndefined()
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
      onEntry(probes, undefined, thisArg)!(15)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      clearProbes()
      addProbe(probe)
      mockBatchAdd.mockClear()

      probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // Should not fire when return value <= 10
      onEntry(probes, undefined, thisArg)!(5)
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
      const invocation = onEntry(probes, { arg: { value: 42 }, longString: 'abcdef' }, thisArg)!
      invocation(null)

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation({ nested: 'return' }, { local: { value: 'data' } })

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, { existing: 'value' }, thisArg)!
      invocation(null)

      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.entry.captureExpressions).toEqual({
        existing: { type: 'string', value: 'value' },
      })
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'missing.value',
          message: expect.stringMatching(/^ReferenceError: /),
        },
      ])
    })

    it('should capture both entry and return snapshots for ENTRY evaluation', () => {
      addProbe(createProbe({ evaluateAt: 'ENTRY' }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, { arg: 'value' }, { name: 'obj' })!
      invocation('result', { local: 'data' })

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, { arg: 'value' }, { name: 'obj' })!
      invocation('result', { local: 'data' })

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, { arg: 'value' }, thisArg)!
      invocation(true)

      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.entry).toBeUndefined()
      expect(snapshot.captures.return).toBeDefined()
    })

    it('should include duration in snapshot', () => {
      const clock = mockClock()

      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!

      clock.tick(10)

      invocation(null)

      const payload = mockBatchAdd.mock.lastCall![0]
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
      expect(onEntry(probes, undefined, thisArg)).toBeUndefined()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(payload.message).toBeUndefined()
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'missing.value',
          message: expect.stringMatching(/^ReferenceError: /),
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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation(null)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(payload.message).toBeUndefined()
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'missing.value',
          message: expect.stringMatching(/^ReferenceError: /),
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
      onEntry(probes, undefined, thisArg)
      onEntry(probes, undefined, thisArg)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      clock.tick(5 * 60 * 1000)

      onEntry(probes, undefined, thisArg)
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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation(null)

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation.$ddt(error)

      const payload = mockBatchAdd.mock.lastCall![0]
      expect(payload._dd.debug_ids).toHaveLength(2)
      expect(payload._dd.debug_ids).toEqual(
        expect.arrayContaining([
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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation(null)

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, args, self)!
      invocation.$ddt(error)

      const payload = mockBatchAdd.mock.lastCall![0]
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
        stacktrace: expect.any(Array),
      })
      for (const frame of snapshot.captures.return.throwable.stacktrace) {
        expect(frame).toEqual(
          expect.objectContaining({
            fileName: expect.any(String),
            function: expect.any(String),
            lineNumber: expect.any(Number),
            columnNumber: expect.any(Number),
          })
        )
      }
    })

    it('should not capture this for exceptions when it is the global object', () => {
      addProbe(createProbe())

      const args = { a: 1 }
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, args, globalObject)!
      invocation.$ddt(new Error('Test error'))

      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot

      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '1' },
      })
      expect(snapshot.captures.return.throwable).toEqual({
        message: 'Test error',
        stacktrace: expect.any(Array),
      })
    })

    it('should capture exception details', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const error = new Error('Test error')
      const invocation = onEntry(probes, { arg: 'value' }, thisArg)!
      invocation.$ddt(error)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.return.throwable).toEqual({
        message: 'Test error',
        stacktrace: expect.any(Array),
      })
      for (const frame of snapshot.captures.return.throwable.stacktrace) {
        expect(frame).toEqual(
          expect.objectContaining({
            fileName: expect.any(String),
            function: expect.any(String),
            lineNumber: expect.any(Number),
            columnNumber: expect.any(Number),
          })
        )
      }
    })

    it('should capture non-Error thrown values', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation.$ddt('Test error')

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation.$ddt(error)

      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures.return.throwable).toEqual({
        message: 'Iframe error',
        stacktrace: expect.any(Array),
      })
    })

    it('should capture thrown values that cannot be coerced to strings', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!
      expect(() => invocation.$ddt(Object.create(null))).not.toThrow()

      const payload = mockBatchAdd.mock.lastCall![0]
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
      expect(() => invocation.$ddt(error)).not.toThrow()

      const payload = mockBatchAdd.mock.lastCall![0]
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
      expect(() => invocation.$ddt(error)).not.toThrow()

      const payload = mockBatchAdd.mock.lastCall![0]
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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation.$ddt(error)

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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation.$ddt(new Error('Test error'))

      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(snapshot.captures).toEqual({
        entry: undefined,
        return: {
          captureExpressions: {
            exceptionMessage: { type: 'string', value: 'Test error' },
          },
          throwable: {
            message: 'Test error',
            stacktrace: expect.any(Array),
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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation.$ddt(new Error('Test error'))

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(payload.message).toBeUndefined()
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'missing.value',
          message: expect.stringMatching(/^ReferenceError: /),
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
        const invocation = onEntry(probes, undefined, thisArg)
        if (invocation) {
          invocation(null)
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
        const invocation = onEntry(probes, undefined, thisArg)
        if (invocation) {
          invocation(null)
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
        const invocation = onEntry(probes, { x: i }, thisArg)
        if (invocation) {
          invocation(null)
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
      onEntry(probes, undefined, thisArg)!(null)
      expect(onEntry(probes, undefined, thisArg)).toBeUndefined()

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
      onEntry(probes, undefined, thisArg)!(null)
      expect(onEntry(probes, undefined, thisArg)).toBeUndefined()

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
      onEntry(probes, { x: 1 }, thisArg)!(null)
      expect(onEntry(probes, { x: 2 }, thisArg)).toBeUndefined()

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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      // Second invocation: the lifetime budget is now exhausted. Nothing is captured, so no new
      // event is queued, and the probe is auto-unregistered.
      expect(onEntry(probes, undefined, thisArg)).toBeUndefined()
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()
    })

    it('should skip snapshot collection once the lifetime budget is exhausted', () => {
      initTransport({ maxSnapshotsPerProbeLifetime: 1 })

      const getterSpy = vi.fn().mockReturnValue('value')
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
      onEntry(probes, args, thisArg)!(null)

      // Second invocation: onEntry detects the exhausted budget up front and skips all capture
      // work — no further reads from args.
      expect(onEntry(probes, args, thisArg)).toBeUndefined()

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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      // Second invocation: the lifetime budget is now exhausted. Nothing is captured, so no new
      // event is queued, and the probe is auto-unregistered.
      expect(onEntry(probes, undefined, thisArg)).toBeUndefined()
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
      const outerInvocation = onEntry(probes, undefined, thisArg)!
      const innerInvocation = onEntry(probes, undefined, thisArg)!

      innerInvocation(null)
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()

      // The lifetime budget gates new entries, but already accepted in-flight
      // entries still drain even if another frame exhausts the budget first.
      outerInvocation(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
    })

    it('should reset the lifetime budget when a new probe version is delivered', () => {
      initTransport({ maxSnapshotsPerProbeLifetime: 1 })

      const probe = createProbe({ sampling: { snapshotsPerSecond: 5000 } })
      addProbe(probe)

      let probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      // The old probe has reached its lifetime budget and was auto-unregistered.
      // After re-add, the new version should have a fresh budget.
      addProbe({ ...probe, version: 1 })

      probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation2 = onEntry(probes, undefined, thisArg)!
      invocation2(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
    })

    it('should not emit any event when the lifetime budget is zero', () => {
      initTransport({ maxSnapshotsPerProbeLifetime: 0 })

      addProbe(createProbe({ sampling: { snapshotsPerSecond: 5000 } }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      expect(onEntry(probes, undefined, thisArg)).toBeUndefined()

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
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(2)

      // Second invocation: probeA's pre-call check now fails and it is queued for
      // removal. probeB must still be processed in the same iteration even though
      // probeA gets spliced out of the probes array.
      mockBatchAdd.mockClear()
      const probesAfterFirst = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation2 = onEntry(probesAfterFirst, undefined, thisArg)!
      invocation2(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toEqual([expect.objectContaining({ id: 'sibling-probe-b' })])

      // probeB's entry must not leak: exiting the same invocation again is a no-op.
      mockBatchAdd.mockClear()
      invocation2(null)
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })
  })

  describe('invocation handles', () => {
    it('should drain in-flight entries through the removed probe instance', () => {
      const probe = createProbe()
      addProbe(probe)

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!

      removeProbe(probe.id)
      invocation(null)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should isolate in-flight entries from a replacement probe with the same id', () => {
      const probe = createProbe()
      addProbe(probe)

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!

      removeProbe(probe.id)
      const replacement = createProbe({ id: probe.id })
      addProbe(replacement)

      // The in-flight invocation reports through the probe instance it entered with, so the
      // replacement does not inherit it.
      invocation(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(mockBatchAdd.mock.lastCall![0].debugger.snapshot.probe.version).toBe(probe.version)

      // The replacement starts from a clean slate: its own invocation is independent.
      mockBatchAdd.mockClear()
      const newProbes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onEntry(newProbes, undefined, thisArg)!(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should discard in-flight entries when all probes are cleared', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!

      clearProbes()
      addProbe(createProbe())

      invocation(null)

      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    // Generated code can reach two exit hooks for one invocation, e.g. `try { return a } finally
    // { return b }`.
    it('should report an invocation once when the return hook runs twice', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation(null)
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      mockBatchAdd.mockClear()

      invocation(null)
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    it('should report an invocation once when the throw hook runs twice', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation.$ddt(new Error('test'))
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      mockBatchAdd.mockClear()

      invocation.$ddt(new Error('test'))
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    it('should report an invocation once when the return hook is followed by the throw hook', () => {
      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation('value')
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)

      mockBatchAdd.mockClear()

      invocation.$ddt(new Error('test'))
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    // Overlapping async invocations settle in any order, so each snapshot must describe its own
    // invocation: entry state, duration, arguments, return value, locals and exception.
    describe('overlapping invocations', () => {
      function getSnapshots(): Array<Record<string, any>> {
        return mockBatchAdd.mock.calls.map(([payload]) => payload.debugger.snapshot as Record<string, any>)
      }

      it('should pair each snapshot with its own entry state when invocations exit in entry order', () => {
        const clock = mockClock()
        addProbe(createProbe({ sampling: { snapshotsPerSecond: Infinity } }))

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const invocationA = onEntry(probes, { name: 'A' }, thisArg)!
        clock.tick(10)
        const invocationB = onEntry(probes, { name: 'B' }, thisArg)!

        clock.tick(90)
        invocationA('resultA', { local: 'localA' })
        clock.tick(910)
        invocationB('resultB', { local: 'localB' })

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
        const invocationA = onEntry(probes, { name: 'A' }, thisArg)!
        clock.tick(10)
        const invocationB = onEntry(probes, { name: 'B' }, thisArg)!

        clock.tick(90)
        invocationB('resultB')
        clock.tick(910)
        invocationA('resultA')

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
        const invocationA = onEntry(probes, { name: 'A' }, thisArg)!
        const invocationB = onEntry(probes, { name: 'B' }, thisArg)!

        invocationA('resultA')
        invocationB.$ddt(new Error('failed B'))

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
        const invocationFirst = onEntry(probes, { name: 'first' }, thisArg)!
        const invocationSecond = onEntry(probes, { name: 'second' }, thisArg)!

        invocationFirst('resultFirst')
        invocationSecond('resultSecond')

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
        const invocationFirst = onEntry(probes, { name: 'first' }, thisArg)!
        const invocationSecond = onEntry(probes, { name: 'second' }, thisArg)!

        invocationFirst('resultFirst')
        invocationSecond('resultSecond')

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
        const invocationPassing = onEntry(probes, { x: 10 }, thisArg)!
        expect(onEntry(probes, { x: 3 }, thisArg)).toBeUndefined()

        invocationPassing('result')

        const [snapshot] = getSnapshots()
        expect(getSnapshots().length).toBe(1)
        expect(snapshot.captures.entry.arguments.x.value).toBe('10')
        expect(snapshot.captures.return.locals['@return'].value).toBe('result')
      })

      it('should give each frame of a synchronous recursion its own entry state', () => {
        const clock = mockClock()
        addProbe(createProbe({ sampling: { snapshotsPerSecond: Infinity } }))

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const outerInvocation = onEntry(probes, { depth: 2 }, thisArg)!
        clock.tick(10)
        const innerInvocation = onEntry(probes, { depth: 1 }, thisArg)!

        // Recursive frames exit innermost-first.
        clock.tick(10)
        innerInvocation('inner')
        clock.tick(10)
        outerInvocation('outer')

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
      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      return snapshot.captures.return.arguments as Record<string, unknown>
    }

    beforeEach(() => {
      addProbe(createProbe())
    })

    it('should capture the arguments and the receiver of the entry when the return hook does not get them', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, self)!

      invocation('result', { local: 'value' })

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    it('should capture the arguments that the return hook gets', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, self)!

      invocation('result', { a: 2 })

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '2' }, this: capturedSelf })
    })

    it('should capture the receiver that the return hook gets', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, undefined)!

      invocation('result', 0, self)

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    it('should evaluate EXIT conditions on the arguments that the return hook gets', () => {
      clearProbes()
      addProbe(createProbe({ when: { dsl: 'a == 2', json: { eq: [{ ref: 'a' }, 2] } } }))
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, self)!

      invocation('result', { a: 2 })

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should capture the arguments and the receiver of the entry when the throw hook does not get them', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, self)!

      invocation.$ddt(new Error('boom'))

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    it('should capture the arguments and the receiver that the throw hook gets', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, undefined)!

      invocation.$ddt(new Error('boom'), { a: 2 }, self)

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '2' }, this: capturedSelf })
    })

    it('should capture the receiver that the throw hook gets', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, undefined)!

      invocation.$ddt(new Error('boom'), undefined, self)

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    it('should report a return without a value', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, self)!

      invocation()

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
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
      mockBatchAdd.mockImplementation(() => {
        addCount++
        if (addCount === 1) {
          throw batchError
        }
      })
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, self)!

      expect(() => {
        invocation('result')
      }).toThrow(batchError)
      invocation.$ddt(batchError)

      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
      // Subsequent exit calls are no-ops once all probes have been consumed
      invocation.$ddt(batchError)
      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
    })

    it('should not emit again when the throw hook throws', () => {
      mockBatchAdd.mockImplementation(() => {
        throw new Error('batch')
      })
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, self)!

      expect(() => invocation.$ddt(new Error('boom'))).toThrowError('batch')

      mockBatchAdd.mockReset()
      invocation('result')
      invocation.$ddt(new Error('boom'))
      expect(mockBatchAdd).not.toHaveBeenCalled()
    })

    it('should partition a combined exit frame into reassigned arguments and locals while preserving untouched entry arguments', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1, b: 2 }, self)!

      invocation('result', { a: 99, sum: 101 })

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '99' },
        b: { type: 'number', value: '2' },
        this: capturedSelf,
      })
      expect(snapshot.captures.return.locals).toEqual({
        sum: { type: 'number', value: '101' },
        '@return': { type: 'string', value: 'result' },
      })
    })

    it('should route a reassigned parameter whose entry value was undefined to arguments rather than locals', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: undefined }, self)!

      invocation('result', { a: 'assigned', local: 1 })

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'string', value: 'assigned' },
        this: capturedSelf,
      })
      expect(snapshot.captures.return.locals).toEqual({
        local: { type: 'number', value: '1' },
        '@return': { type: 'string', value: 'result' },
      })
    })

    it('should keep locals named like Object.prototype properties in locals', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, self)!

      invocation('result', { toString: 'custom-local', valueOf: 'value-local', hasOwnProperty: 'own-local' })

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '1' },
        this: capturedSelf,
      })
      expect(snapshot.captures.return.locals).toEqual({
        toString: { type: 'string', value: 'custom-local' },
        valueOf: { type: 'string', value: 'value-local' },
        hasOwnProperty: { type: 'string', value: 'own-local' },
        '@return': { type: 'string', value: 'result' },
      })
    })

    it('should merge partial reassigned arguments with untouched entry arguments on throw', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1, b: 2 }, self)!

      invocation.$ddt(new Error('boom'), { a: 10 })

      expect(exitArguments()).toEqual({
        a: { type: 'number', value: '10' },
        b: { type: 'number', value: '2' },
        this: capturedSelf,
      })
    })

    it('should treat 0 as an omitted arguments or frame placeholder', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, 0, self)!

      invocation('result', 0, self)

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.entry.arguments).toEqual({ this: capturedSelf })
      expect(snapshot.captures.return.arguments).toEqual({ this: capturedSelf })
      expect(snapshot.captures.return.locals).toEqual({ '@return': { type: 'string', value: 'result' } })
    })

    it('should treat 0 as an omitted arguments placeholder on throw', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, undefined)!

      invocation.$ddt(new Error('boom'), 0, self)

      expect(exitArguments()).toEqual({ a: { type: 'number', value: '1' }, this: capturedSelf })
    })

    it('should preserve falsy return values and falsy receivers without coercion', () => {
      for (const falsyValue of [0, false, '', null, undefined]) {
        clearProbes()
        addProbe(createProbe({ sampling: { snapshotsPerSecond: Infinity } }))
        const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, 0, falsyValue)!
        const returned = invocation(falsyValue)

        expect(returned).toBe(falsyValue)
        const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
        const expectedType = falsyValue === null ? 'null' : typeof falsyValue
        expect(snapshot.captures.return.locals['@return'].type).toBe(expectedType)
        expect(snapshot.captures.entry.arguments.this.type).toBe(expectedType)
      }
    })

    it('should skip the createProbeEntry wrapper frame when capturing stack traces', () => {
      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const entry = createProbeEntry(probes)

      function instrumentedCaller() {
        const handle = entry({ a: 1 }, self)!
        return handle('ok')
      }

      expect(instrumentedCaller()).toBe('ok')
      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.stack[0].function).toBe('instrumentedCaller')
    })

    it('should ignore a second return call cleanly (e.g. try { return 1 } finally { return 2 })', () => {
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, { a: 1 }, self)!

      expect(invocation(1, { a: 2, local: 'first' })).toBe(1)
      expect(invocation(2, { a: 3, local: 'second' })).toBe(2)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.return.arguments.a).toEqual({ type: 'number', value: '2' })
      expect(snapshot.captures.return.locals['@return']).toEqual({ type: 'number', value: '1' })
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
      vi.spyOn(performance, 'now').mockImplementation(() => {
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
      const invocation = onEntry(probes, { arg: deepObj }, thisArg)!
      invocation(null)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(hasTimeoutMarker(snapshot.captures.entry)).toBe(true)
    })

    it('should send partial snapshot when return capture exceeds timeout', () => {
      addProbe(createProbe({ sampling: { snapshotsPerSecond: 5000 } }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!

      // Let onEntry succeed with real time
      const invocation = onEntry(probes, { x: 1 }, thisArg)!

      // Now make performance.now jump forward so the return capture times out
      let callCount = 0
      const realNow = performance.now.bind(performance)
      vi.spyOn(performance, 'now').mockImplementation(() => {
        callCount++
        if (callCount <= 2) {
          return realNow()
        }
        return realNow() + 20
      })

      invocation(null, { local: 'value' })

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(hasTimeoutMarker(snapshot.captures.return)).toBe(true)
    })

    it('should send partial snapshot when throw capture exceeds timeout', () => {
      addProbe(createProbe({ sampling: { snapshotsPerSecond: 5000 } }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!

      // Let onEntry succeed with real time
      const invocation = onEntry(probes, { x: 1 }, thisArg)!

      // Now make performance.now jump forward so the throw capture times out
      let callCount = 0
      const realNow = performance.now.bind(performance)
      vi.spyOn(performance, 'now').mockImplementation(() => {
        callCount++
        if (callCount <= 2) {
          return realNow()
        }
        return realNow() + 20
      })

      invocation.$ddt(new Error('test'))

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      const payload = mockBatchAdd.mock.lastCall![0]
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
      vi.spyOn(performance, 'now').mockImplementation(() => {
        callCount++
        if (callCount <= 2) {
          return realNow()
        }
        return realNow() + 20
      })

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!
      invocation(null)

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should still report an invocation whose entry capture timed out', () => {
      addProbe(createProbe({ sampling: { snapshotsPerSecond: 5000 } }))

      let shouldTimeout = true
      let callCount = 0
      const realNow = performance.now.bind(performance)
      vi.spyOn(performance, 'now').mockImplementation(() => {
        callCount++
        if (!shouldTimeout || callCount <= 3) {
          return realNow()
        }
        return realNow() + 20
      })

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // This onEntry will time out but should still record the partial snapshot entry
      const invocation = onEntry(probes, { x: 1 }, thisArg)!

      // onReturn should consume the timed-out entry and send its partial snapshot
      shouldTimeout = false
      callCount = 0
      invocation(null)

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
      vi.spyOn(performance, 'now').mockImplementation(() => {
        callCount++
        if (callCount <= 3) {
          return realNow()
        }
        return realNow() + 20
      })

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, { x: { nested: 'value' } }, thisArg)!
      invocation(null)

      // All probes should still send, with snapshot probes marked as timed out
      const calls = mockBatchAdd.mock.calls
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
      vi.spyOn(performance, 'now').mockImplementation(() => {
        callCount++
        if (callCount <= 3) {
          return realNow()
        }
        return realNow() + 20
      })

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, { x: { nested: 'value' } }, thisArg)!
      invocation(null)

      // Both snapshot probes share the deadline, so the second probe should send a timeout marker immediately.
      const calls = mockBatchAdd.mock.calls
      expect(calls.length).toBe(2)
      expect(calls[1][0].debugger.snapshot.captures.entry.arguments).toEqual({
        x: { type: 'Object', notCapturedReason: 'timeout' },
        this: { type: 'Object', notCapturedReason: 'timeout' },
      })
    })
  })

  describe('RUM actions', () => {
    let addActionSpy: Mock
    let startActionSpy: Mock
    let stopActionSpy: Mock

    function installRum() {
      ;(window as any).DD_RUM = { addAction: addActionSpy, startAction: startActionSpy, stopAction: stopActionSpy }
    }

    beforeEach(() => {
      addActionSpy = vi.fn()
      startActionSpy = vi.fn()
      stopActionSpy = vi.fn()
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
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, args, thisArg)
      if (invocation) {
        invocation(null)
      }
    }

    it('should start an action on entry and stop it on return', () => {
      addProbe(createEntryProbe({ id: 'probe-1', version: 2 }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, undefined, thisArg)!

      expect(startActionSpy).toHaveBeenCalledExactlyOnceWith('probe: testMethod (test.js)', {
        actionKey: expect.any(String),
        context: {
          debugger: {
            probe: { id: 'probe-1', version: 2, location: { method: 'testMethod', type: 'test.js' } },
            snapshot: { id: expect.any(String) },
          },
        },
      })
      expect(stopActionSpy).not.toHaveBeenCalled()

      invocation(null)

      const { actionKey } = startActionSpy.mock.calls[0][1]
      expect(stopActionSpy).toHaveBeenCalledExactlyOnceWith('probe: testMethod (test.js)', {
        actionKey,
        context: { debugger: { outcome: 'return', error: undefined } },
      })
      expect(addActionSpy).not.toHaveBeenCalled()
    })

    it('should name the action after the function ID when the probe has no method or type name', () => {
      addProbe(createEntryProbe({ where: { functionId: DEFAULT_PROBE_FUNCTION_ID } }))

      onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, undefined, thisArg)

      expect(startActionSpy).toHaveBeenCalledExactlyOnceWith(`probe: ${DEFAULT_PROBE_FUNCTION_ID}`, expect.any(Object))
    })

    it('should link the action to the snapshot sent for the same hit', () => {
      addProbe(createEntryProbe())

      callProbedFunction()

      const snapshotId = mockBatchAdd.mock.lastCall![0].debugger.snapshot.id
      expect(startActionSpy.mock.calls[0][1].context.debugger.snapshot.id).toBe(snapshotId)
    })

    it('should stop the action with the error type when the function throws', () => {
      addProbe(createEntryProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onEntry(probes, undefined, thisArg)!.$ddt(new TypeError('secret message'))

      expect(stopActionSpy).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
        actionKey: expect.any(String),
        context: { debugger: { outcome: 'throw', error: { type: 'TypeError' } } },
      })
    })

    it('should omit the error type when the thrown value is not an error', () => {
      addProbe(createEntryProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      onEntry(probes, undefined, thisArg)!.$ddt('not an error')

      expect(stopActionSpy.mock.calls[0][1].context).toEqual({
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
      expect(startActionSpy.mock.calls[1][1].context.debugger.probe.version).toBe(1)
    })

    it('should give each action its own key so a replacement probe cannot stop an in-flight action', () => {
      const probe = createEntryProbe()
      addProbe(probe)
      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, undefined, thisArg)!

      removeProbe(probe.id)
      addProbe(createEntryProbe({ id: probe.id, version: 1 }))
      callProbedFunction()
      invocation(null)

      const startKeys = startActionSpy.mock.calls.map(([, options]) => options.actionKey as string)
      const stopKeys = stopActionSpy.mock.calls.map(([, options]) => options.actionKey as string)
      expect(startKeys[0]).not.toBe(startKeys[1])
      expect(stopKeys).toEqual([startKeys[1], startKeys[0]])
    })

    it('should only stop the action from the invocation that started it', () => {
      addProbe(createEntryProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocationA = onEntry(probes, undefined, thisArg)!
      const invocationB = onEntry(probes, undefined, thisArg)!

      invocationB(null)
      expect(stopActionSpy).not.toHaveBeenCalled()

      invocationA(null)
      expect(stopActionSpy).toHaveBeenCalledTimes(1)
    })

    it('should stop an in-flight action when all probes are cleared', () => {
      addProbe(createEntryProbe())

      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, undefined, thisArg)!
      clearProbes()
      invocation(null)

      expect(mockBatchAdd).not.toHaveBeenCalled()
      expect(stopActionSpy).toHaveBeenCalledTimes(1)
    })

    it('should stop the action only once when the exit hooks run twice', () => {
      addProbe(createEntryProbe())

      const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, undefined, thisArg)!
      invocation(null)
      invocation.$ddt(new Error('test'))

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
      startActionSpy.mockImplementation(() => {
        throw new Error('start failed')
      })
      stopActionSpy.mockImplementation(() => {
        throw new Error('stop failed')
      })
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

        const invocation = onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, undefined, thisArg)!
        expect(addActionSpy).not.toHaveBeenCalled()

        invocation(null)

        expect(addActionSpy).toHaveBeenCalledExactlyOnceWith('probe: testMethod (test.js)', {
          debugger: {
            probe: { id: 'probe-1', version: 2, location: { method: 'testMethod', type: 'test.js' } },
            snapshot: { id: expect.any(String) },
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

        const snapshotId = mockBatchAdd.mock.lastCall![0].debugger.snapshot.id
        expect(addActionSpy.mock.calls[0][1].debugger.snapshot.id).toBe(snapshotId)
      })

      it('should add the action with the error type when the function throws', () => {
        addProbe(createExitProbe())

        onEntry(getProbes(DEFAULT_PROBE_FUNCTION_ID)!, undefined, thisArg)!.$ddt(new TypeError('secret message'))

        const context = addActionSpy.mock.calls[0][1]
        expect(context.debugger.outcome).toBe('throw')
        expect(context.debugger.error).toEqual({ type: 'TypeError' })
        expect(context.debugger.snapshot.id).toBe(mockBatchAdd.mock.lastCall![0].debugger.snapshot.id)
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
        addActionSpy.mockImplementation(() => {
          throw new Error('add failed')
        })
        addProbe(createExitProbe())

        expect(() => callProbedFunction()).not.toThrow()
        expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      })
    })
  })

  describe('positional array arguments and exit frames', () => {
    describe('hydrateArgs', () => {
      it('should map positional array elements to paramNames in a null-prototype record', () => {
        const result = hydrateArgs([10, 'hello'], ['count', 'label'])

        expect(Object.getPrototypeOf(result)).toBeNull()
        expect(result).toEqual({ count: 10, label: 'hello' })
      })

      it('should skip sparse array holes while preserving explicit undefined values', () => {
        // eslint-disable-next-line no-sparse-arrays
        const sparse = [, undefined, 'c']
        const result = hydrateArgs(sparse, ['a', 'b', 'c'])

        expect('a' in result).toBe(false)
        expect('b' in result).toBe(true)
        expect(result.b).toBeUndefined()
        expect(result.c).toBe('c')
      })

      it('should fail closed (returning {}) when paramNames are omitted, malformed, numeric, or shorter than the array', () => {
        expect(hydrateArgs(['x', 'y'])).toEqual({})
        expect(hydrateArgs(['x', 'y'], ['first'])).toEqual({})
        expect(hydrateArgs(['x', 'y'], 'xy' as unknown as string[])).toEqual({})
        expect(hydrateArgs(['x', 'y'], ['first', ''])).toEqual({})
        expect(hydrateArgs(['x', 'y'], ['0', 'second'])).toEqual({})
        expect(hydrateArgs([], undefined)).toEqual({})
      })

      it('should safely handle Object.prototype property names without prototype pollution', () => {
        const result = hydrateArgs([1, 2, 3], ['constructor', '__proto__', 'toString'])

        expect(Object.getPrototypeOf(result)).toBeNull()
        expect(Object.getOwnPropertyDescriptor(result, 'constructor')?.value).toBe(1)
        expect(Object.getOwnPropertyDescriptor(result, '__proto__')?.value).toBe(2)
        expect(Object.getOwnPropertyDescriptor(result, 'toString')?.value).toBe(3)
      })

      it('should return named object literals as-is and empty objects for 0 or undefined', () => {
        const named = { a: 1 }
        expect(hydrateArgs(named, ['a'])).toBe(named)
        expect(hydrateArgs(0, ['a'])).toEqual({})
        expect(hydrateArgs(undefined, ['a'])).toEqual({})
      })
    })

    it('should hydrate entry args and partition exit frames with locals and reassigned params', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a', 'b'],
            localNames: ['sum', 'skipped'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, [1, 2], thisArg)!
      // Index 0 -> local 'sum' = 10, index 1 -> hole (TDZ 'skipped'), index 2 -> hole (unchanged 'a'), index 3 -> reassigned 'b' = 99
      // eslint-disable-next-line no-sparse-arrays
      invocation(109, [10, , , 99])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.entry.arguments).toEqual({
        a: { type: 'number', value: '1' },
        b: { type: 'number', value: '2' },
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '1' },
        b: { type: 'number', value: '99' },
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'number', value: '109' },
        sum: { type: 'number', value: '10' },
      })
    })

    it('should distinguish explicit undefined locals from sparse holes in exit frames', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            localNames: ['tdzLocal', 'undefLocal'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, 0, thisArg)!
      // eslint-disable-next-line no-sparse-arrays
      invocation('ok', [, undefined])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'string', value: 'ok' },
        undefLocal: { type: 'undefined' },
      })
      expect(snapshot.captures.return.locals.tdzLocal).toBeUndefined()
    })

    it('should decode reassigned parameters when localNames is explicitly empty []', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a', 'b'],
            localNames: [],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, [1, 2], thisArg)!
      // eslint-disable-next-line no-sparse-arrays
      invocation(99, [, 99])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '1' },
        b: { type: 'number', value: '99' },
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'number', value: '99' },
      })
      expect(snapshot.evaluationErrors).toBeUndefined()
    })

    it('should fail closed on exit frame when localNames is omitted (never mislabeling locals as params)', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['userId'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, ['alice'], thisArg)!
      invocation('ok', ['secret-local-token'])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.entry.arguments).toEqual({
        userId: { type: 'string', value: 'alice' },
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.arguments).toEqual({
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'string', value: 'ok' },
      })
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'locals',
          message: 'Variable names unavailable; positional exit frame not captured',
        },
      ])
    })

    it('should evaluate EXIT conditions and message templates against hydrated positional names', () => {
      addProbe(
        createProbe({
          evaluateAt: 'EXIT',
          when: {
            dsl: 'sum > 10 && b == 99',
            json: {
              and: [{ gt: [{ ref: 'sum' }, 10] }, { eq: [{ ref: 'b' }, 99] }],
            },
          },
          template: 'sum={sum}, b={b}',
          segments: [
            { str: 'sum=' },
            { dsl: 'sum', json: { ref: 'sum' } },
            { str: ', b=' },
            { dsl: 'b', json: { ref: 'b' } },
          ],
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a', 'b'],
            localNames: ['sum'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, [1, 2], thisArg)!
      // eslint-disable-next-line no-sparse-arrays
      invocation(100, [42, , 99])

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(mockBatchAdd.mock.lastCall![0].message).toBe('sum=42, b=99')
    })

    it('should fail closed without numeric keys when probe metadata omits paramNames and localNames', () => {
      addProbe(createProbe({ template: 'static hit' }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, ['first', 'second'], thisArg)!
      invocation('done', ['local0'])

      const payload = mockBatchAdd.mock.lastCall![0]
      const snapshot = payload.debugger.snapshot
      expect(payload.message).toBe('static hit')
      expect(snapshot.captures.entry.arguments).toEqual({
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.arguments).toEqual({
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'string', value: 'done' },
      })
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'arguments',
          message: 'Parameter names unavailable; positional arguments not captured',
        },
        {
          expr: 'locals',
          message: 'Variable names unavailable; positional exit frame not captured',
        },
      ])
    })

    it('should emit non-snapshot static log probes without evaluationErrors when variable names are missing', () => {
      addProbe(createProbe({ captureSnapshot: false, template: 'hit' }))

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, ['secret'], thisArg)!
      invocation('ok', ['secretLocal'])

      const payload = mockBatchAdd.mock.lastCall![0]
      expect(payload.message).toBe('hit')
      expect(payload.debugger.snapshot.evaluationErrors).toBeUndefined()
    })

    it('should reject the entire entry array and exit frame on arity mismatch', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a', 'b'],
            localNames: ['sum'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // Entry expects 2 params but receives 3 (arity mismatch)
      const invocation = onEntry(probes, [1, 2, 3], thisArg)!
      // Exit frame expects at most localNames.length + paramNames.length = 3 slots, receives 4
      invocation('done', [10, 20, 30, 40])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.entry.arguments).toEqual({
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'string', value: 'done' },
      })
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'arguments',
          message: 'Parameter names do not match positional arguments; arguments not captured',
        },
        {
          expr: 'locals',
          message: 'Variable names do not match positional exit frame; exit frame not captured',
        },
      ])
    })

    it('should fail closed on ENTRY and EXIT conditions instead of falling back to globalObject when names are missing', () => {
      // `name` exists on `window` (`globalObject`), so evaluating against an empty context would
      // silently read `window.name` instead of failing closed.
      addProbe(
        createProbe({
          id: 'entry-cond',
          evaluateAt: 'ENTRY',
          when: { dsl: 'isDefined(name)', json: { isDefined: { ref: 'name' } } },
        })
      )
      addProbe(
        createProbe({
          id: 'exit-cond',
          evaluateAt: 'EXIT',
          when: { dsl: 'isDefined(name)', json: { isDefined: { ref: 'name' } } },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, ['secret'], thisArg)!
      // ENTRY condition probe emitted a budgeted error snapshot and did not enter the handle.
      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
      expect(mockBatchAdd.mock.calls[0][0].debugger.snapshot.probe.id).toBe('entry-cond')
      expect(mockBatchAdd.mock.calls[0][0].debugger.snapshot.captures).toBeUndefined()
      expect(mockBatchAdd.mock.calls[0][0].debugger.snapshot.evaluationErrors).toEqual([
        {
          expr: 'isDefined(name)',
          message: 'Parameter names unavailable; positional arguments not captured',
        },
      ])

      invocation('ret', ['localVal'])
      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
      expect(mockBatchAdd.mock.calls[1][0].debugger.snapshot.probe.id).toBe('exit-cond')
      expect(mockBatchAdd.mock.calls[1][0].debugger.snapshot.captures).toBeUndefined()
      expect(mockBatchAdd.mock.calls[1][0].debugger.snapshot.evaluationErrors).toEqual([
        {
          expr: 'isDefined(name)',
          message: 'Variable names unavailable; positional exit frame not captured',
        },
      ])
    })

    it('should validate paramNames/localNames from network and resolve them atomically from one probe', () => {
      // Probe 1 has malformed string paramNames and valid localNames; Probe 2 has valid paramNames only.
      // Resolver must reject malformed values and never mix Probe 2's paramNames with Probe 1's localNames.
      addProbe(
        createProbe({
          id: 'probe-1',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: 'ab' as unknown as string[],
            localNames: ['staleLocal'],
          },
        })
      )
      addProbe(
        createProbe({
          id: 'probe-2',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a', 'b'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, [1, 2], thisArg)!
      invocation('done', [42])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      // Entry uses Probe 2's valid paramNames; exit does NOT mix in Probe 1's staleLocal.
      expect(snapshot.captures.entry.arguments).toEqual({
        a: { type: 'number', value: '1' },
        b: { type: 'number', value: '2' },
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'string', value: 'done' },
      })
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'locals',
          message: 'Variable names unavailable; positional exit frame not captured',
        },
      ])
    })

    it('should never throw in onEntry when rawArgs is malformed and skip hydration on sampled-out calls', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      let getterCalls = 0
      const throwingArray: unknown[] = []
      Object.defineProperty(throwingArray, 0, {
        enumerable: true,
        get() {
          getterCalls++
          throw new Error('getter exploded')
        },
      })

      // First call enters sampling budget -> getter throws inside `try`, swallowed by onEntry.
      expect(() => onEntry(probes, throwingArray, thisArg)).not.toThrow()
      expect(getterCalls).toBe(1)

      // Immediate second call is sampled out -> rawArgs must not even be read.
      expect(onEntry(probes, throwingArray, thisArg)).toBeUndefined()
      expect(getterCalls).toBe(1)
    })

    it('should merge sparse reassigned param arrays on throw without mutating entry args', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a', 'b'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, [1, 2], thisArg)!
      // eslint-disable-next-line no-sparse-arrays
      invocation.$ddt(new Error('boom'), [, 99])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.entry.arguments).toEqual({
        a: { type: 'number', value: '1' },
        b: { type: 'number', value: '2' },
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '1' },
        b: { type: 'number', value: '99' },
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.throwable.message).toBe('boom')
    })

    it('should fail closed on positional throw arrays when paramNames are missing or overflowed', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, [1], thisArg)!
      invocation.$ddt(new Error('boom'), [10, 20])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.return.arguments).toEqual({
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.throwable.message).toBe('boom')
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'arguments',
          message: 'Parameter names do not match positional arguments; arguments not captured',
        },
      ])
    })

    it('should fail closed on positional exit frames when entry arity already mismatched paramNames', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a', 'b'],
            localNames: ['label'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      // Running function has 3 params (or 0 params), proving probe metadata is stale.
      const invocation = onEntry(probes, [1, 2, 3], thisArg)!
      invocation('ok', ['top-secret-token'])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.entry.arguments).toEqual({
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.arguments).toEqual({
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'string', value: 'ok' },
      })
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'arguments',
          message: 'Parameter names do not match positional arguments; arguments not captured',
        },
        {
          expr: 'locals',
          message: 'Variable names do not match positional exit frame; exit frame not captured',
        },
      ])
    })

    it('should fail closed on exit frame when a 0-param function runs against non-empty paramNames', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a'],
            localNames: ['label'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = onEntry(probes, 0, thisArg)!
      invocation('done', ['secret-local'])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'string', value: 'done' },
      })
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'arguments',
          message: 'Parameter names do not match positional arguments; arguments not captured',
        },
        {
          expr: 'locals',
          message: 'Variable names do not match positional exit frame; exit frame not captured',
        },
      ])
    })

    it('should reject a half-malformed probe when resolving variable names across multiple probes', () => {
      addProbe(
        createProbe({
          id: 'probe-valid',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a'],
            localNames: ['sum'],
          },
        })
      )
      addProbe(
        createProbe({
          id: 'probe-corrupt',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: 'not-an-array' as unknown as string[],
            localNames: ['wrong'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const entry = createProbeEntry(probes)
      const invocation = entry([5], thisArg)!
      invocation(10, [10])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.entry.arguments.a).toEqual({ type: 'number', value: '5' })
      expect(snapshot.captures.return.locals.sum).toEqual({ type: 'number', value: '10' })
      expect(snapshot.captures.return.locals.wrong).toBeUndefined()
    })

    it('should reject all-digit names in probe paramNames and localNames metadata', () => {
      addProbe(
        createProbe({
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['0', 'username'],
            localNames: ['1'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = createProbeEntry(probes)(['hunter2', 'alice'], thisArg)!
      invocation('ok', ['secret-local'])

      const snapshot = mockBatchAdd.mock.lastCall![0].debugger.snapshot
      expect(snapshot.captures.entry.arguments).toEqual({
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.arguments).toEqual({
        this: { type: 'Object', fields: {} },
      })
      expect(snapshot.captures.return.locals).toEqual({
        '@return': { type: 'string', value: 'ok' },
      })
      expect(snapshot.evaluationErrors).toEqual([
        {
          expr: 'arguments',
          message: 'Parameter names unavailable; positional arguments not captured',
        },
        {
          expr: 'locals',
          message: 'Variable names unavailable; positional exit frame not captured',
        },
      ])
    })

    it('should fail closed when active probes for the same function disagree on paramNames or localNames', () => {
      addProbe(
        createProbe({
          id: 'probe-a',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['username', 'password'],
            localNames: ['token'],
          },
        })
      )
      addProbe(
        createProbe({
          id: 'probe-b',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['password', 'username'],
            localNames: ['token'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = createProbeEntry(probes)(['alice', 'hunter2'], thisArg)!
      invocation('ok', ['secret-token'])

      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
      for (const [payload] of mockBatchAdd.mock.calls) {
        const snapshot = payload.debugger.snapshot
        expect(snapshot.captures.entry.arguments).toEqual({
          this: { type: 'Object', fields: {} },
        })
        expect(snapshot.captures.return.arguments).toEqual({
          this: { type: 'Object', fields: {} },
        })
        expect(snapshot.captures.return.locals).toEqual({
          '@return': { type: 'string', value: 'ok' },
        })
        expect(snapshot.evaluationErrors).toEqual([
          {
            expr: 'arguments',
            message: 'Parameter names unavailable; positional arguments not captured',
          },
          {
            expr: 'locals',
            message: 'Variable names unavailable; positional exit frame not captured',
          },
        ])
      }
    })

    it('should fail closed when active probes agree on paramNames but disagree on localNames', () => {
      addProbe(
        createProbe({
          id: 'probe-a',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a'],
            localNames: ['secret'],
          },
        })
      )
      addProbe(
        createProbe({
          id: 'probe-b',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a'],
            localNames: ['label'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = createProbeEntry(probes)([1], thisArg)!
      invocation('ok', ['top-secret'])

      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
      for (const [payload] of mockBatchAdd.mock.calls) {
        const snapshot = payload.debugger.snapshot
        expect(snapshot.captures.entry.arguments).toEqual({
          this: { type: 'Object', fields: {} },
        })
        expect(snapshot.captures.return.locals).toEqual({
          '@return': { type: 'string', value: 'ok' },
        })
        expect(snapshot.evaluationErrors).toEqual([
          {
            expr: 'arguments',
            message: 'Parameter names unavailable; positional arguments not captured',
          },
          {
            expr: 'locals',
            message: 'Variable names unavailable; positional exit frame not captured',
          },
        ])
      }
    })

    it('should resolve a complete pair when one probe has matching paramNames only and another has both', () => {
      addProbe(
        createProbe({
          id: 'probe-complete',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a', 'b'],
            localNames: ['sum'],
          },
        })
      )
      addProbe(
        createProbe({
          id: 'probe-partial',
          where: {
            functionId: DEFAULT_PROBE_FUNCTION_ID,
            typeName: 'test.js',
            methodName: 'testMethod',
            paramNames: ['a', 'b'],
          },
        })
      )

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      const invocation = createProbeEntry(probes)([1, 2], thisArg)!
      invocation(3, [3])

      expect(mockBatchAdd).toHaveBeenCalledTimes(2)
      for (const [payload] of mockBatchAdd.mock.calls) {
        const snapshot = payload.debugger.snapshot
        expect(snapshot.captures.entry.arguments).toEqual({
          a: { type: 'number', value: '1' },
          b: { type: 'number', value: '2' },
          this: { type: 'Object', fields: {} },
        })
        expect(snapshot.captures.return.locals).toEqual({
          '@return': { type: 'number', value: '3' },
          sum: { type: 'number', value: '3' },
        })
        expect(snapshot.evaluationErrors).toBeUndefined()
      }
    })

    it('should gate dynamic templates and captureExpressions against globalObject fallback on hydration failure', () => {
      const originalName = window.name
      window.name = 'LEAKED_WINDOW_NAME'
      try {
        addProbe(
          createProbe({
            captureSnapshot: false,
            evaluateAt: 'EXIT',
            template: 'user={name}',
            segments: [{ str: 'user=' }, { dsl: 'name', json: { ref: 'name' } }],
            captureExpressions: [{ name: 'user', expr: { dsl: 'name', json: { ref: 'name' } } }],
            where: {
              functionId: DEFAULT_PROBE_FUNCTION_ID,
              typeName: 'test.js',
              methodName: 'testMethod',
            },
          })
        )

        const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
        const invocation = onEntry(probes, ['alice'], thisArg)!
        invocation('ok')

        expect(mockBatchAdd).toHaveBeenCalledTimes(1)
        const payload = mockBatchAdd.mock.lastCall![0]
        expect(payload.message).toBe('user={name}')
        expect(payload.message).not.toContain('LEAKED_WINDOW_NAME')
        expect(payload.debugger.snapshot.captures?.return?.captureExpressions).toBeUndefined()
        expect(payload.debugger.snapshot.evaluationErrors).toEqual([
          {
            expr: 'arguments',
            message: 'Parameter names unavailable; positional arguments not captured',
          },
        ])
      } finally {
        window.name = originalName
      }
    })
  })

  describe('error handling', () => {
    it('should handle missing DD_RUM gracefully', () => {
      delete (window as any).DD_RUM

      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      expect(() => {
        const invocation = onEntry(probes, undefined, thisArg)!
        invocation(null)
      }).not.toThrow()

      expect(mockBatchAdd).toHaveBeenCalledTimes(1)
    })

    it('should handle uninitialized debugger transport gracefully', () => {
      resetDebuggerTransport()

      addProbe(createProbe())

      const probes = getProbes(DEFAULT_PROBE_FUNCTION_ID)!
      expect(() => {
        const invocation = onEntry(probes, undefined, thisArg)!
        invocation(null)
      }).not.toThrow()
      expect(warnSpy).toHaveBeenCalledWith(
        'Transport is not initialized. Make sure DD_DEBUGGER.init() has been called.'
      )
    })
  })
})
