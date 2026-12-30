import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { type Duration, relativeNow, type RelativeTime } from '@datadog/js-core/time'
import type { Clock } from '@datadog/browser-core/test'
import { mockClock, registerCleanupTask, replaceMockable } from '@datadog/browser-core/test'
import { mockDocumentReadyState } from '../../../../test'
import { getNavigationEntry } from '../../../browser/performanceUtils'
import type { NavigationTimings, RelevantNavigationTiming } from './trackNavigationTimings'
import { trackNavigationTimings } from './trackNavigationTimings'

const FAKE_NAVIGATION_ENTRY: RelevantNavigationTiming = {
  domComplete: 456 as RelativeTime,
  domContentLoadedEventEnd: 345 as RelativeTime,
  domInteractive: 234 as RelativeTime,
  loadEventEnd: 567 as RelativeTime,
  fetchStart: 12 as RelativeTime,
  responseStart: 123 as RelativeTime,
}

const FAKE_INCOMPLETE_NAVIGATION_ENTRY: RelevantNavigationTiming = {
  domComplete: 0 as RelativeTime,
  domContentLoadedEventEnd: 0 as RelativeTime,
  domInteractive: 0 as RelativeTime,
  loadEventEnd: 0 as RelativeTime,
  fetchStart: 0 as RelativeTime,
  responseStart: 0 as RelativeTime,
}

describe('trackNavigationTimings', () => {
  let navigationTimingsCallback: Mock<(timings: NavigationTimings) => void>
  let stop: () => void
  let clock: Clock

  beforeEach(() => {
    navigationTimingsCallback = vi.fn()
    clock = mockClock()

    registerCleanupTask(() => {
      stop()
    })
  })

  it('notifies navigation timings after the load event', () => {
    replaceMockable(getNavigationEntry, () => FAKE_NAVIGATION_ENTRY)
    ;({ stop } = trackNavigationTimings(navigationTimingsCallback))

    clock.tick(0)

    expect(navigationTimingsCallback).toHaveBeenCalledExactlyOnceWith({
      firstByte: 123 as Duration,
      domComplete: 456 as Duration,
      domContentLoaded: 345 as Duration,
      domInteractive: 234 as Duration,
      loadEvent: 567 as Duration,
    })
  })

  it('does not report "firstByte" if "responseStart" is negative', () => {
    replaceMockable(getNavigationEntry, () => ({
      ...FAKE_NAVIGATION_ENTRY,
      responseStart: -1 as RelativeTime,
    }))
    ;({ stop } = trackNavigationTimings(navigationTimingsCallback))

    clock.tick(0)

    expect(navigationTimingsCallback.mock.lastCall![0].firstByte).toBeUndefined()
  })

  it('reports "firstByte" from "fetchStart" if navigation timings are before the time origin', () => {
    replaceMockable(getNavigationEntry, () => ({
      ...FAKE_NAVIGATION_ENTRY,
      fetchStart: -9 as RelativeTime,
      responseStart: -5 as RelativeTime,
    }))
    ;({ stop } = trackNavigationTimings(navigationTimingsCallback))

    clock.tick(0)

    expect(navigationTimingsCallback.mock.lastCall![0].firstByte).toBe(4 as Duration)
  })

  it('reports "firstByte" from the time origin if only "fetchStart" is before the time origin', () => {
    replaceMockable(getNavigationEntry, () => ({
      ...FAKE_NAVIGATION_ENTRY,
      fetchStart: -9 as RelativeTime,
      responseStart: 3 as RelativeTime,
    }))
    ;({ stop } = trackNavigationTimings(navigationTimingsCallback))

    clock.tick(0)

    expect(navigationTimingsCallback.mock.lastCall![0].firstByte).toBe(3 as Duration)
  })

  it('does not report "firstByte" if "responseStart" is before "fetchStart"', () => {
    replaceMockable(getNavigationEntry, () => ({
      ...FAKE_NAVIGATION_ENTRY,
      fetchStart: -5 as RelativeTime,
      responseStart: -9 as RelativeTime,
    }))
    ;({ stop } = trackNavigationTimings(navigationTimingsCallback))

    clock.tick(0)

    expect(navigationTimingsCallback.mock.lastCall![0].firstByte).toBeUndefined()
  })

  it('does not report "firstByte" if "responseStart" is in the future', () => {
    replaceMockable(getNavigationEntry, () => ({
      ...FAKE_NAVIGATION_ENTRY,
      responseStart: (relativeNow() + 1) as RelativeTime,
    }))
    ;({ stop } = trackNavigationTimings(navigationTimingsCallback))

    clock.tick(0)

    expect(navigationTimingsCallback.mock.lastCall![0].firstByte).toBeUndefined()
  })

  it('wait for the load event to provide navigation timing', () => {
    replaceMockable(getNavigationEntry, () => FAKE_NAVIGATION_ENTRY)
    mockDocumentReadyState()
    ;({ stop } = trackNavigationTimings(navigationTimingsCallback))

    clock.tick(0)

    expect(navigationTimingsCallback).not.toHaveBeenCalled()
  })

  it('discard incomplete navigation timing', () => {
    replaceMockable(getNavigationEntry, () => FAKE_INCOMPLETE_NAVIGATION_ENTRY)
    ;({ stop } = trackNavigationTimings(navigationTimingsCallback))

    clock.tick(0)

    expect(navigationTimingsCallback).not.toHaveBeenCalled()
  })
})
