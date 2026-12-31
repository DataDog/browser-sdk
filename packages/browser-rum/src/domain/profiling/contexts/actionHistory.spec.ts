import { beforeEach, describe, expect, it } from 'vitest'
import { noop } from '@datadog/js-core/util'
import {
  addDuration,
  clocksNow,
  type Duration,
  relativeNow,
  relativeToClocks,
  type RelativeTime,
} from '@datadog/js-core/time'
import { mockClock } from '@datadog/browser-core/test'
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

    it('should add a action to the history with duration 0 when ACTION_STARTED is triggered', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.ACTION_STARTED, {
        key: 'action-1',
        id: 'action-1',
        data: { name: 'action-1' },
        startClocks: relativeToClocks(10 as RelativeTime),
        historyEntry: {
          startTime: 10 as RelativeTime,
          endTime: 10 as RelativeTime,
          value: 'action-1',
          remove: noop,
          close: noop,
        },
      })

      const matchingActions = history.findAll(10 as RelativeTime, 10 as RelativeTime)

      expect(matchingActions[0].id).toEqual('action-1')
      expect(matchingActions[0].duration).toBeUndefined()
    })

    it('should add a action to the history when ACTION_STARTED is triggered, and close it when RAW_RUM_EVENT_ASSEMBLED is triggered', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.ACTION_STARTED, {
        key: 'action-1',
        id: 'action-1',
        data: { name: 'action-1' },
        startClocks: relativeToClocks(10 as RelativeTime),
        historyEntry: {
          startTime: 10 as RelativeTime,
          endTime: 10 as RelativeTime,
          value: 'action-1',
          remove: noop,
          close: noop,
        },
      })

      expect(history.findAll(10 as RelativeTime, 10 as RelativeTime).map((action) => action.id)).toEqual(['action-1'])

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

      const matchingActions = history.findAll(10 as RelativeTime, 30 as RelativeTime)

      expect(matchingActions[0].id).toEqual('action-1')
      expect(matchingActions[0].duration).toEqual(20 as Duration)
    })

    it('should be able to handle multiple actions being started and stopped', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.ACTION_STARTED, {
        key: 'action-1',
        id: 'action-1',
        data: { name: 'action-1' },
        startClocks: relativeToClocks(10 as RelativeTime),
        historyEntry: {
          startTime: 10 as RelativeTime,
          endTime: 10 as RelativeTime,
          value: 'action-1',
          remove: noop,
          close: noop,
        },
      })

      lifeCycle.notify(LifeCycleEventType.ACTION_STARTED, {
        key: 'action-2',
        id: 'action-2',
        data: { name: 'action-2' },
        startClocks: relativeToClocks(10 as RelativeTime),
        historyEntry: {
          startTime: 10 as RelativeTime,
          endTime: 10 as RelativeTime,
          value: 'action-2',
          remove: noop,
          close: noop,
        },
      })

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          action: {
            id: 'action-2',
            duration: 20 as Duration,
          },
        }),
        startClocks: relativeToClocks(10 as RelativeTime),
        duration: 20 as Duration,
        domainContext: fakeDomainContext,
      })

      let matchingActions = history.findAll(10 as RelativeTime, 30 as RelativeTime)

      expect(matchingActions.map((action) => action.id)).toEqual(['action-2', 'action-1'])

      expect(matchingActions.map((action) => action.duration)).toEqual([20 as Duration, undefined])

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

      matchingActions = history.findAll(10 as RelativeTime, 30 as RelativeTime)

      expect(matchingActions.map((action) => action.id)).toEqual(['action-2', 'action-1'])

      expect(matchingActions.map((action) => action.duration)).toEqual([20 as Duration, 20 as Duration])
    })

    it('should remove an open action from history when ACTION_DISCARDED is triggered', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.ACTION_STARTED, {
        key: 'action-1',
        id: 'action-1',
        data: { name: 'action-1' },
        startClocks: relativeToClocks(10 as RelativeTime),
        historyEntry: {
          startTime: 10 as RelativeTime,
          endTime: 10 as RelativeTime,
          value: 'action-1',
          remove: noop,
          close: noop,
        },
      })

      lifeCycle.notify(LifeCycleEventType.ACTION_STARTED, {
        key: 'action-2',
        id: 'action-2',
        data: { name: 'action-2' },
        startClocks: relativeToClocks(10 as RelativeTime),
        historyEntry: {
          startTime: 10 as RelativeTime,
          endTime: 10 as RelativeTime,
          value: 'action-2',
          remove: noop,
          close: noop,
        },
      })

      lifeCycle.notify(LifeCycleEventType.ACTION_DISCARDED, { id: 'action-1' })
      lifeCycle.notify(LifeCycleEventType.ACTION_DISCARDED, { id: 'unknown-action' })

      expect(history.findAll(100 as RelativeTime, 60 as Duration).map((action) => action.id)).toEqual(['action-2'])
    })

    it('should close open actions on SESSION_RENEWED so they stay in earlier windows but do not leak into later ones', () => {
      const clock = mockClock()
      const history = createActionHistory(lifeCycle)
      const startClocks = clocksNow()

      lifeCycle.notify(LifeCycleEventType.ACTION_STARTED, {
        key: 'action-1',
        id: 'action-1',
        data: { name: 'action-1' },
        startClocks,
        historyEntry: {
          startTime: startClocks.relative,
          endTime: startClocks.relative,
          value: 'action-1',
          remove: noop,
          close: noop,
        },
      })

      clock.tick(40)
      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

      const previousWindowActions = history.findAll(startClocks.relative, 60 as Duration)
      expect(previousWindowActions.map((action) => action.id)).toEqual(['action-1'])
      expect(previousWindowActions[0].duration).toEqual(40 as Duration)

      expect(history.findAll(addDuration(relativeNow(), 10 as Duration), 60 as Duration)).toEqual([])
    })

    it('should remove an open started action when RAW_RUM_EVENT_DISCARDED is triggered', () => {
      const history = createActionHistory(lifeCycle)
      const startClocks = relativeToClocks(10 as RelativeTime)

      lifeCycle.notify(LifeCycleEventType.ACTION_STARTED, {
        key: 'action-1',
        id: 'action-1',
        data: { name: 'action-1' },
        startClocks,
        historyEntry: {
          startTime: startClocks.relative,
          endTime: startClocks.relative,
          value: 'action-1',
          remove: noop,
          close: noop,
        },
      })

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_DISCARDED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          action: { id: 'action-1' },
        }),
        startClocks,
        duration: 20 as Duration,
        domainContext: fakeDomainContext,
      })

      expect(history.findAll(10 as RelativeTime, 60 as Duration)).toEqual([])
      expect(history.findAll(100 as RelativeTime, 60 as Duration)).toEqual([])
    })

    it('should not add an instant action when RAW_RUM_EVENT_DISCARDED is triggered', () => {
      const history = createActionHistory(lifeCycle)

      lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_DISCARDED, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          action: { id: 'dropped-instant' },
        }),
        startClocks: relativeToClocks(10 as RelativeTime),
        duration: undefined,
        domainContext: fakeDomainContext,
      })

      expect(history.findAll(0 as RelativeTime, 60 as Duration)).toEqual([])
    })
  })
})
