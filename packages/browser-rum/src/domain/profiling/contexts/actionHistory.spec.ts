import { beforeEach, describe, expect, it } from 'vitest'
import { type Duration, relativeToClocks, type RelativeTime } from '@datadog/js-core/time'
import { LifeCycle, LifeCycleEventType, RumEventType } from '@datadog/browser-rum-core'
import { createRawRumEvent } from '@datadog/browser-rum-core/test'
import { createActionHistory } from './actionHistory'

describe('actionHistory', () => {
  let lifeCycle: LifeCycle

  beforeEach(() => {
    lifeCycle = new LifeCycle()
  })

  const fakeDomainContext = {
    performanceEntry: {} as PerformanceEntry,
  }

  describe('createActionHistory', () => {
    it('should create a history', () => {
      const history = createActionHistory(lifeCycle)
      expect(history).toBeDefined()
    })

    it('should add action information to history when RAW_RUM_EVENT_ASSEMBLED is triggered with action event', () => {
      const history = createActionHistory(lifeCycle)
      const startClocks = relativeToClocks(10 as RelativeTime)

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          action: {
            id: 'action-123',
            duration: 20 as Duration,
          },
        }),
        startClocks,
        duration: 20 as Duration,
        domainContext: fakeDomainContext,
      })

      expect(history.findAll(5 as RelativeTime, 30 as RelativeTime)).toEqual([
        {
          id: 'action-123',
          label: '',
          startClocks,
          duration: 20 as Duration,
        },
      ])
    })

    it('should store a duration of 0 for instant actions that have no duration', () => {
      const history = createActionHistory(lifeCycle)
      const startClocks = relativeToClocks(10 as RelativeTime)

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          action: {
            id: 'instant-action',
          },
        }),
        startClocks,
        duration: undefined,
        domainContext: fakeDomainContext,
      })

      expect(history.findAll(5 as RelativeTime, 30 as RelativeTime)).toEqual([
        {
          id: 'instant-action',
          label: '',
          startClocks,
          duration: 0 as Duration,
        },
      ])
    })

    it('should not add events to history for non-action events', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.VIEW, {
          view: {
            id: 'view-123',
          },
        }),
        startClocks: relativeToClocks(50 as RelativeTime),
        duration: 10 as Duration,
        domainContext: { location: window.location },
      })

      expect(history.findAll(40 as RelativeTime, 30 as RelativeTime)).toEqual([])
    })

    it('should store multiple action IDs with their time ranges', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          action: {
            id: 'action-1',
            duration: 20 as Duration,
          },
        }),
        startClocks: relativeToClocks(10 as RelativeTime),
        duration: 20 as Duration,
        domainContext: fakeDomainContext,
      })

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          action: {
            id: 'action-2',
            duration: 30 as Duration,
          },
        }),
        startClocks: relativeToClocks(50 as RelativeTime),
        duration: 30 as Duration,
        domainContext: fakeDomainContext,
      })

      expect(history.findAll(5 as RelativeTime, 30 as RelativeTime).map((action) => action.id)).toEqual(['action-1'])
      expect(history.findAll(45 as RelativeTime, 40 as RelativeTime).map((action) => action.id)).toEqual(['action-2'])
      expect(history.findAll(0 as RelativeTime, 100 as RelativeTime).map((action) => action.id)).toEqual([
        'action-2',
        'action-1',
      ])
    })

    it('should handle overlapping action time ranges', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          action: {
            id: 'action-1',
            duration: 40 as Duration,
          },
        }),
        startClocks: relativeToClocks(10 as RelativeTime),
        duration: 40 as Duration,
        domainContext: fakeDomainContext,
      })

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          action: {
            id: 'action-2',
            duration: 40 as Duration,
          },
        }),
        startClocks: relativeToClocks(30 as RelativeTime),
        duration: 40 as Duration,
        domainContext: fakeDomainContext,
      })

      expect(history.findAll(35 as RelativeTime, 20 as RelativeTime).map((action) => action.id)).toEqual([
        'action-2',
        'action-1',
      ])
    })

    it('should not keep any action open, so it does not match the following profiles', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, { action: { id: 'action-1' } }),
        startClocks: relativeToClocks(10 as RelativeTime),
        duration: 20 as Duration,
        domainContext: fakeDomainContext,
      })
      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, { action: { id: 'instant-action' } }),
        startClocks: relativeToClocks(40 as RelativeTime),
        duration: undefined,
        domainContext: fakeDomainContext,
      })

      expect(history.findAll(100 as RelativeTime, 60 as Duration)).toEqual([])
    })

    it('should not store actions that were not sent', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, { action: { id: 'dropped-action' } }),
        startClocks: relativeToClocks(10 as RelativeTime),
        duration: 20 as Duration,
        domainContext: fakeDomainContext,
      })

      expect(history.findAll(0 as RelativeTime, 60 as Duration)).toEqual([])
    })
  })
})
