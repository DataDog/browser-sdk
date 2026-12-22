import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ONE_MINUTE, addDuration } from '@datadog/js-core/time'
import type { Duration, RelativeTime } from '@datadog/js-core/time'
import type { Clock } from '../../test'
import { mockClock } from '../../test'
import { CLEAR_OLD_VALUES_INTERVAL, type ValueHistory, createValueHistory } from './valueHistory'

const EXPIRE_DELAY = 10 * ONE_MINUTE
const MAX_ENTRIES = 5

describe('valueHistory', () => {
  let valueHistory: ValueHistory<string>
  let clock: Clock

  beforeEach(() => {
    clock = mockClock()
    valueHistory = createValueHistory({ expireDelay: EXPIRE_DELAY, maxEntries: MAX_ENTRIES })
  })

  afterEach(() => {
    valueHistory.stop()
  })

  describe('find', () => {
    it('should return undefined when there is no active entry and no startTime', () => {
      expect(valueHistory.find()).toBeUndefined()
    })

    it('should return the value of the first active entry when there is no startTime', () => {
      valueHistory.add('foo', 0 as RelativeTime)

      expect(valueHistory.find()).toEqual('foo')
    })

    it('should return undefined if the most recent entry is closed and no startTime', () => {
      valueHistory.add('foo', 0 as RelativeTime).close(5 as RelativeTime)

      expect(valueHistory.find()).toBeUndefined()
    })

    it('should return the value of entries matching startTime', () => {
      valueHistory.add('foo', 0 as RelativeTime).close(5 as RelativeTime)
      valueHistory.add('bar', 5 as RelativeTime).close(10 as RelativeTime)
      valueHistory.add('qux', 10 as RelativeTime)

      expect(valueHistory.find(2 as RelativeTime)).toEqual('foo')
      expect(valueHistory.find(7 as RelativeTime)).toEqual('bar')
      expect(valueHistory.find(10 as RelativeTime)).toEqual('qux')
    })

    it('should return undefined when no entries matches startTime', () => {
      valueHistory.add('foo', 0 as RelativeTime).close(10 as RelativeTime)
      valueHistory.add('bar', 20 as RelativeTime)

      expect(valueHistory.find(15 as RelativeTime)).toBeUndefined()
    })

    describe('with `option.returnInactive` true', () => {
      it('should return the value of the closest entry regardless of the being closed', () => {
        valueHistory.add('foo', 0 as RelativeTime).close(10 as RelativeTime)
        valueHistory.add('bar', 20 as RelativeTime)
        expect(valueHistory.find(15 as RelativeTime, { returnInactive: true })).toEqual('foo')
      })
    })
  })

  describe('findAll', () => {
    it('should return an empty array when there is no active entry and no startTime', () => {
      expect(valueHistory.findAll()).toEqual([])
    })

    it('should return all active entry value when there is no startTime', () => {
      valueHistory.add('foo', 0 as RelativeTime)
      valueHistory.add('bar', 5 as RelativeTime).close(10 as RelativeTime)
      valueHistory.add('qux', 10 as RelativeTime)

      expect(valueHistory.findAll()).toEqual(['qux', 'foo'])
    })

    it('should return the entries of entries matching startTime', () => {
      valueHistory.add('foo', 0 as RelativeTime).close(6 as RelativeTime)
      valueHistory.add('bar', 5 as RelativeTime).close(8 as RelativeTime)
      valueHistory.add('qux', 10 as RelativeTime)

      expect(valueHistory.findAll(2 as RelativeTime)).toEqual(['foo'])
      expect(valueHistory.findAll(5 as RelativeTime)).toEqual(['bar', 'foo'])
      expect(valueHistory.findAll(7 as RelativeTime)).toEqual(['bar'])
      expect(valueHistory.findAll(9 as RelativeTime)).toEqual([])
      expect(valueHistory.findAll(10 as RelativeTime)).toEqual(['qux'])
    })

    it('should return an empty array when no entry is matching startTime', () => {
      valueHistory.add('foo', 0 as RelativeTime).close(10 as RelativeTime)
      valueHistory.add('bar', 20 as RelativeTime)

      expect(valueHistory.findAll(15 as RelativeTime)).toEqual([])
    })

    it('should return all context overlapping with the duration', () => {
      valueHistory.add('foo', 0 as RelativeTime)
      valueHistory.add('bar', 5 as RelativeTime).close(10 as RelativeTime)
      valueHistory.add('baz', 10 as RelativeTime).close(15 as RelativeTime)
      valueHistory.add('qux', 15 as RelativeTime)

      expect(valueHistory.findAll(0 as RelativeTime, 20 as Duration)).toEqual(['qux', 'baz', 'bar', 'foo'])
      expect(valueHistory.findAll(6 as RelativeTime, 5 as Duration)).toEqual(['baz', 'bar', 'foo'])
      expect(valueHistory.findAll(11 as RelativeTime, 5 as Duration)).toEqual(['qux', 'baz', 'foo'])
    })
  })

  describe('getEntries', () => {
    const END_OF_TIMES = Infinity as RelativeTime

    it('should return an empty array when there is no entry for the given startTime', () => {
      valueHistory.add('foo', 0 as RelativeTime).close(10 as RelativeTime)
      valueHistory.add('bar', 20 as RelativeTime)

      expect(valueHistory.getEntries(15 as RelativeTime)).toEqual([])
    })

    it('should return the entries for the given startTime', () => {
      valueHistory.add('foo', 0 as RelativeTime)
      valueHistory.add('bar', 5 as RelativeTime).close(10 as RelativeTime)
      valueHistory.add('qux', 5 as RelativeTime).close(15 as RelativeTime)
      valueHistory.add('baz', 10 as RelativeTime)

      expect(valueHistory.getEntries(0 as RelativeTime)).toEqual([
        {
          value: 'foo',
          startTime: 0 as RelativeTime,
          endTime: END_OF_TIMES,
          remove: expect.any(Function),
          close: expect.any(Function),
        },
      ])
      expect(valueHistory.getEntries(5 as RelativeTime)).toEqual([
        {
          value: 'qux',
          startTime: 5 as RelativeTime,
          endTime: 15 as RelativeTime,
          remove: expect.any(Function),
          close: expect.any(Function),
        },
        {
          value: 'bar',
          startTime: 5 as RelativeTime,
          endTime: 10 as RelativeTime,
          remove: expect.any(Function),
          close: expect.any(Function),
        },
      ])
      expect(valueHistory.getEntries(10 as RelativeTime)).toEqual([
        {
          value: 'baz',
          startTime: 10 as RelativeTime,
          endTime: END_OF_TIMES,
          remove: expect.any(Function),
          close: expect.any(Function),
        },
      ])
    })
  })

  describe('removing entries', () => {
    it('should not return removed entries', () => {
      valueHistory.add('foo', 0 as RelativeTime).remove()
      expect(valueHistory.find()).toBeUndefined()
    })

    it('removing an entry twice should not impact other entries', () => {
      valueHistory.add('bar', 5 as RelativeTime)
      const entry = valueHistory.add('foo', 0 as RelativeTime)
      entry.remove()
      entry.remove()
      expect(valueHistory.find()).toEqual('bar')
    })
  })

  it('should reset values', () => {
    valueHistory.add('foo', 0 as RelativeTime).close(10 as RelativeTime)
    valueHistory.add('bar', 10 as RelativeTime)

    valueHistory.reset()

    expect(valueHistory.find()).toBeUndefined()
    expect(valueHistory.find(0 as RelativeTime)).toBeUndefined()
  })

  describe('clearing old values', () => {
    it('should clear old values after expiration', () => {
      const originalTime = performance.now() as RelativeTime
      valueHistory.add('foo', originalTime).close(addDuration(originalTime, 10 as Duration))
      clock.tick(10)

      expect(valueHistory.find(originalTime)).toBeDefined()

      clock.tick(EXPIRE_DELAY + CLEAR_OLD_VALUES_INTERVAL)

      expect(valueHistory.find(originalTime)).toBeUndefined()
    })

    it('should clear multiple histories at the same time to avoid race condition', () => {
      const delay = 5
      const originalTime = performance.now() as RelativeTime

      const valueHistory1 = createValueHistory({ expireDelay: EXPIRE_DELAY })
      clock.tick(delay)
      const valueHistory2 = createValueHistory({ expireDelay: EXPIRE_DELAY })

      valueHistory1.add('foo', originalTime).close(addDuration(originalTime, 10 as Duration))
      valueHistory2.add('bar', originalTime).close(addDuration(originalTime, 10 as Duration))

      expect(valueHistory1.find(originalTime)).toBeDefined()
      expect(valueHistory2.find(originalTime)).toBeDefined()

      clock.tick(EXPIRE_DELAY + CLEAR_OLD_VALUES_INTERVAL - delay)

      expect(valueHistory1.find(originalTime)).toBeUndefined()
      expect(valueHistory2.find(originalTime)).toBeUndefined()

      valueHistory1.stop()
      valueHistory2.stop()
    })

    it('should not clear closed entries based on elapsed time when expireDelay is not set', () => {
      const maxEntriesOnlyHistory = createValueHistory<string>({ maxEntries: MAX_ENTRIES })
      const originalTime = performance.now() as RelativeTime
      maxEntriesOnlyHistory.add('foo', originalTime).close(addDuration(originalTime, 10 as Duration))

      clock.tick(EXPIRE_DELAY + CLEAR_OLD_VALUES_INTERVAL)

      expect(maxEntriesOnlyHistory.find(originalTime, { returnInactive: true })).toBeDefined()

      maxEntriesOnlyHistory.stop()
    })

    it('should clear expired entries even when an older entry is still open', () => {
      const originalTime = performance.now() as RelativeTime
      valueHistory.add('open-oldest', originalTime)
      const closedStart = addDuration(originalTime, 10 as Duration)
      valueHistory.add('closed-newer', closedStart).close(addDuration(originalTime, 20 as Duration))

      clock.tick(20 + EXPIRE_DELAY + CLEAR_OLD_VALUES_INTERVAL)

      expect(valueHistory.findAll(closedStart, 10 as Duration)).toEqual(['open-oldest'])
      expect(valueHistory.getEntries(closedStart)).toEqual([])
    })

    it('should clear expired entries even when an older entry closed later', () => {
      const originalTime = performance.now() as RelativeTime
      const longStart = originalTime
      const shortStart = addDuration(originalTime, 10 as Duration)
      const longEntry = valueHistory.add('long-oldest', longStart)
      valueHistory.add('short-newer', shortStart).close(addDuration(originalTime, 20 as Duration))

      clock.tick(20 + EXPIRE_DELAY + CLEAR_OLD_VALUES_INTERVAL)
      longEntry.close(performance.now() as RelativeTime)

      expect(valueHistory.getEntries(shortStart)).toEqual([])
      expect(valueHistory.getEntries(longStart)).toHaveLength(1)
    })

    it('should clear open entries that exceed maxOpenDuration without removing closed entries within expireDelay', () => {
      const boundedHistory = createValueHistory<string>({
        expireDelay: EXPIRE_DELAY,
        maxOpenDuration: 2 * ONE_MINUTE,
      })
      const originalTime = performance.now() as RelativeTime
      boundedHistory.add('stale-open', originalTime)
      boundedHistory.add('recent-closed', originalTime).close(addDuration(originalTime, 10 as Duration))

      clock.tick(2 * ONE_MINUTE + CLEAR_OLD_VALUES_INTERVAL)

      expect(boundedHistory.findAll()).toEqual([])
      expect(boundedHistory.findAll(originalTime, 10 as Duration)).toEqual(['recent-closed'])

      boundedHistory.stop()
    })

    it('should keep open entries younger than maxOpenDuration', () => {
      const boundedHistory = createValueHistory<string>({
        expireDelay: EXPIRE_DELAY,
        maxOpenDuration: 5 * ONE_MINUTE,
      })
      const originalTime = performance.now() as RelativeTime
      boundedHistory.add('active-open', originalTime)

      clock.tick(2 * ONE_MINUTE + CLEAR_OLD_VALUES_INTERVAL)

      expect(boundedHistory.findAll()).toEqual(['active-open'])

      boundedHistory.stop()
    })
  })

  it('should limit the number of entries', () => {
    for (let i = 0; i < MAX_ENTRIES + 1; i++) {
      valueHistory.add(`${i}`, 0 as RelativeTime)
    }
    const values = valueHistory.findAll()
    expect(values.length).toEqual(5)
    expect(values).toEqual(['5', '4', '3', '2', '1'])
  })
})
