import { vi } from 'vitest'
import type { TimeStamp, RelativeTime } from '@datadog/js-core/time'
import { registerCleanupTask } from '../registerCleanupTask'

export type Clock = ReturnType<typeof mockClock>

export function mockClock() {
  // Only fake the timers and `Date` (not `queueMicrotask`, `requestAnimationFrame`, …);
  // `performance.now()` is mocked below
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })

  const timeOrigin = performance.timing.navigationStart // @see getTimeOrigin() in @datadog/js-core/time
  const timeStampStart = Date.now()
  const relativeStart = timeStampStart - timeOrigin

  // how far the system clock was moved away from the monotonic clock by `jumpSystemClock()`
  let systemClockShift = 0

  // Vitest's fake timers move by whole milliseconds, while `tick()` accepts fractional durations: keep
  // the sub-millisecond part apart, so `performance.now()` stays precise like a real one.
  let subMillisecond = 0
  // `Date.now()` when the running `tick()` started
  let tickStart: number | undefined

  vi.spyOn(performance, 'now').mockImplementation(() => {
    const now = Date.now()
    // Once a `tick()` moved the clock, the timers it runs see the whole millisecond they were due at
    const fraction = tickStart === undefined || now === tickStart ? subMillisecond : 0
    return now - timeOrigin - systemClockShift + fraction
  })

  registerCleanupTask(() => vi.useRealTimers())

  return {
    /**
     * Returns a RelativeTime representing the time it was X milliseconds after the `mockClock()`
     * invokation (the start of the test).
     */
    relative: (duration: number) => (relativeStart + duration) as RelativeTime,
    /**
     * Returns a TimeStamp representing the time it was X milliseconds after the `mockClock()`
     * invokation (the start of the test).
     */
    timeStamp: (duration: number) => (timeStampStart + duration) as TimeStamp,
    tick: (ms: number) => {
      // round off the floating point errors, so 0.3 + 0.6 + 0.1 reaches 1
      const duration = Math.round((subMillisecond + ms) * 1e6) / 1e6
      const wholeMilliseconds = Math.floor(duration)
      tickStart = Date.now()
      try {
        vi.advanceTimersByTime(wholeMilliseconds)
      } finally {
        tickStart = undefined
      }
      subMillisecond = duration - wholeMilliseconds
    },
    setDate: (date: Date) => vi.setSystemTime(date),
    /**
     * Moves the system clock (`Date.now()`) by X milliseconds, forward or back, while
     * `performance.now()` carries on unaffected — as an NTP step or a manual clock change would.
     * `relative()` and `timeStamp()` keep ignoring the jump.
     */
    jumpSystemClock: (ms: number) => {
      systemClockShift += ms
      vi.setSystemTime(Date.now() + ms)
    },
  }
}
