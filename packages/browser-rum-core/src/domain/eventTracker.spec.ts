import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RelativeTime, Duration, TimeStamp } from '@datadog/js-core/time'
import { clocksNow } from '@datadog/js-core/time'
import type { Clock } from '@datadog/browser-core/test'
import { mockClock, registerCleanupTask } from '@datadog/browser-core/test'
import { CLEAR_OLD_VALUES_INTERVAL } from '@datadog/browser-core'
import { LifeCycle, LifeCycleEventType } from './lifeCycle'
import type { EventTracker } from './eventTracker'
import { startEventTracker, EVENT_CONTEXT_TIME_OUT_DELAY } from './eventTracker'

describe('eventTracker', () => {
  let lifeCycle: LifeCycle
  let tracker: EventTracker<{ value?: string; extra?: string }>
  let clock: Clock

  beforeEach(() => {
    clock = mockClock()
    lifeCycle = new LifeCycle()
    tracker = startEventTracker(lifeCycle)
    registerCleanupTask(() => tracker.stopAll())
  })

  describe('start', () => {
    it('should generate a unique ID for each event', () => {
      const startClocks = clocksNow()
      tracker.start('key1', startClocks, { value: 'data1' })
      tracker.start('key2', startClocks, { value: 'data2' })

      const stopped1 = tracker.stop('key1', startClocks)
      const stopped2 = tracker.stop('key2', startClocks)

      expect(stopped1?.id).toBeDefined()
      expect(stopped2?.id).toBeDefined()
      expect(stopped1?.id).not.toBe(stopped2?.id)
    })

    it('should disable event counting by default', () => {
      const startClocks = clocksNow()
      tracker.start('key1', startClocks, { value: 'data' })

      const stopped = tracker.stop('key1', clocksNow())

      expect(stopped?.counts).toBeUndefined()
    })

    it('should enable event counting when isChildEvent is provided', () => {
      const startClocks = clocksNow()
      tracker.start('key1', startClocks, { value: 'data' }, { isChildEvent: () => () => true })

      const stopped = tracker.stop('key1', clocksNow())

      expect(stopped?.counts).toBeDefined()
      expect(stopped?.counts?.errorCount).toBe(0)
    })
  })

  describe('stop', () => {
    it('should return undefined for non-existent key', () => {
      expect(tracker.stop('non-existent', clocksNow())).toBeUndefined()
    })

    it('should return stopped event with correct structure', () => {
      const startClocks = clocksNow()
      tracker.start('key1', startClocks, { value: 'data1' })
      clock.tick(500)

      const stopped = tracker.stop('key1', clocksNow())

      expect(stopped).toEqual({
        id: expect.any(String),
        startClocks,
        duration: 500 as Duration,
        counts: undefined,
        value: 'data1',
      })
    })

    it('should merge extraData with start data', () => {
      tracker.start('key1', clocksNow(), { value: 'original' })

      const stopped = tracker.stop('key1', clocksNow(), { extra: 'additional' })

      expect(stopped).toEqual(
        expect.objectContaining({
          value: 'original',
          extra: 'additional',
        })
      )
    })

    it('should compute duration from timestamps, not relative times', () => {
      const startClocks = { relative: 100 as RelativeTime, timeStamp: 1000 as TimeStamp }
      tracker.start('key1', startClocks, { value: 'data1' })

      const endClocks = { relative: 300 as RelativeTime, timeStamp: 1050 as TimeStamp }

      const stopped = tracker.stop('key1', endClocks)

      expect(stopped?.duration).toBe(50 as Duration)
    })
  })

  describe('findId', () => {
    it('should return empty array when no events are tracked', () => {
      expect(tracker.findId()).toEqual([])
    })

    it('should return array of IDs for active events', () => {
      const startClocks = { relative: 100 as RelativeTime, timeStamp: 1000 as TimeStamp }
      tracker.start('key1', startClocks, { value: 'data1' })
      tracker.start('key2', startClocks, { value: 'data2' })

      const result = tracker.findId()

      expect(Array.isArray(result)).toBe(true)
      expect(result).toHaveLength(2)
    })

    it('should find events within their time range', () => {
      const startClocks = { relative: 100 as RelativeTime, timeStamp: 1000 as TimeStamp }
      tracker.start('key1', startClocks, { value: 'data' })
      const stopped = tracker.stop('key1', { relative: 200 as RelativeTime, timeStamp: 2000 as TimeStamp })

      expect(tracker.findId(150 as RelativeTime)).toEqual([stopped!.id])
      expect(tracker.findId(250 as RelativeTime)).toEqual([])
    })

    it('should not include discarded events', () => {
      tracker.start('key1', clocksNow(), { value: 'data' })
      tracker.discard('key1')

      expect(tracker.findId()).toEqual([])
    })

    it('should not include events replaced by a new event with the same key', () => {
      const replaced = tracker.start('key1', clocksNow(), { value: 'data1' })
      const current = tracker.start('key1', clocksNow(), { value: 'data2' })

      expect(tracker.findId()).toEqual([current.id])
      expect(tracker.findId()).not.toContain(replaced.id)
    })

    it('should clear expired events once a replaced event is discarded', () => {
      tracker.start('key1', clocksNow(), { value: 'data1' })
      clock.tick(1)
      tracker.start('key1', clocksNow(), { value: 'data2' })
      const currentStartTime = clocksNow().relative
      tracker.stop('key1', clocksNow())

      clock.tick(EVENT_CONTEXT_TIME_OUT_DELAY + CLEAR_OLD_VALUES_INTERVAL)

      expect(tracker.findId(currentStartTime)).toEqual([])
    })
  })

  describe('getActive', () => {
    it('should return the events started but not stopped, discarded or replaced', () => {
      tracker.start('stopped', clocksNow(), { value: 'stopped' })
      tracker.stop('stopped', clocksNow())
      tracker.start('discarded', clocksNow(), { value: 'discarded' })
      tracker.discard('discarded')
      tracker.start('replaced', clocksNow(), { value: 'replaced-1' })
      const replacing = tracker.start('replaced', clocksNow(), { value: 'replaced-2' })
      const active = tracker.start('active', clocksNow(), { value: 'active' })

      expect(tracker.getActive().map(({ id }) => id)).toEqual([replacing.id, active.id])
    })

    it('should return no event after a session renewal', () => {
      tracker.start('key1', clocksNow(), { value: 'data' })

      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

      expect(tracker.getActive()).toEqual([])
    })
  })

  describe('stopAll', () => {
    it('should clear all events', () => {
      const startClocks = clocksNow()

      tracker.start('key1', startClocks, { value: 'data1' })
      tracker.start('key2', startClocks, { value: 'data2' })

      tracker.stopAll()

      expect(tracker.stop('key1', clocksNow())).toBeUndefined()
      expect(tracker.stop('key2', clocksNow())).toBeUndefined()
    })

    it('should unsubscribe from session renewal events', () => {
      tracker.start('key1', clocksNow(), { value: 'data1' })

      tracker.stopAll()

      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

      expect(tracker.findId()).toEqual([])
    })
  })

  describe('onEnd', () => {
    ;[
      { exit: 'stopped', endEvent: () => tracker.stop('key1', clocksNow()) },
      { exit: 'discarded', endEvent: () => tracker.discard('key1') },
      { exit: 'replaced by a new event with the same key', endEvent: () => tracker.start('key1', clocksNow(), {}) },
      { exit: 'dropped on session renewal', endEvent: () => lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED) },
      { exit: 'dropped by stopAll', endEvent: () => tracker.stopAll() },
    ].forEach(({ exit, endEvent }) => {
      it(`should call onEnd once with the event id when the event is ${exit}`, () => {
        const onEnd = vi.fn()
        const { id } = tracker.start('key1', clocksNow(), { value: 'data' }, { onEnd })

        endEvent()
        expect(onEnd).toHaveBeenCalledExactlyOnceWith(id)

        tracker.stopAll()
        expect(onEnd).toHaveBeenCalledTimes(1)
      })
    })
  })
})
