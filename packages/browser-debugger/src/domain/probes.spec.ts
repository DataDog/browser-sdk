import { beforeEach, describe, expect, it } from 'vitest'
import type { ErrorWithCause } from '@datadog/browser-core'
import { registerCleanupTask } from '@datadog/browser-core/test'
import type { BrowserWindow } from '../entries/main'
import {
  initializeProbe,
  getProbes,
  addProbe,
  removeProbe,
  checkGlobalSnapshotBudget,
  clearProbes,
  enableProbeRegistry,
  resetProbeBudgetConfiguration,
  resetProbeRegistry,
} from './probes'
import { createProbe } from './probe.specHelper'

const DEFAULT_PROBE_FUNCTION_ID = 'test.js;testMethod'

describe('probes', () => {
  beforeEach(() => {
    clearProbes()
    resetProbeBudgetConfiguration()

    registerCleanupTask(() => clearProbes())
  })

  describe('addProbe and getProbes', () => {
    it('should add and retrieve a probe', () => {
      const probe = createProbe()
      addProbe(probe)
      const retrieved = getProbes(DEFAULT_PROBE_FUNCTION_ID)

      expect(retrieved).toEqual([
        expect.objectContaining({
          id: probe.id,
        }),
      ])
      expect(retrieved![0].evaluateTemplate).toBeUndefined()
    })

    it('should register a probe under where.functionId, including anonymous functions', () => {
      addProbe(
        createProbe({
          where: { functionId: 'src/utils.js;<anonymous>@1:11:0', typeName: 'packages/app/src/utils.js' },
        })
      )

      expect(getProbes('src/utils.js;<anonymous>@1:11:0')).toEqual([expect.objectContaining({ id: 'test-probe' })])
    })

    it('should return undefined for non-existent probe', () => {
      const retrieved = getProbes('non-existent')
      expect(retrieved).toBeUndefined()
    })

    it('should not register a probe when initialization throws', () => {
      const probe = createProbe({
        when: {
          dsl: 'invalid',
          json: { invalidOp: 'bad' } as any,
        },
      })

      expect(() => addProbe(probe)).toThrow()
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()
    })
  })

  describe('removeProbe', () => {
    it('should remove a probe', () => {
      const probe = createProbe()
      addProbe(probe)
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeDefined()

      removeProbe(probe.id)
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()
    })

    it('should handle removing probe with static template without errors', () => {
      const probe = createProbe()
      addProbe(probe)

      // Should not throw when removing probe with static template
      expect(() => removeProbe(probe.id)).not.toThrow()
    })

    it('should remove the exact initialized probe instance when passed a probe', () => {
      addProbe(createProbe())

      const initializedProbe = getProbes(DEFAULT_PROBE_FUNCTION_ID)![0]
      removeProbe(initializedProbe)

      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()
    })

    it('should not remove a replacement probe when passed a stale probe instance', () => {
      const probe = createProbe()
      addProbe(probe)

      const staleInitializedProbe = getProbes(DEFAULT_PROBE_FUNCTION_ID)![0]
      removeProbe(probe.id)
      addProbe(createProbe({ version: 1 }))

      expect(() => removeProbe(staleInitializedProbe)).not.toThrow()
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toEqual([expect.objectContaining({ version: 1 })])
    })

    it('should not throw when passed a stale probe instance that is no longer registered', () => {
      const probe = createProbe()
      addProbe(probe)

      const initializedProbe = getProbes(DEFAULT_PROBE_FUNCTION_ID)![0]
      removeProbe(probe.id)

      expect(() => removeProbe(initializedProbe)).not.toThrow()
      expect(getProbes(DEFAULT_PROBE_FUNCTION_ID)).toBeUndefined()
    })
  })

  describe('initializeProbe', () => {
    it('should initialize probe with static template', () => {
      const probe = createProbe()

      initializeProbe(probe)

      expect(probe).toEqual(
        expect.objectContaining({
          template: 'Test message',
          msBetweenSampling: expect.any(Number),
          lastCaptureMs: -Infinity,
        })
      )
      expect(probe.evaluateTemplate).toBeUndefined()
    })

    it('should initialize probe with dynamic template', () => {
      const probe = createProbe({
        template: 'Value: {x}',
        segments: [{ str: 'Value: ' }, { dsl: 'x', json: { ref: 'x' } }],
      })

      initializeProbe(probe)

      expect(probe).toEqual(
        expect.objectContaining({
          template: 'Value: {x}',
          evaluateTemplate: expect.any(Function),
        })
      )
      expect(probe.segments).toBeUndefined() // Should be deleted after initialization
    })

    it('should compile condition when present', () => {
      const probe = createProbe({
        when: {
          dsl: 'x > 5',
          json: { gt: [{ ref: 'x' }, 5] },
        },
      })

      initializeProbe(probe)

      expect(probe.condition).toEqual(expect.any(Function))
      expect(probe.condition!({ x: 10 })).toBe(true)
    })

    it('should throw when condition compilation fails', () => {
      const probe = createProbe({
        when: {
          dsl: 'invalid',
          json: { invalidOp: 'bad' } as any,
        },
      })

      let error: unknown
      try {
        initializeProbe(probe)
      } catch (err) {
        error = err
      }

      expect(error).toEqual(expect.any(Error))
      expect((error as Error).message).toContain('Cannot compile condition')
      expect((error as ErrorWithCause).cause).toEqual(expect.any(TypeError))
    })

    it('should calculate msBetweenSampling for snapshot probes', () => {
      const probe = createProbe({
        sampling: { snapshotsPerSecond: 10 },
      })

      initializeProbe(probe)

      expect(probe.msBetweenSampling).toBe(100) // 1000ms / 10 = 100ms
    })

    it('should use default sampling rate for snapshot probes without explicit rate', () => {
      const probe = createProbe({
        sampling: undefined,
      })

      initializeProbe(probe)

      expect(probe.msBetweenSampling).toBe(1000) // 1 snapshot per second by default
    })

    it('should use high default sampling rate for non-snapshot probes', () => {
      const probe = createProbe({
        captureSnapshot: false,
        sampling: undefined,
      })

      initializeProbe(probe)

      expect(probe.msBetweenSampling).toBeLessThan(1) // 5000 per second = 0.2ms
    })

    it('should evaluate dynamic template', () => {
      const probe = createProbe({
        template: '{x}',
        segments: [{ dsl: 'x', json: { ref: 'x' } }],
      })

      initializeProbe(probe)

      expect(probe.evaluateTemplate!({ x: 1 })).toEqual(['1'])
      expect(probe.evaluateTemplate!({ x: 2 })).toEqual(['2'])
    })

    it('should compile capture expressions with per-expression limits', () => {
      const probe = createProbe({
        captureSnapshot: false,
        capture: { maxReferenceDepth: 3, maxCollectionSize: 4, maxFieldCount: 5, maxLength: 6 },
        captureExpressions: [
          { name: 'arg', expr: { dsl: 'arg', json: { ref: 'arg' } } },
          {
            name: 'obj.value',
            expr: { dsl: 'obj.value', json: { getmember: [{ ref: 'obj' }, 'value'] } },
            capture: { maxReferenceDepth: 1, maxLength: 2 },
          },
        ],
      })

      initializeProbe(probe)

      const compiledCaptureExpressions = probe.compiledCaptureExpressions!
      expect(compiledCaptureExpressions).toEqual([
        {
          name: 'arg',
          evaluate: expect.any(Function),
          capture: { maxReferenceDepth: 3, maxCollectionSize: 4, maxFieldCount: 5, maxLength: 6 },
        },
        {
          name: 'obj.value',
          evaluate: expect.any(Function),
          capture: { maxReferenceDepth: 1, maxCollectionSize: 4, maxFieldCount: 5, maxLength: 2 },
        },
      ])
      expect(compiledCaptureExpressions[0].evaluate({ arg: 1 })).toBe(1)
      expect(compiledCaptureExpressions[1].evaluate({ obj: { value: 2 } })).toBe(2)
      expect(probe.captureExpressions).toBeUndefined()
    })

    it('should not compile capture expressions when the array is empty', () => {
      const probe = createProbe({ captureSnapshot: false, captureExpressions: [] })

      initializeProbe(probe)

      expect(probe.compiledCaptureExpressions).toBeUndefined()
    })

    it('should throw when capture expression compilation fails', () => {
      const probe = createProbe({
        captureSnapshot: false,
        captureExpressions: [
          {
            name: 'invalid expr',
            expr: { dsl: 'not a valid identifier!', json: { ref: 'not a valid identifier!' } },
          },
        ],
      })

      let error: unknown
      try {
        initializeProbe(probe)
      } catch (err) {
        error = err
      }

      expect(error).toEqual(expect.any(Error))
      expect((error as Error).message).toContain('Cannot compile capture expression: invalid expr')
      expect((error as ErrorWithCause).cause).toEqual(expect.any(SyntaxError))
    })

    it('should not compile capture expressions when snapshot capture is enabled', () => {
      const probe = createProbe({
        captureSnapshot: true,
        captureExpressions: [{ name: 'arg', expr: { dsl: 'arg', json: { ref: 'arg' } } }],
      })

      initializeProbe(probe)

      expect(probe.compiledCaptureExpressions).toBeUndefined()
    })
  })

  describe('clearProbes', () => {
    it('should clear all probes', () => {
      addProbe(createProbe({ where: { functionId: 'test.js;clear1' } }))
      addProbe(createProbe({ where: { functionId: 'test.js;clear2' } }))

      clearProbes()

      expect(getProbes('test.js;clear1')).toBeUndefined()
      expect(getProbes('test.js;clear2')).toBeUndefined()
    })
  })

  describe('enableProbeRegistry', () => {
    beforeEach(() => {
      registerCleanupTask(() => resetProbeRegistry())
    })

    it('should keep globalThis.$dd1 undefined when no probes are active', () => {
      enableProbeRegistry(() => () => undefined)

      expect((window as BrowserWindow).$dd1).toBeUndefined()
      expect('$dd1' in window).toBe(true)
    })

    it('should publish entry functions on globalThis.$dd1 when probes are active and toggle back to undefined when removed', () => {
      const seenProbes: string[][] = []
      enableProbeRegistry((probes) => {
        const ids = probes.map((p) => p.id)
        seenProbes.push(ids)
        return () => undefined
      })

      addProbe(createProbe({ id: 'probe-1', where: { functionId: 'fnA123456789' } }))
      expect((window as BrowserWindow).$dd1?.fnA123456789).toEqual(expect.any(Function))
      expect(seenProbes).toEqual([['probe-1']])

      // Adding a second probe on the same function updates the entry function without mutating prior arrays
      const firstEntry = (window as BrowserWindow).$dd1!.fnA123456789
      addProbe(createProbe({ id: 'probe-2', where: { functionId: 'fnA123456789' } }))
      expect((window as BrowserWindow).$dd1?.fnA123456789).not.toBe(firstEntry)
      expect(seenProbes).toEqual([['probe-1'], ['probe-1', 'probe-2']])

      // Removing one probe keeps $dd1 active with the remaining probe
      removeProbe('probe-1')
      expect((window as BrowserWindow).$dd1?.fnA123456789).toEqual(expect.any(Function))
      expect(seenProbes).toEqual([['probe-1'], ['probe-1', 'probe-2'], ['probe-2']])

      // Removing the last probe toggles $dd1 back to undefined without deleting the property
      removeProbe('probe-2')
      expect((window as BrowserWindow).$dd1).toBeUndefined()
      expect('$dd1' in window).toBe(true)
    })

    it('should rebuild globalThis.$dd1 as a fresh object when one of multiple probed functions is removed', () => {
      enableProbeRegistry(() => () => undefined)

      addProbe(createProbe({ id: 'probe-1', where: { functionId: 'fnA123456789' } }))
      addProbe(createProbe({ id: 'probe-2', where: { functionId: 'fnB123456789' } }))
      const registryBefore = (window as BrowserWindow).$dd1

      removeProbe('probe-1')

      expect((window as BrowserWindow).$dd1).toBeDefined()
      expect((window as BrowserWindow).$dd1).not.toBe(registryBefore)
      expect((window as BrowserWindow).$dd1?.fnA123456789).toBeUndefined()
      expect((window as BrowserWindow).$dd1?.fnB123456789).toEqual(expect.any(Function))
    })

    it('should toggle globalThis.$dd1 back to undefined on clearProbes without deleting the property', () => {
      enableProbeRegistry(() => () => undefined)
      addProbe(createProbe({ id: 'probe-1', where: { functionId: 'fnA123456789' } }))
      expect((window as BrowserWindow).$dd1).toBeDefined()

      clearProbes()
      expect((window as BrowserWindow).$dd1).toBeUndefined()
      expect('$dd1' in window).toBe(true)
    })

    it('should publish probes that were registered before enableProbeRegistry was called', () => {
      addProbe(createProbe({ id: 'probe-pre', where: { functionId: 'fnPre1234567' } }))
      expect((window as BrowserWindow).$dd1).toBeUndefined()

      enableProbeRegistry(() => () => undefined)
      expect((window as BrowserWindow).$dd1?.fnPre1234567).toEqual(expect.any(Function))
    })
  })

  describe('checkGlobalSnapshotBudget', () => {
    it('should allow non-snapshot probes without limit', () => {
      for (let i = 0; i < 100; i++) {
        expect(checkGlobalSnapshotBudget(Date.now(), false)).toBe(true)
      }
    })

    it('should allow snapshots within global budget', () => {
      const now = Date.now()
      for (let i = 0; i < 25; i++) {
        expect(checkGlobalSnapshotBudget(now + i, true)).toBe(true)
      }
    })

    it('should reject snapshots beyond global budget', () => {
      const now = Date.now()
      // Use up the budget
      for (let i = 0; i < 25; i++) {
        checkGlobalSnapshotBudget(now + i, true)
      }

      // Next one should be rejected
      expect(checkGlobalSnapshotBudget(now + 26, true)).toBe(false)
    })

    it('should reset budget after time window', () => {
      const now = Date.now()

      // Use up the budget
      for (let i = 0; i < 25; i++) {
        checkGlobalSnapshotBudget(now + i, true)
      }

      // Should be rejected
      expect(checkGlobalSnapshotBudget(now + 100, true)).toBe(false)

      // After 1 second, should allow again
      expect(checkGlobalSnapshotBudget(now + 1100, true)).toBe(true)
    })

    it('should track budget correctly across time windows', () => {
      const baseTime = Date.now()

      // First window - use 20 snapshots
      for (let i = 0; i < 20; i++) {
        expect(checkGlobalSnapshotBudget(baseTime + i, true)).toBe(true)
      }

      // Still within same window - 5 more should work
      for (let i = 0; i < 5; i++) {
        expect(checkGlobalSnapshotBudget(baseTime + 500 + i, true)).toBe(true)
      }

      // Now at limit
      expect(checkGlobalSnapshotBudget(baseTime + 600, true)).toBe(false)

      // New window
      expect(checkGlobalSnapshotBudget(baseTime + 1500, true)).toBe(true)
    })
  })
})
