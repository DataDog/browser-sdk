import { describe, expect, it, vi } from 'vitest'
import { deepClone } from '@datadog/js-core/util'
import { clocksNow, clocksOrigin } from '@datadog/js-core/time'
import type { Duration } from '@datadog/js-core/time'
import {
  LifeCycle,
  LifeCycleEventType,
  RumEventType,
  RumPerformanceEntryType,
  VitalType,
} from '@datadog/browser-rum-core'
import { mockClock } from '@datadog/browser-core/test'
import type { ActiveEvent } from '@datadog/browser-rum-core'
import {
  createRawRumEvent,
  mockActiveEvents,
  mockRumConfiguration,
  mockViewHistory,
} from '../../../../browser-rum-core/test'
import { mockedTrace } from './test-utils/mockedTrace'
import { createProfileAssembly } from './profileAssembly'
import type { ProfilingPayload } from './types'

describe('createProfileAssembly', () => {
  function setupAssembly(activeEvents: { actions?: ActiveEvent[]; vitals?: ActiveEvent[] } = {}) {
    const emitPayload = vi.fn<(payload: ProfilingPayload) => void>()
    const lifeCycle = new LifeCycle()
    const assembly = createProfileAssembly(
      mockRumConfiguration({ applicationId: 'application-id' }),
      lifeCycle,
      mockViewHistory({ id: 'view-id', name: 'Home', startClocks: clocksNow() }),
      mockActiveEvents(activeEvents),
      { sampleIntervalMs: 10, collectIntervalMs: 60000, minProfileDurationMs: 100 },
      emitPayload
    )
    return { assembly, emitPayload, lifeCycle }
  }

  it('enriches the trace and builds the profile event without mutating the input', () => {
    const clock = mockClock()
    const { assembly, emitPayload, lifeCycle } = setupAssembly()
    const trace = deepClone(mockedTrace)
    const startClocks = clocksNow()
    const duration = 50 as Duration
    for (const rawRumEvent of [
      createRawRumEvent(RumEventType.LONG_TASK, { long_task: { id: 'long-task-id' } }),
      createRawRumEvent(RumEventType.ACTION, { action: { id: 'action-id' } }),
      createRawRumEvent(RumEventType.VITAL, { vital: { id: 'vital-id', name: 'Checkout' } }),
    ]) {
      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent,
        startClocks,
        duration,
        domainContext: { performanceEntry: {} as PerformanceEntry },
      })
    }
    clock.tick(100)

    assembly.assemble(trace, startClocks, clocksNow(), 'session-id')

    expect(emitPayload.mock.calls.length).toBe(1)
    const payload = emitPayload.mock.lastCall![0]
    expect(payload.trace).toEqual(
      expect.objectContaining({
        startClocks,
        endClocks: clocksNow(),
        clocksOrigin: clocksOrigin(),
        sampleInterval: 10,
        views: [{ viewId: 'view-id', viewName: 'Home', startClocks }],
        longTasks: [{ id: 'long-task-id', startClocks, duration, entryType: RumPerformanceEntryType.LONG_TASK }],
        actions: [{ id: 'action-id', label: '', startClocks, duration }],
        vitals: [{ id: 'vital-id', label: 'Checkout', startClocks, duration }],
      })
    )
    expect(payload.trace.samples).toEqual(trace.samples)
    expect(payload.profile).toEqual(
      expect.objectContaining({
        application: { id: 'application-id' },
        session: { id: 'session-id' },
        view: { id: ['view-id'], name: ['Home'] },
        long_task: { id: ['long-task-id'] },
        action: { id: ['action-id'], label: [] },
        vital: { id: ['vital-id'], label: ['Checkout'] },
        start: new Date(startClocks.timeStamp).toISOString(),
        end: new Date(clocksNow().timeStamp).toISOString(),
      })
    )
    expect(trace).toEqual(mockedTrace)
  })

  it('discards short profiles without long tasks', () => {
    const clock = mockClock()
    const { assembly, emitPayload } = setupAssembly()
    const startClocks = clocksNow()
    clock.tick(99)

    assembly.assemble(deepClone(mockedTrace), startClocks, clocksNow(), 'session-id')

    expect(emitPayload).not.toHaveBeenCalled()
  })

  describe('active actions and vitals', () => {
    it('includes the actions and vitals still running when the profile ends', () => {
      const clock = mockClock()
      const startClocks = clocksNow()
      clock.tick(10)
      const runningStartClocks = clocksNow()
      const { assembly, emitPayload } = setupAssembly({
        actions: [{ id: 'running-action', startClocks: runningStartClocks, data: { name: 'checkout' } }],
        vitals: [{ id: 'running-vital', startClocks: runningStartClocks, data: { name: 'Checkout' } }],
      })
      clock.tick(100)

      assembly.assemble(deepClone(mockedTrace), startClocks, clocksNow(), 'session-id')

      const payload = emitPayload.mock.lastCall![0]
      expect(payload.trace.actions).toEqual([{ id: 'running-action', label: '', startClocks: runningStartClocks }])
      expect(payload.trace.vitals).toEqual([
        { id: 'running-vital', label: 'Checkout', startClocks: runningStartClocks },
      ])
      expect(payload.profile.action).toEqual({ id: ['running-action'], label: [] })
      expect(payload.profile.vital).toEqual({ id: ['running-vital'], label: ['Checkout'] })
    })

    it('ignores the events started after the profile ended', () => {
      const clock = mockClock()
      const startClocks = clocksNow()
      clock.tick(100)
      const endClocks = clocksNow()
      clock.tick(10)
      const { assembly, emitPayload } = setupAssembly({
        actions: [{ id: 'later-action', startClocks: clocksNow(), data: { name: 'checkout' } }],
      })

      assembly.assemble(deepClone(mockedTrace), startClocks, endClocks, 'session-id')

      expect(emitPayload.mock.lastCall![0].trace.actions).toEqual([])
    })

    it('uses the active context captured when the profile ended', () => {
      const clock = mockClock()
      const startClocks = clocksNow()
      const activeActions: ActiveEvent[] = [{ id: 'running-action', startClocks, data: { name: 'checkout' } }]
      const { assembly, emitPayload } = setupAssembly({ actions: activeActions })
      clock.tick(100)
      const endClocks = clocksNow()
      const activeContext = assembly.captureActiveContext(endClocks)

      // e.g. the session is renewed while waiting for the trace: the tracker drops its actions
      activeActions.length = 0
      assembly.assemble(deepClone(mockedTrace), startClocks, endClocks, 'session-id', activeContext)

      expect(emitPayload.mock.lastCall![0].trace.actions!.map(({ id }) => id)).toEqual(['running-action'])
    })

    it('keeps the completed entry when an active event completes before the assembly', () => {
      const clock = mockClock()
      const startClocks = clocksNow()
      const { assembly, emitPayload, lifeCycle } = setupAssembly({
        actions: [{ id: 'action-id', startClocks, data: { name: 'checkout' } }],
      })
      clock.tick(100)
      const endClocks = clocksNow()
      const activeContext = assembly.captureActiveContext(endClocks)
      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, { action: { id: 'action-id' } }),
        startClocks,
        duration: 50 as Duration,
        domainContext: { performanceEntry: {} as PerformanceEntry },
      })

      assembly.assemble(deepClone(mockedTrace), startClocks, endClocks, 'session-id', activeContext)

      expect(emitPayload.mock.lastCall![0].trace.actions).toEqual([
        { id: 'action-id', label: '', startClocks, duration: 50 as Duration },
      ])
    })

    it('keeps a running operation captured before SESSION_RENEWED and drops it from the next session', () => {
      const clock = mockClock()
      const startClocks = clocksNow()
      const { assembly, emitPayload, lifeCycle } = setupAssembly()

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.VITAL, {
          vital: { id: 'op-start', type: VitalType.OPERATION_STEP, name: 'checkout', step_type: 'start' },
        }),
        startClocks,
        duration: undefined,
        domainContext: { performanceEntry: {} as PerformanceEntry },
      })

      clock.tick(100)
      const endClocks = clocksNow()
      const activeContext = assembly.captureActiveContext(endClocks)

      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

      assembly.assemble(deepClone(mockedTrace), startClocks, endClocks, 'session-1', activeContext)
      expect(emitPayload.mock.lastCall![0].trace.vitals).toEqual([{ id: 'op-start', label: 'checkout', startClocks }])

      const nextStartClocks = clocksNow()
      clock.tick(100)
      assembly.assemble(deepClone(mockedTrace), nextStartClocks, clocksNow(), 'session-2')
      expect(emitPayload.mock.lastCall![0].trace.vitals).toEqual([])
    })
  })
})
