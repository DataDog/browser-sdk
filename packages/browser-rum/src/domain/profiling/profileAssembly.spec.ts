import { deepClone } from '@datadog/js-core/util'
import { isSafari } from '@datadog/browser-core'
import { clocksNow, clocksOrigin } from '@datadog/js-core/time'
import type { Duration } from '@datadog/js-core/time'
import { LifeCycle, LifeCycleEventType, RumEventType, RumPerformanceEntryType } from '@datadog/browser-rum-core'
import { mockClock } from '@datadog/browser-core/test'
import { createRawRumEvent, mockRumConfiguration, mockViewHistory } from '../../../../browser-rum-core/test'
import { mockedTrace } from './test-utils/mockedTrace'
import { createProfileAssembly } from './profileAssembly'
import type { ProfilingPayload } from './types'

// Safari does not support the JS Self-Profiling API: skip these suites there.
const describeUnlessSafari = isSafari() ? xdescribe : describe
describeUnlessSafari('createProfileAssembly', () => {
  function setupAssembly(mainThreadId = 'main-thread-1') {
    const emitPayload = jasmine.createSpy<(payload: ProfilingPayload) => void>('emitPayload')
    const lifeCycle = new LifeCycle()
    const assembly = createProfileAssembly(
      mockRumConfiguration({ applicationId: 'application-id' }),
      lifeCycle,
      mockViewHistory({ id: 'view-id', name: 'Home', startClocks: clocksNow() }),
      { sampleIntervalMs: 10, collectIntervalMs: 60000, minProfileDurationMs: 100 },
      emitPayload,
      mainThreadId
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
      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, {
        rawRumEvent,
        startClocks,
        duration,
        domainContext: { performanceEntry: {} as PerformanceEntry },
      })
    }
    clock.tick(100)

    assembly.assemble(trace, startClocks, clocksNow(), 'session-id')

    expect(emitPayload.calls.count()).toBe(1)
    const payload = emitPayload.calls.mostRecent().args[0]
    expect(payload.trace).toEqual(
      jasmine.objectContaining({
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
      jasmine.objectContaining({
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

  it('adds main thread correlation tags to main-thread profiles', () => {
    const clock = mockClock()
    const { assembly, emitPayload } = setupAssembly('main-uuid-42')
    const startClocks = clocksNow()
    clock.tick(100)

    assembly.assemble(deepClone(mockedTrace), startClocks, clocksNow(), 'session-id')

    const tags = emitPayload.calls.mostRecent().args[0].profile.tags_profiler.split(',')
    expect(tags).toContain('thread_type:main')
    expect(tags).toContain('thread_id:main-uuid-42')
    expect(tags).toContain('main_thread_id:main-uuid-42')
  })

  describe('emitExtensionTrace', () => {
    it('emits short extension profiles with no minimum duration, omits longTasks, and attaches RUM views/actions/vitals, debugIds, and extraTags', () => {
      const clock = mockClock()
      const viewStartClocks = clocksNow()
      const { assembly, emitPayload, lifeCycle } = setupAssembly('main-uuid-99')

      clock.tick(100)
      const startClocks = clocksNow()
      const duration = 20 as Duration

      for (const rawRumEvent of [
        createRawRumEvent(RumEventType.LONG_TASK, { long_task: { id: 'main-long-task-id' } }),
        createRawRumEvent(RumEventType.ACTION, { action: { id: 'action-id' } }),
        createRawRumEvent(RumEventType.VITAL, { vital: { id: 'vital-id', name: 'Compute' } }),
      ]) {
        lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, {
          rawRumEvent,
          startClocks,
          duration,
          domainContext: { performanceEntry: {} as PerformanceEntry },
        })
      }

      clock.tick(25) // Well below main-thread minProfileDurationMs (100ms)
      const endClocks = clocksNow()

      assembly.emitExtensionTrace({
        trace: deepClone(mockedTrace),
        startClocks,
        endClocks,
        sampleInterval: 16,
        sessionId: 'session-id',
        debugIds: [{ resourceId: 0, debugId: 'worker-debug-1' }],
        extraTags: ['thread_type:worker', 'thread_id:worker-1', 'main_thread_id:main-uuid-99'],
      })

      expect(emitPayload.calls.count()).toBe(1)
      const payload = emitPayload.calls.mostRecent().args[0]

      expect(payload.trace.clocksOrigin).toEqual(clocksOrigin())
      expect(payload.trace.startClocks).toEqual(startClocks)
      expect(payload.trace.endClocks).toEqual(endClocks)
      expect(payload.trace.sampleInterval).toBe(16)
      expect(payload.trace.longTasks).toEqual([])
      expect(payload.trace.views).toEqual([{ viewId: 'view-id', viewName: 'Home', startClocks: viewStartClocks }])
      expect(payload.trace.actions).toEqual([{ id: 'action-id', label: '', startClocks, duration }])
      expect(payload.trace.vitals).toEqual([{ id: 'vital-id', label: 'Compute', startClocks, duration }])
      expect(payload.trace.debugIds).toEqual([{ resourceId: 0, debugId: 'worker-debug-1' }])
      expect(payload.profile.long_task).toBeUndefined()
      expect(payload.profile.view).toEqual({ id: ['view-id'], name: ['Home'] })

      const tags = payload.profile.tags_profiler.split(',')
      expect(tags).toContain('thread_type:worker')
      expect(tags).toContain('thread_id:worker-1')
      expect(tags).toContain('main_thread_id:main-uuid-99')
    })
  })
})
