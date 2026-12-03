import { deepClone } from '@datadog/js-core/util'
import { clocksNow, clocksOrigin } from '@datadog/js-core/time'
import type { Duration, RelativeTime, TimeStamp } from '@datadog/js-core/time'
import { LifeCycle, LifeCycleEventType, RumEventType, RumPerformanceEntryType } from '@datadog/browser-rum-core'
import { mockClock } from '@datadog/browser-core/test'
import { createRawRumEvent, mockRumConfiguration, mockViewHistory } from '../../../../browser-rum-core/test'
import { mockedTrace } from './test-utils/mockedTrace'
import { createProfileAssembly } from './profileAssembly'
import type { ProfilingPayload } from './types'

describe('createProfileAssembly', () => {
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

  describe('assembleWorker', () => {
    it('normalizes worker timestamps onto page clocksOrigin, keeps RUM context untouched, omits longTasks, and resolves debugIds', () => {
      const clock = mockClock()
      const viewStartClocks = clocksNow()
      const { assembly, emitPayload, lifeCycle } = setupAssembly('main-uuid-99')

      // Worker is spawned 5000ms after page navigation start
      clock.tick(5000)
      const workerTimeOrigin = clocksNow().timeStamp
      clock.tick(10)
      const eventStartClocks = clocksNow()
      const duration = 20 as Duration

      for (const rawRumEvent of [
        createRawRumEvent(RumEventType.LONG_TASK, { long_task: { id: 'main-long-task-id' } }),
        createRawRumEvent(RumEventType.ACTION, { action: { id: 'action-id' } }),
        createRawRumEvent(RumEventType.VITAL, { vital: { id: 'vital-id', name: 'Compute' } }),
      ]) {
        lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, {
          rawRumEvent,
          startClocks: eventStartClocks,
          duration,
          domainContext: { performanceEntry: {} as PerformanceEntry },
        })
      }

      const workerStartClocks = { relative: 10 as RelativeTime, timeStamp: eventStartClocks.timeStamp }
      clock.tick(25) // Well below main-thread minProfileDurationMs (100ms)
      const workerEndClocks = {
        relative: 35 as RelativeTime,
        timeStamp: (eventStartClocks.timeStamp + 25) as TimeStamp,
      }

      const workerUrl = 'https://example.com/worker.js'
      const rawSamples = [
        { timestamp: 10, stackId: 0 },
        { timestamp: 20, stackId: 1 },
      ]
      const trace = { ...deepClone(mockedTrace), resources: [workerUrl], samples: deepClone(rawSamples) }

      assembly.assembleWorker({
        trace,
        startClocks: workerStartClocks,
        endClocks: workerEndClocks,
        timeOrigin: workerTimeOrigin,
        sampleInterval: 16,
        sessionId: 'session-id',
        workerId: 'worker-uuid-1',
        parentThreadId: 'main-uuid-99',
        workerName: 'compute',
        sourceCodeContext: {
          [`Error: ctx\n    at work (${workerUrl}:1:1)`]: { ddDebugId: 'worker-debug-1' },
        },
      })

      expect(emitPayload.calls.count()).toBe(1)
      const payload = emitPayload.calls.mostRecent().args[0]

      const workerOriginOffset = workerTimeOrigin - clocksOrigin().timeStamp
      expect(payload.trace.clocksOrigin).toEqual(clocksOrigin())
      expect(payload.trace.startClocks).toEqual({
        relative: (workerOriginOffset + 10) as RelativeTime,
        timeStamp: eventStartClocks.timeStamp,
      })
      expect(payload.trace.endClocks).toEqual({
        relative: (workerOriginOffset + 35) as RelativeTime,
        timeStamp: workerEndClocks.timeStamp,
      })
      expect(payload.trace.samples).toEqual([
        { timestamp: workerOriginOffset + 10, stackId: 0 },
        { timestamp: workerOriginOffset + 20, stackId: 1 },
      ])
      // Input trace samples must not be mutated
      expect(trace.samples).toEqual(rawSamples)

      expect(payload.trace.sampleInterval).toBe(16)
      expect(payload.trace.longTasks).toEqual([])
      expect(payload.trace.views).toEqual([{ viewId: 'view-id', viewName: 'Home', startClocks: viewStartClocks }])
      expect(payload.trace.actions).toEqual([{ id: 'action-id', label: '', startClocks: eventStartClocks, duration }])
      expect(payload.trace.vitals).toEqual([
        { id: 'vital-id', label: 'Compute', startClocks: eventStartClocks, duration },
      ])
      expect(payload.trace.debugIds).toEqual([{ resourceId: 0, debugId: 'worker-debug-1' }])

      expect(payload.profile.long_task).toBeUndefined()
      expect(payload.profile.view).toEqual({ id: ['view-id'], name: ['Home'] })
      const tags = payload.profile.tags_profiler.split(',')
      expect(tags).toContain('thread_type:worker')
      expect(tags).toContain('thread_id:worker-uuid-1')
      expect(tags).toContain('main_thread_id:main-uuid-99')
      expect(tags).toContain('parent_thread_id:main-uuid-99')
      expect(tags).toContain('worker_name:compute')
    })
  })
})
