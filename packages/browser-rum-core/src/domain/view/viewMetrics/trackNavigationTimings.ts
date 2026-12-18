import type { TimeoutId } from '@datadog/js-core/util'
import type { Duration, RelativeTime } from '@datadog/js-core/time'
import { elapsed, relativeNow } from '@datadog/js-core/time'
import { runOnReadyState } from '@datadog/browser-core'
import { mockable, setTimeout, clearTimeout } from '@datadog/js-core/util'
import type { RumPerformanceNavigationTiming } from '../../../browser/performanceObservable'
import { getNavigationEntry } from '../../../browser/performanceUtils'

export interface NavigationTimings {
  domComplete: Duration
  domContentLoaded: Duration
  domInteractive: Duration
  loadEvent: Duration
  firstByte: Duration | undefined
}

// This is a subset of "RumPerformanceNavigationTiming" that only contains the relevant fields for
// computing navigation timings. This is useful to mock the navigation entry in tests.
export type RelevantNavigationTiming = Pick<
  RumPerformanceNavigationTiming,
  'domComplete' | 'domContentLoadedEventEnd' | 'domInteractive' | 'loadEventEnd' | 'fetchStart' | 'responseStart'
>

export function trackNavigationTimings(callback: (timings: NavigationTimings) => void) {
  return waitAfterLoadEvent(() => {
    const entry = mockable(getNavigationEntry)()

    if (!isIncompleteNavigation(entry)) {
      callback(processNavigationEntry(entry))
    }
  })
}

function processNavigationEntry(entry: RelevantNavigationTiming): NavigationTimings {
  return {
    domComplete: entry.domComplete,
    domContentLoaded: entry.domContentLoadedEventEnd,
    domInteractive: entry.domInteractive,
    loadEvent: entry.loadEventEnd,
    firstByte: computeFirstByte(entry),
  }
}

function computeFirstByte({ fetchStart, responseStart }: RelevantNavigationTiming): Duration | undefined {
  // Firefox can report navigation timings before the time origin (ex: fetchStart: -9,
  // responseStart: -5). Start from fetchStart in this case, so the first byte is not dismissed.
  const firstByte = elapsed(Math.min(0, fetchStart) as RelativeTime, responseStart)

  // In some cases the value reported is negative or is larger than the current page time. Ignore
  // these cases:
  // https://github.com/GoogleChrome/web-vitals/issues/137
  // https://github.com/GoogleChrome/web-vitals/issues/162
  return firstByte >= 0 && responseStart <= relativeNow() ? firstByte : undefined
}

function isIncompleteNavigation(entry: RelevantNavigationTiming) {
  return entry.loadEventEnd <= 0
}

function waitAfterLoadEvent(callback: () => void) {
  let timeoutId: TimeoutId | undefined
  const { stop: stopOnReadyState } = runOnReadyState('complete', () => {
    // Invoke the callback a bit after the actual load event, so the "loadEventEnd" timing is accurate
    timeoutId = setTimeout(() => callback())
  })
  return {
    stop: () => {
      stopOnReadyState()
      clearTimeout(timeoutId)
    },
  }
}
