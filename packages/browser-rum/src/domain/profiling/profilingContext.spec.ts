import { RumEventType, createHooks } from '@datadog/browser-rum-core'
import { isSafari } from '@datadog/browser-core'
import type { RelativeTime } from '@datadog/js-core/time'
import type { AssembleHookParams } from '@datadog/browser-rum-core/src/domain/hooks'
import { startProfilingContext } from './profilingContext'

const relativeTime: RelativeTime = 1000 as RelativeTime

// Safari does not support the JS Self-Profiling API: skip these suites there.
const describeUnlessSafari = isSafari() ? xdescribe : describe
describeUnlessSafari('Profiling Context', () => {
  it('should add the profiling context to the event attributes only for the right event types', () => {
    const hooks = createHooks()
    const profilingContextManager = startProfilingContext(hooks)

    profilingContextManager.set({ status: 'running' })

    for (const eventType of [RumEventType.VIEW, RumEventType.LONG_TASK, RumEventType.ACTION, RumEventType.VITAL]) {
      const eventAttributes = hooks.assembleEventDefaults.trigger({
        eventType,
        startTime: relativeTime,
      } as AssembleHookParams)

      expect(eventAttributes).toEqual(
        jasmine.objectContaining({
          _dd: {
            profiling: { status: 'running' },
          },
        })
      )
    }

    for (const eventType of [RumEventType.ERROR, RumEventType.RESOURCE]) {
      const eventAttributes = hooks.assembleEventDefaults.trigger({
        eventType,
        startTime: relativeTime,
      } as AssembleHookParams)

      expect(eventAttributes).toBeUndefined()
    }
  })
})
