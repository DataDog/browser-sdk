import type { RelativeTime, Duration, ClocksState } from '@datadog/js-core/time'
import { elapsed, timeStampNow, relativeToClocks, relativeNow } from '@datadog/js-core/time'
import { addExperimentalFeatures, ExperimentalFeature, PageExitReason, display } from '@datadog/browser-core'

import type { Clock } from '@datadog/browser-core/test'
import { mockClock, registerCleanupTask, createNewEvent } from '@datadog/browser-core/test'
import { createPerformanceEntry, mockPerformanceObserver } from '../../../test'
import type { AssembledRumEvent } from '../../rawRumEvent.types'
import { RumEventType, ViewLoadingType } from '../../rawRumEvent.types'
import { LifeCycle, LifeCycleEventType } from '../lifeCycle'
import type { RumPerformanceEntry } from '../../browser/performanceObservable'
import { RumPerformanceEntryType } from '../../browser/performanceObservable'
import { PAGE_ACTIVITY_END_DELAY } from '../waitPageActivityEnd'
import type { ViewEvent } from './trackViews'
import { SESSION_KEEP_ALIVE_INTERVAL, THROTTLE_VIEW_UPDATE_PERIOD, KEEP_TRACKING_AFTER_VIEW_DELAY } from './trackViews'
import type { ViewTest } from './setupViewTest.specHelper'
import { setupViewTest } from './setupViewTest.specHelper'
import { isLayoutShiftSupported } from './viewMetrics/trackCumulativeLayoutShift'
import { isInteractionToNextPaintSupported } from './viewMetrics/trackInteractionToNextPaint'

function getLatestUpdateForView(
  viewId: string,
  getViewUpdate: (index: number) => ViewEvent,
  getViewUpdateCount: () => number
) {
  for (let i = getViewUpdateCount() - 1; i >= 0; i--) {
    if (getViewUpdate(i).id === viewId) {
      return getViewUpdate(i)
    }
  }
  return undefined
}

function expireSession(lifeCycle: LifeCycle, endClocks: ClocksState = relativeToClocks(relativeNow())) {
  lifeCycle.notify(LifeCycleEventType.SESSION_EXPIRED, { endClocks })
}

describe('track views automatically', () => {
  const lifeCycle = new LifeCycle()
  let changeLocation: (to: string) => void
  let viewTest: ViewTest
  let clock: Clock

  beforeEach(() => {
    clock = mockClock()

    viewTest = setupViewTest({ lifeCycle, initialLocation: 'http://foo.com/foo' }, { name: 'initial view name' })
    changeLocation = viewTest.changeLocation

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  describe('initial view', () => {
    it('should be created on start', () => {
      const { getViewCreate, getViewCreateCount } = viewTest

      expect(getViewCreateCount()).toBe(1)
      expect(getViewCreate(0).name).toBe('initial view name')
    })
  })

  describe('location changes', () => {
    it('should create new view on path change', () => {
      const { getViewCreateCount } = viewTest

      expect(getViewCreateCount()).toBe(1)

      changeLocation('/bar')

      expect(getViewCreateCount()).toBe(2)
    })

    it('should create new view on hash change from history', () => {
      const { getViewCreateCount } = viewTest

      expect(getViewCreateCount()).toBe(1)

      changeLocation('/foo#bar')

      expect(getViewCreateCount()).toBe(2)
    })

    function mockGetElementById() {
      const fakeGetElementById = (elementId: string) => (elementId === 'testHashValue') as any as HTMLElement
      return spyOn(document, 'getElementById').and.callFake(fakeGetElementById)
    }

    it('should not create a new view when it is an Anchor navigation', () => {
      const { getViewCreateCount } = viewTest
      mockGetElementById()
      expect(getViewCreateCount()).toBe(1)

      changeLocation('/foo#testHashValue')

      expect(getViewCreateCount()).toBe(1)
    })

    it('should not create a new view when the search part of the hash changes', () => {
      const { getViewCreateCount } = viewTest
      changeLocation('/foo#bar')
      expect(getViewCreateCount()).toBe(2)

      changeLocation('/foo#bar?search=1')
      changeLocation('/foo#bar?search=2')
      changeLocation('/foo#bar?')
      changeLocation('/foo#bar')

      expect(getViewCreateCount()).toBe(2)
    })

    it('should keep the same URL when updating a view ended by a URL change', () => {
      const { getViewUpdateCount, getViewUpdate } = viewTest
      expect(getViewUpdateCount()).toEqual(1)

      changeLocation('/bar')

      expect(getViewUpdateCount()).toEqual(3)
      expect(getViewUpdate(0).location.href).toEqual('http://foo.com/foo')
      expect(getViewUpdate(1).location.href).toEqual('http://foo.com/foo')
      expect(getViewUpdate(2).location.href).toEqual('http://foo.com/bar')
    })

    it('should ignore URL parameter changes', () => {
      expect(viewTest.getViewUpdateCount()).toEqual(1)

      changeLocation('/foo?bar=bar')
      changeLocation('/foo?bar=qux')

      expect(viewTest.getViewUpdateCount()).toEqual(1)
      expect(viewTest.getViewUpdate(0).location.href).toEqual('http://foo.com/foo')
    })

    it('should keep the same URL when updating an ended view', () => {
      const initialView = viewTest.getViewUpdate(0)
      changeLocation('/bar')
      expect(viewTest.getViewUpdateCount()).toEqual(3)

      lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, {
        type: RumEventType.ERROR,
        view: { id: initialView.id },
      } as AssembledRumEvent)

      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

      expect(viewTest.getViewUpdateCount()).toEqual(4)
      expect(viewTest.getViewUpdate(3).location.href).toEqual(initialView.location.href)
      expect(viewTest.getViewUpdate(3).id).toEqual(initialView.id)
    })
  })
})

describe('view lifecycle', () => {
  let lifeCycle: LifeCycle
  let viewTest: ViewTest
  let clock: Clock
  let notifySpy: jasmine.Spy
  let changeLocation: (to: string) => void

  beforeEach(() => {
    clock = mockClock()
    lifeCycle = new LifeCycle()
    notifySpy = spyOn(lifeCycle, 'notify').and.callThrough()

    viewTest = setupViewTest(
      { lifeCycle, initialLocation: '/foo' },
      {
        name: 'initial view name',
        service: 'initial service',
        version: 'initial version',
      }
    )

    changeLocation = viewTest.changeLocation

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  describe('expire session', () => {
    it('should end the view when the session expires', () => {
      const { getViewEndCount } = viewTest

      expect(getViewEndCount()).toBe(0)

      expireSession(lifeCycle)

      expect(getViewEndCount()).toBe(1)
    })

    it('should end the view at the session expiration clocks', () => {
      const endClocks = relativeToClocks(clock.relative(123))

      expireSession(lifeCycle, endClocks)

      expect(viewTest.getViewEnd(0).endClocks).toEqual(endClocks)
    })

    it('should send a final view update', () => {
      const { getViewUpdateCount, getViewUpdate } = viewTest

      expect(getViewUpdateCount()).toBe(1)

      expireSession(lifeCycle)

      expect(getViewUpdateCount()).toBe(2)
      expect(getViewUpdate(0).sessionIsActive).toBe(true)
      expect(getViewUpdate(1).sessionIsActive).toBe(false)
    })

    it('should not start a new view if the session expired', () => {
      const { getViewCreateCount } = viewTest

      expect(getViewCreateCount()).toBe(1)

      expireSession(lifeCycle)

      expect(getViewCreateCount()).toBe(1)
    })

    it('should not end the view again if the view is already ended', () => {
      const { getViewEndCount, getViewUpdateCount } = viewTest

      expect(getViewEndCount()).toBe(0)

      expireSession(lifeCycle)

      expect(getViewEndCount()).toBe(1)
      expect(getViewUpdateCount()).toBe(2)

      expireSession(lifeCycle)

      expect(getViewEndCount()).toBe(1)
      expect(getViewUpdateCount()).toBe(2)
    })
  })

  describe('renew session', () => {
    it('should create new view on renew session', () => {
      const { getViewCreateCount } = viewTest

      expect(getViewCreateCount()).toBe(1)

      expireSession(lifeCycle)
      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

      expect(getViewCreateCount()).toBe(2)
    })

    it('should use session_renewal loading type for the new view', () => {
      const { getViewUpdate, getViewUpdateCount } = viewTest

      expireSession(lifeCycle)
      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

      expect(getViewUpdate(getViewUpdateCount() - 1).loadingType).toBe(ViewLoadingType.SESSION_RENEWAL)
    })

    it('should use the current view name, service and version for the new view', () => {
      const { getViewCreateCount, getViewCreate, startView } = viewTest
      expireSession(lifeCycle)
      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

      startView({ name: 'view 1', service: 'service 1', version: 'version 1' })
      startView({ name: 'view 2', service: 'service 2', version: 'version 2' })
      expireSession(lifeCycle)
      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

      startView({ name: 'view 3', service: 'service 3', version: 'version 3' })
      changeLocation('/bar')
      expireSession(lifeCycle)
      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

      expect(getViewCreateCount()).toBe(8)

      expect(getViewCreate(0)).toEqual(
        jasmine.objectContaining({
          name: 'initial view name',
          service: 'initial service',
          version: 'initial version',
        })
      )
      expect(getViewCreate(1)).toEqual(
        jasmine.objectContaining({
          name: 'initial view name',
          service: 'initial service',
          version: 'initial version',
        })
      )
      expect(getViewCreate(2)).toEqual(
        jasmine.objectContaining({
          name: 'view 1',
          service: 'service 1',
          version: 'version 1',
        })
      )
      expect(getViewCreate(3)).toEqual(
        jasmine.objectContaining({
          name: 'view 2',
          service: 'service 2',
          version: 'version 2',
        })
      )
      expect(getViewCreate(4)).toEqual(
        jasmine.objectContaining({
          name: 'view 2',
          service: 'service 2',
          version: 'version 2',
        })
      )
      expect(getViewCreate(5)).toEqual(
        jasmine.objectContaining({
          name: 'view 3',
          service: 'service 3',
          version: 'version 3',
        })
      )
      expect(getViewCreate(6)).toEqual(
        jasmine.objectContaining({
          name: undefined,
          service: 'app-id',
          version: undefined,
        })
      )
      expect(getViewCreate(7)).toEqual(
        jasmine.objectContaining({
          name: undefined,
          service: 'app-id',
          version: undefined,
        })
      )
    })
  })

  describe('session keep alive', () => {
    it('should emit a view update periodically', () => {
      const { getViewUpdateCount } = viewTest
      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD) // make sure we don't have pending update

      const previousViewUpdateCount = getViewUpdateCount()

      clock.tick(SESSION_KEEP_ALIVE_INTERVAL)

      expect(getViewUpdateCount()).toEqual(previousViewUpdateCount + 1)
    })

    it('should not send periodical updates after the session has expired', () => {
      const { getViewUpdateCount } = viewTest
      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD) // make sure we don't have pending update

      expireSession(lifeCycle)

      const previousViewUpdateCount = getViewUpdateCount()

      clock.tick(SESSION_KEEP_ALIVE_INTERVAL)

      expect(getViewUpdateCount()).toBe(previousViewUpdateCount)
    })
  })

  describe('page exit', () => {
    ;[
      { exitReason: PageExitReason.UNLOADING },
      { exitReason: PageExitReason.FROZEN },
      { exitReason: PageExitReason.HIDDEN },
    ].forEach(({ exitReason }) => {
      it(`should not end the current view when the page is exiting for reason ${exitReason}`, () => {
        const { getViewEndCount } = viewTest

        expect(getViewEndCount()).toEqual(0)

        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, exitReason)

        expect(getViewEndCount()).toEqual(0)
      })
    })

    it('should trigger a view update on unloading', () => {
      const { getViewUpdateCount } = viewTest

      expect(getViewUpdateCount()).toEqual(1)

      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.UNLOADING)

      expect(getViewUpdateCount()).toEqual(2)
    })

    ;[PageExitReason.HIDDEN, PageExitReason.FROZEN, PageExitReason.PAGE_TERMINATED].forEach((exitReason) => {
      it(`should not trigger a view update for reason ${exitReason} by default`, () => {
        const { getViewUpdateCount } = viewTest

        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, exitReason)

        expect(getViewUpdateCount()).toEqual(1)
      })

      it(`should trigger a view update for reason ${exitReason} with view_update_on_page_exit`, () => {
        addExperimentalFeatures([ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT])
        const { getViewUpdate, getViewUpdateCount } = viewTest

        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, exitReason)

        expect(getViewUpdateCount()).toEqual(2)
        expect(getViewUpdate(1).isActive).toBe(true)
      })
    })

    it('should not trigger a view update for a page exit after the page is terminated with view_update_on_page_exit', () => {
      addExperimentalFeatures([ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT])
      const { getViewUpdateCount } = viewTest

      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.PAGE_TERMINATED)
      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.HIDDEN)
      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.FROZEN)

      expect(getViewUpdateCount()).toEqual(2)
    })

    it('should trigger a view update for each page exit before the page is terminated with view_update_on_page_exit', () => {
      addExperimentalFeatures([ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT])
      const { getViewUpdateCount } = viewTest

      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.HIDDEN)
      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.FROZEN)
      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.PAGE_TERMINATED)

      expect(getViewUpdateCount()).toEqual(4)
    })

    describe('when the system clock is behind the monotonic clock', () => {
      beforeEach(() => {
        clock.tick(10)
        // Date.now() steps back 1 ms while performance.now() carries on, so page states (timed with
        // performance.now()) start after the end computed from Date.now() alone.
        clock.jumpSystemClock(-1)
      })

      it('should cover the time of the page exit in the view update with view_update_on_page_exit', () => {
        addExperimentalFeatures([ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT])
        const { getViewUpdate, getViewUpdateCount } = viewTest
        const pageExitTime = relativeNow()

        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.HIDDEN)

        const { startClocks, duration } = getViewUpdate(getViewUpdateCount() - 1)
        expect(startClocks.relative + duration).toBeGreaterThanOrEqual(pageExitTime)
      })

      it('should not shorten the duration when the view ends with view_update_on_page_exit', () => {
        addExperimentalFeatures([ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT])
        const { getViewUpdate, getViewUpdateCount } = viewTest
        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.HIDDEN)
        const exitUpdateDuration = getViewUpdate(getViewUpdateCount() - 1).duration

        expireSession(lifeCycle)

        const endUpdate = getViewUpdate(getViewUpdateCount() - 1)
        expect(endUpdate.isActive).toBe(false)
        expect(endUpdate.duration).toBeGreaterThanOrEqual(exitUpdateDuration)
      })

      it('should measure the duration with the system clock by default', () => {
        const { getViewUpdate, getViewUpdateCount } = viewTest

        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.UNLOADING)

        const { startClocks, duration } = getViewUpdate(getViewUpdateCount() - 1)
        expect(duration).toEqual(elapsed(startClocks.timeStamp, timeStampNow()))
      })
    })

    it('should not create a new view when ending the view on unloading', () => {
      const { getViewCreateCount } = viewTest

      expect(getViewCreateCount()).toEqual(1)

      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.UNLOADING)

      expect(getViewCreateCount()).toEqual(1)
    })

    it('should not set the view as inactive on unloading', () => {
      const { getViewUpdate, getViewUpdateCount } = viewTest

      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.UNLOADING)

      expect(getViewUpdate(getViewUpdateCount() - 1).isActive).toBe(true)
    })
  })

  it('should notify BEFORE_VIEW_CREATED before VIEW_CREATED', () => {
    expect(notifySpy.calls.argsFor(0)[0]).toEqual(LifeCycleEventType.BEFORE_VIEW_CREATED)
    expect(notifySpy.calls.argsFor(1)[0]).toEqual(LifeCycleEventType.VIEW_CREATED)
  })

  it('should notify AFTER_VIEW_ENDED after VIEW_ENDED', () => {
    const callsCount = notifySpy.calls.count()

    viewTest.stop()

    expect(notifySpy.calls.argsFor(callsCount)[0]).toEqual(LifeCycleEventType.VIEW_ENDED)
    expect(notifySpy.calls.argsFor(callsCount + 1)[0]).toEqual(LifeCycleEventType.AFTER_VIEW_ENDED)
  })
})

describe('view loading type', () => {
  const lifeCycle = new LifeCycle()
  let viewTest: ViewTest

  beforeEach(() => {
    mockClock()

    viewTest = setupViewTest({ lifeCycle })

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('should collect initial view type as "initial_load"', () => {
    const { getViewUpdate } = viewTest

    expect(getViewUpdate(0).loadingType).toEqual(ViewLoadingType.INITIAL_LOAD)
  })

  it('should collect view type as "route_change" after a view change', () => {
    const { getViewUpdate, startView } = viewTest

    startView()

    expect(getViewUpdate(1).loadingType).toEqual(ViewLoadingType.INITIAL_LOAD)
    expect(getViewUpdate(2).loadingType).toEqual(ViewLoadingType.ROUTE_CHANGE)
  })
})

describe('view metrics', () => {
  const lifeCycle = new LifeCycle()
  let clock: Clock
  let viewTest: ViewTest
  let notifyPerformanceEntries: (entries: RumPerformanceEntry[]) => void

  beforeEach(() => {
    clock = mockClock()
    ;({ notifyPerformanceEntries } = mockPerformanceObserver())
    viewTest = setupViewTest({ lifeCycle })

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  describe('common view metrics', () => {
    it('should be updated when notified with a PERFORMANCE_ENTRY_COLLECTED event (throttled)', () => {
      if (!isLayoutShiftSupported()) {
        pending('CLS web vital not supported')
      }
      const { getViewUpdateCount, getViewUpdate } = viewTest

      expect(getViewUpdateCount()).toEqual(1)
      expect(getViewUpdate(0).initialViewMetrics).toEqual({})

      notifyPerformanceEntries([createPerformanceEntry(RumPerformanceEntryType.LAYOUT_SHIFT)])

      expect(getViewUpdateCount()).toEqual(1)

      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

      expect(getViewUpdateCount()).toEqual(2)
      expect(getViewUpdate(1).commonViewMetrics.cumulativeLayoutShift).toEqual({
        value: 0.1,
        targetSelector: undefined,
        time: clock.relative(0),
        previousRect: undefined,
        currentRect: undefined,
        devicePixelRatio: jasmine.any(Number),
      })
    })

    it('should not be updated after view end', () => {
      if (!isLayoutShiftSupported()) {
        pending('CLS web vital not supported')
      }
      const { getViewUpdate, getViewUpdateCount, getViewCreateCount, startView } = viewTest
      startView()
      clock.tick(0) // run immediate timeouts (mostly for `trackNavigationTimings`)
      expect(getViewCreateCount()).toEqual(2)

      notifyPerformanceEntries([createPerformanceEntry(RumPerformanceEntryType.LAYOUT_SHIFT)])

      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

      const latestUpdate = getViewUpdate(getViewUpdateCount() - 1)
      const firstView = getViewUpdate(0)
      expect(latestUpdate.id).not.toBe(firstView.id)
    })
  })

  describe('initial view metrics', () => {
    it('updates should be throttled', () => {
      const { getViewUpdateCount, getViewUpdate } = viewTest
      expect(getViewUpdateCount()).toEqual(1)
      expect(getViewUpdate(0).initialViewMetrics).toEqual({})

      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD - 1)

      expect(getViewUpdateCount()).toEqual(1)
      expect(getViewUpdate(0).initialViewMetrics).toEqual({})

      clock.tick(1)

      expect(getViewUpdateCount()).toEqual(2)
      expect(getViewUpdate(1).initialViewMetrics.navigationTimings).toEqual(jasmine.any(Object))
    })

    it('should be updated for 5 min after view end', () => {
      const { getViewCreateCount, getViewUpdate, getViewUpdateCount, startView } = viewTest
      startView()
      expect(getViewCreateCount()).toEqual(2)

      const lcpEntry = createPerformanceEntry(RumPerformanceEntryType.LARGEST_CONTENTFUL_PAINT)
      clock.tick(KEEP_TRACKING_AFTER_VIEW_DELAY - 1)

      notifyPerformanceEntries([createPerformanceEntry(RumPerformanceEntryType.PAINT), lcpEntry])

      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

      const latestUpdate = getViewUpdate(getViewUpdateCount() - 1)
      const firstView = getViewUpdate(0)
      expect(latestUpdate.id).toBe(firstView.id)
      expect(latestUpdate.initialViewMetrics.largestContentfulPaint?.value).toEqual(lcpEntry.startTime)
    })

    it('should not be updated 5 min after view end', () => {
      const { getViewCreateCount, getViewUpdate, getViewUpdateCount, startView } = viewTest
      startView()
      expect(getViewCreateCount()).toEqual(2)

      clock.tick(KEEP_TRACKING_AFTER_VIEW_DELAY)

      notifyPerformanceEntries([
        createPerformanceEntry(RumPerformanceEntryType.PAINT),
        createPerformanceEntry(RumPerformanceEntryType.LARGEST_CONTENTFUL_PAINT),
      ])

      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

      const latestUpdate = getViewUpdate(getViewUpdateCount() - 1)
      const firstView = getViewUpdate(0)
      expect(latestUpdate.id).not.toBe(firstView.id)
    })

    describe('when load event happening after initial view end', () => {
      let initialView: { init: ViewEvent; end: ViewEvent; last: ViewEvent }
      let secondView: { init: ViewEvent; last: ViewEvent }
      let viewDuration: Duration

      beforeEach(() => {
        const { getViewUpdateCount, getViewUpdate, startView } = viewTest

        expect(getViewUpdateCount()).toEqual(1)

        // `loadingTime` relies on the "page activity". To make sure we have a valid value, we need
        // to wait for the page activity time to be known.
        clock.tick(PAGE_ACTIVITY_END_DELAY)

        viewDuration = relativeNow()

        startView()

        expect(getViewUpdateCount()).toEqual(3)

        notifyPerformanceEntries([
          createPerformanceEntry(RumPerformanceEntryType.PAINT),
          createPerformanceEntry(RumPerformanceEntryType.NAVIGATION),
          createPerformanceEntry(RumPerformanceEntryType.LARGEST_CONTENTFUL_PAINT),
        ])

        clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

        expect(getViewUpdateCount()).toEqual(4)

        initialView = {
          end: getViewUpdate(1),
          init: getViewUpdate(0),
          last: getViewUpdate(3),
        }
        secondView = {
          init: getViewUpdate(2),
          last: getViewUpdate(2),
        }
      })

      it('should not be added on second view', () => {
        expect(secondView.last.initialViewMetrics).toEqual({})
      })

      it('should be added only on the initial view', () => {
        expect(initialView.last.initialViewMetrics).toEqual(
          jasmine.objectContaining({
            firstContentfulPaint: 123 as Duration,
            navigationTimings: jasmine.any(Object),
            largestContentfulPaint: {
              value: 789 as Duration,
              targetSelector: undefined,
              resourceUrl: undefined,
              subParts: {
                loadDelay: 0,
                loadTime: 0,
                renderDelay: 666,
              },
            },
          })
        )
      })

      it('should not update the initial view duration when updating it with new timings', () => {
        expect(initialView.end.duration).toBe(viewDuration)
        expect(initialView.last.duration).toBe(viewDuration)
      })

      it('should update the initial view loadingTime following the loadEventEnd value', () => {
        expect(initialView.last.commonViewMetrics.loadingTime).toEqual(jasmine.any(Number))
      })
    })
  })

  describe('route change view metrics (soft navigation)', () => {
    it('does not track LCP for route_change views when betaTrackSoftNavigations is disabled', () => {
      const { getViewUpdate, getViewUpdateCount, getViewCreate, getViewCreateCount, startView } = viewTest
      startView()
      clock.tick(0)

      notifyPerformanceEntries([
        createPerformanceEntry(RumPerformanceEntryType.SOFT_NAVIGATION, {
          interactionId: 7,
          getLargestInteractionContentfulPaint: () =>
            createPerformanceEntry(RumPerformanceEntryType.INTERACTION_CONTENTFUL_PAINT, {
              interactionId: 7,
              largestContentfulPaint: createPerformanceEntry(RumPerformanceEntryType.LARGEST_CONTENTFUL_PAINT),
            }),
        }),
      ])
      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

      const routeChangeViewId = getViewCreate(getViewCreateCount() - 1).id
      const routeChangeUpdate = getLatestUpdateForView(routeChangeViewId, getViewUpdate, getViewUpdateCount)!
      expect(routeChangeUpdate.loadingType).toBe(ViewLoadingType.ROUTE_CHANGE)
      expect(routeChangeUpdate.initialViewMetrics).toEqual({})
    })
  })
})

describe('view metrics when betaTrackSoftNavigations is true', () => {
  const lifeCycle = new LifeCycle()
  let clock: Clock
  let viewTest: ViewTest
  let notifyPerformanceEntries: (entries: RumPerformanceEntry[]) => void

  beforeEach(() => {
    clock = mockClock()
    ;({ notifyPerformanceEntries } = mockPerformanceObserver())
    viewTest = setupViewTest({ lifeCycle, partialConfig: { betaTrackSoftNavigations: true } })

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('tracks LCP for route_change views when betaTrackSoftNavigations is enabled and the browser supports it', () => {
    const { getViewUpdate, getViewUpdateCount, getViewCreate, getViewCreateCount, startView } = viewTest
    startView()
    clock.tick(0)

    notifyPerformanceEntries([
      createPerformanceEntry(RumPerformanceEntryType.SOFT_NAVIGATION, {
        startTime: clock.relative(0),
        interactionId: 7,
        getLargestInteractionContentfulPaint: () =>
          createPerformanceEntry(RumPerformanceEntryType.INTERACTION_CONTENTFUL_PAINT, {
            interactionId: 7,
            largestContentfulPaint: createPerformanceEntry(RumPerformanceEntryType.LARGEST_CONTENTFUL_PAINT, {
              startTime: clock.relative(200),
              size: 100,
            }),
          }),
      }),
    ])
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const routeChangeViewId = getViewCreate(getViewCreateCount() - 1).id
    const routeChangeUpdate = getLatestUpdateForView(routeChangeViewId, getViewUpdate, getViewUpdateCount)!
    expect(routeChangeUpdate.loadingType).toBe(ViewLoadingType.ROUTE_CHANGE)
    expect(routeChangeUpdate.initialViewMetrics.largestContentfulPaint?.value).toBe(200 as RelativeTime)
  })

  it('only counts layout shifts and interactions from the soft navigation onward for route_change views', () => {
    if (!isLayoutShiftSupported() || !isInteractionToNextPaintSupported()) {
      pending('CLS or INP web vital not supported')
    }
    const { getViewUpdate, getViewUpdateCount, getViewCreate, getViewCreateCount, startView } = viewTest
    startView()
    clock.tick(0)

    notifyPerformanceEntries([
      createPerformanceEntry(RumPerformanceEntryType.LAYOUT_SHIFT, { value: 0.1, navigationId: 1 }),
      createPerformanceEntry(RumPerformanceEntryType.LAYOUT_SHIFT, { value: 0.2, navigationId: 2 }),
      createPerformanceEntry(RumPerformanceEntryType.EVENT, {
        interactionId: 1,
        startTime: clock.relative(10),
        duration: 300 as Duration,
        navigationId: 1,
      }),
      createPerformanceEntry(RumPerformanceEntryType.EVENT, {
        interactionId: 2,
        startTime: clock.relative(20),
        duration: 100 as Duration,
        navigationId: 2,
      }),
    ])
    notifyPerformanceEntries([createPerformanceEntry(RumPerformanceEntryType.SOFT_NAVIGATION, { navigationId: 2 })])
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const routeChangeViewId = getViewCreate(getViewCreateCount() - 1).id
    const routeChangeUpdate = getLatestUpdateForView(routeChangeViewId, getViewUpdate, getViewUpdateCount)!
    expect(routeChangeUpdate.commonViewMetrics.cumulativeLayoutShift?.value).toBe(0.2)
    expect(routeChangeUpdate.commonViewMetrics.interactionToNextPaint?.value).toBe(100 as Duration)
  })

  it('does not track LCP for route_change views when the browser does not support the soft navigation API', () => {
    // Remove soft_navigation from the mocked supported entry types to simulate unsupported browser
    ;(window.PerformanceObserver as any).supportedEntryTypes = [RumPerformanceEntryType.RESOURCE]
    const { getViewUpdate, getViewUpdateCount, getViewCreate, getViewCreateCount, startView } = viewTest
    startView()
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const routeChangeViewId = getViewCreate(getViewCreateCount() - 1).id
    const routeChangeUpdate = getLatestUpdateForView(routeChangeViewId, getViewUpdate, getViewUpdateCount)!
    expect(routeChangeUpdate.loadingType).toBe(ViewLoadingType.ROUTE_CHANGE)
    expect(routeChangeUpdate.initialViewMetrics).toEqual({})
  })

  it("does not let a later route_change view steal an earlier, already-ended view's soft-navigation entry", () => {
    const { getViewUpdate, getViewUpdateCount, getViewCreate, startView } = viewTest

    // First route change: no soft-navigation entry ever fires for it (e.g. a programmatic pushState).
    startView()
    clock.tick(0)
    const firstRouteChangeViewId = getViewCreate(1).id

    // Second route change starts (ending the first view) and its interaction produces a soft nav.
    startView()
    clock.tick(0)
    notifyPerformanceEntries([
      createPerformanceEntry(RumPerformanceEntryType.SOFT_NAVIGATION, {
        interactionId: 42,
        getLargestInteractionContentfulPaint: () =>
          createPerformanceEntry(RumPerformanceEntryType.INTERACTION_CONTENTFUL_PAINT, {
            interactionId: 42,
            largestContentfulPaint: createPerformanceEntry(RumPerformanceEntryType.LARGEST_CONTENTFUL_PAINT, {
              size: 100,
            }),
          }),
      }),
    ])
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const latestUpdateForFirstView = getLatestUpdateForView(firstRouteChangeViewId, getViewUpdate, getViewUpdateCount)
    expect(latestUpdateForFirstView!.initialViewMetrics).toEqual({})
  })

  it('keeps the initial_load view metrics when betaTrackSoftNavigations is enabled', () => {
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    expect(viewTest.getViewUpdate(1).loadingType).toBe(ViewLoadingType.INITIAL_LOAD)
    expect(viewTest.getViewUpdate(1).initialViewMetrics.navigationTimings).toEqual(jasmine.any(Object))
  })
})

describe('view is active', () => {
  const lifeCycle = new LifeCycle()
  let viewTest: ViewTest

  beforeEach(() => {
    viewTest = setupViewTest({ lifeCycle })

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('should set initial view as active', () => {
    const { getViewUpdate } = viewTest

    expect(getViewUpdate(0).isActive).toBe(true)
  })

  it('should set old view as inactive and new one as active after a route change', () => {
    const { getViewUpdate, startView } = viewTest

    startView()

    expect(getViewUpdate(1).isActive).toBe(false)
    expect(getViewUpdate(2).isActive).toBe(true)
  })
})

describe('view custom timings', () => {
  const lifeCycle = new LifeCycle()
  let clock: Clock
  let viewTest: ViewTest

  beforeEach(() => {
    clock = mockClock()
    viewTest = setupViewTest({ lifeCycle, initialLocation: '/foo' })

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('should add custom timing to current view', () => {
    clock.tick(0) // run immediate timeouts (mostly for `trackNavigationTimings`)
    const { getViewUpdate, startView, addTiming } = viewTest

    startView()

    const currentViewId = getViewUpdate(2).id
    clock.tick(20)
    addTiming('foo')

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const view = getViewUpdate(3)
    expect(view.id).toEqual(currentViewId)
    expect(view.customTimings).toEqual({ foo: 20 as Duration })
  })

  it('should add multiple custom timings', () => {
    const { getViewUpdate, addTiming } = viewTest

    clock.tick(20)
    addTiming('foo')

    clock.tick(10)
    addTiming('bar')

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const view = getViewUpdate(1)
    expect(view.customTimings).toEqual({
      bar: clock.relative(30),
      foo: clock.relative(20),
    })
  })

  it('should update custom timing', () => {
    const { getViewUpdate, addTiming } = viewTest

    clock.tick(20)
    addTiming('foo')

    clock.tick(10)
    addTiming('bar')

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    let view = getViewUpdate(1)
    expect(view.customTimings).toEqual({
      bar: clock.relative(30),
      foo: clock.relative(20),
    })

    clock.tick(20)
    addTiming('foo')

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    view = getViewUpdate(2)
    expect(view.customTimings).toEqual({
      bar: clock.relative(30),
      foo: clock.relative(THROTTLE_VIEW_UPDATE_PERIOD + 50),
    })
  })

  it('should add custom timing with a specific timestamp', () => {
    const { getViewUpdate, addTiming } = viewTest

    clock.tick(1234)
    addTiming('foo', timeStampNow())

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    expect(getViewUpdate(1).customTimings).toEqual({
      foo: clock.relative(1234),
    })
  })

  it('should add custom timing with a specific relative time', () => {
    const { getViewUpdate, addTiming } = viewTest

    clock.tick(1234)
    addTiming('foo', relativeNow())

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    expect(getViewUpdate(1).customTimings).toEqual({
      foo: clock.relative(1234),
    })
  })

  it('should sanitized timing name', () => {
    const { getViewUpdate, addTiming } = viewTest

    const displaySpy = spyOn(display, 'warn')

    clock.tick(1234)
    addTiming('foo bar-qux.@zip_21%$*€👋', timeStampNow())

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    expect(getViewUpdate(1).customTimings).toEqual({
      'foo_bar-qux.@zip_21_$____': clock.relative(1234),
    })
    expect(displaySpy).toHaveBeenCalled()
  })

  it('should not add custom timing when the session has expired', () => {
    clock.tick(0) // run immediate timeouts (mostly for `trackNavigationTimings`)
    const { getViewUpdateCount, addTiming } = viewTest

    expireSession(lifeCycle)

    expect(getViewUpdateCount()).toBe(2)

    addTiming('foo', relativeNow())

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    expect(getViewUpdateCount()).toBe(2)
  })
})

describe('view metrics when trackViewMetricsManually is true', () => {
  const lifeCycle = new LifeCycle()
  let clock: Clock
  let viewTest: ViewTest
  let notifyPerformanceEntries: (entries: RumPerformanceEntry[]) => void

  beforeEach(() => {
    clock = mockClock()
    ;({ notifyPerformanceEntries } = mockPerformanceObserver())
    viewTest = setupViewTest({ lifeCycle, partialConfig: { trackViewMetricsManually: true } })

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('does not collect automatic view metrics but keeps the manual loading time', () => {
    const { getViewUpdate, getViewUpdateCount, setLoadingTime } = viewTest

    notifyPerformanceEntries([
      createPerformanceEntry(RumPerformanceEntryType.LAYOUT_SHIFT),
      createPerformanceEntry(RumPerformanceEntryType.PAINT),
    ])
    clock.tick(500)
    setLoadingTime()
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const lastUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(lastUpdate.initialViewMetrics).toEqual({})
    expect(lastUpdate.commonViewMetrics).toEqual({
      loadingTime: clock.relative(500),
    })
  })

  it('does not collect paint metrics when restoring from the BFCache', () => {
    const { getViewUpdate, getViewUpdateCount } = viewTest
    spyOn(window, 'requestAnimationFrame').and.callFake((callback: FrameRequestCallback) => {
      callback(performance.now())
      return 0
    })

    window.dispatchEvent(createNewEvent('pageshow', { persisted: true }))
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const lastUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(lastUpdate.loadingType).toBe(ViewLoadingType.BF_CACHE)
    expect(lastUpdate.initialViewMetrics).toEqual({})
    expect(lastUpdate.commonViewMetrics).toEqual({})
  })
})

describe('manual loading time', () => {
  const lifeCycle = new LifeCycle()
  let clock: Clock
  let viewTest: ViewTest

  beforeEach(() => {
    clock = mockClock()
    viewTest = setupViewTest({ lifeCycle })

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('should set loading time on the current view', () => {
    const { getViewUpdate, getViewUpdateCount, setLoadingTime } = viewTest

    clock.tick(500)
    setLoadingTime()

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const lastUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(lastUpdate.commonViewMetrics.loadingTime).toBe(clock.relative(500))
  })

  it('should overwrite loading time on subsequent calls (last-call-wins)', () => {
    const { getViewUpdate, getViewUpdateCount, setLoadingTime } = viewTest

    clock.tick(100)
    setLoadingTime()

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)
    const firstValue = getViewUpdate(getViewUpdateCount() - 1).commonViewMetrics.loadingTime

    clock.tick(200)
    setLoadingTime()

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const lastUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(lastUpdate.commonViewMetrics.loadingTime).not.toBe(firstValue)
  })

  it('should not set loading time when the session has expired', () => {
    clock.tick(0) // run immediate timeouts (mostly for `trackNavigationTimings`)
    const { getViewUpdateCount, setLoadingTime } = viewTest

    expireSession(lifeCycle)

    const previousCount = getViewUpdateCount()

    setLoadingTime()

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    expect(getViewUpdateCount()).toBe(previousCount)
  })

  it('should compute loading time relative to route-change view start', () => {
    const { getViewUpdate, getViewUpdateCount, startView, setLoadingTime } = viewTest

    clock.tick(2000)
    startView()

    clock.tick(500)
    setLoadingTime()

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const lastUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(lastUpdate.loadingType).toBe(ViewLoadingType.ROUTE_CHANGE)
    expect(lastUpdate.commonViewMetrics.loadingTime).toBe(500 as Duration)
  })

  it('should suppress auto-detected loading time after manual call', () => {
    const { getViewUpdate, getViewUpdateCount, setLoadingTime } = viewTest

    clock.tick(100)
    setLoadingTime()

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)
    const manualValue = getViewUpdate(getViewUpdateCount() - 1).commonViewMetrics.loadingTime

    clock.tick(PAGE_ACTIVITY_END_DELAY)

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const lastUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(lastUpdate.commonViewMetrics.loadingTime).toBe(manualValue)
  })

  it('should start with clean loading time state on new view', () => {
    const { getViewUpdate, getViewUpdateCount, startView, setLoadingTime } = viewTest

    clock.tick(100)
    setLoadingTime()

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    startView()

    clock.tick(200)
    setLoadingTime()

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const lastUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(lastUpdate.loadingType).toBe(ViewLoadingType.ROUTE_CHANGE)
    expect(lastUpdate.commonViewMetrics.loadingTime).toBeDefined()
  })

  it('should trigger a view update after setLoadingTime', () => {
    const { getViewUpdateCount, setLoadingTime } = viewTest

    const countBefore = getViewUpdateCount()

    setLoadingTime()

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    expect(getViewUpdateCount()).toBeGreaterThan(countBefore)
  })

  it('should stop auto-detection tracking after first manual loading time', () => {
    const { getViewUpdate, getViewUpdateCount, setLoadingTime } = viewTest

    clock.tick(100)
    setLoadingTime() // first call -- should stop auto-detection tracking

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)
    const firstValue = getViewUpdate(getViewUpdateCount() - 1).commonViewMetrics.loadingTime

    clock.tick(200)
    setLoadingTime() // second call

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)
    const secondValue = getViewUpdate(getViewUpdateCount() - 1).commonViewMetrics.loadingTime

    // Let page activity end fire (would set auto-detected loading time if tracking wasn't stopped)
    clock.tick(PAGE_ACTIVITY_END_DELAY)
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    // Auto-detection should not have replaced the second value
    const finalUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(finalUpdate.commonViewMetrics.loadingTime).toBe(secondValue)
    expect(finalUpdate.commonViewMetrics.loadingTime).not.toBe(firstValue)
  })

  it('should replace loading time on a route-change view with correct elapsed time', () => {
    const { getViewUpdate, getViewUpdateCount, startView, setLoadingTime } = viewTest

    clock.tick(2000) // 2s into session
    startView() // new route-change view starts

    clock.tick(300) // 300ms into new view
    setLoadingTime() // first manual set: 300ms from view start

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)
    const firstValue = getViewUpdate(getViewUpdateCount() - 1).commonViewMetrics.loadingTime

    clock.tick(200) // 200ms later (500ms + THROTTLE total from view start)
    setLoadingTime() // second call replaces previous value

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const lastUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(lastUpdate.loadingType).toBe(ViewLoadingType.ROUTE_CHANGE)
    expect(lastUpdate.commonViewMetrics.loadingTime).not.toBe(firstValue)
    // Loading time should be relative to view start, not time origin
    // Value = 300 + THROTTLE_VIEW_UPDATE_PERIOD + 200 (all ms from view start)
    expect(lastUpdate.commonViewMetrics.loadingTime).toBe((300 + THROTTLE_VIEW_UPDATE_PERIOD + 200) as Duration)
  })

  it('should allow multiple calls, each replacing the previous value (last-call-wins)', () => {
    const { getViewUpdate, getViewUpdateCount, setLoadingTime } = viewTest

    clock.tick(100)
    setLoadingTime() // first call: 100ms
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)
    const firstValue = getViewUpdate(getViewUpdateCount() - 1).commonViewMetrics.loadingTime

    clock.tick(200)
    setLoadingTime() // second call
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)
    const secondValue = getViewUpdate(getViewUpdateCount() - 1).commonViewMetrics.loadingTime

    clock.tick(300)
    setLoadingTime() // third call
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)
    const thirdValue = getViewUpdate(getViewUpdateCount() - 1).commonViewMetrics.loadingTime

    // Each value should be larger than the previous (more time elapsed)
    expect(secondValue).toBeGreaterThan(firstValue as number)
    expect(thirdValue).toBeGreaterThan(secondValue as number)
    // Final value should be the cumulative elapsed time from time origin (initial view uses clocksOrigin)
    expect(thirdValue).toBe(clock.relative(100 + THROTTLE_VIEW_UPDATE_PERIOD + 200 + THROTTLE_VIEW_UPDATE_PERIOD + 300))
  })
})

describe('start view', () => {
  const lifeCycle = new LifeCycle()
  let clock: Clock
  let viewTest: ViewTest

  beforeEach(() => {
    clock = mockClock()
    viewTest = setupViewTest({ lifeCycle })

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('should start a new view', () => {
    const { getViewUpdateCount, getViewUpdate, startView } = viewTest

    expect(getViewUpdateCount()).toBe(1)
    const initialViewId = getViewUpdate(0).id

    clock.tick(10)
    startView()

    expect(getViewUpdateCount()).toBe(3)

    expect(getViewUpdate(1).id).toBe(initialViewId)
    expect(getViewUpdate(1).isActive).toBe(false)
    expect(getViewUpdate(1).startClocks.relative).toBe(0 as RelativeTime)
    expect(getViewUpdate(1).duration).toBe(clock.relative(10))

    expect(getViewUpdate(2).id).not.toBe(initialViewId)
    expect(getViewUpdate(2).isActive).toBe(true)
    expect(getViewUpdate(2).startClocks.relative).toBe(clock.relative(10))
  })

  it('should name the view', () => {
    const { getViewUpdate, startView } = viewTest

    startView()
    startView({ name: 'foo' })
    startView({ name: 'bar' })

    expect(getViewUpdate(2).name).toBeUndefined()
    expect(getViewUpdate(4).name).toBe('foo')
    expect(getViewUpdate(6).name).toBe('bar')
  })

  it('should have service and version', () => {
    const { getViewUpdate, startView } = viewTest

    startView()
    startView({ service: 'service 1', version: 'version 1' })
    startView({ service: 'service 2', version: 'version 2' })

    expect(getViewUpdate(2)).toEqual(
      jasmine.objectContaining({
        service: 'app-id',
        version: undefined,
      })
    )
    expect(getViewUpdate(4)).toEqual(
      jasmine.objectContaining({
        service: 'service 1',
        version: 'version 1',
      })
    )
    expect(getViewUpdate(6)).toEqual(
      jasmine.objectContaining({
        service: 'service 2',
        version: 'version 2',
      })
    )
  })

  it('should fall back to the configured service/version when they are null', () => {
    const { getViewUpdate, startView } = viewTest

    startView({ service: null, version: null })
    expect(getViewUpdate(2)).toEqual(
      jasmine.objectContaining({
        service: 'app-id',
        version: undefined,
      })
    )
  })

  it('should use the provided clock to stop the current view and start the new one', () => {
    const { getViewUpdate, startView } = viewTest

    clock.tick(100)
    startView({ name: 'foo' }, relativeToClocks(50 as RelativeTime))

    expect(getViewUpdate(1).duration).toBe(50 as Duration)
    expect(getViewUpdate(2).startClocks.relative).toBe(50 as RelativeTime)
  })

  it('should create view with handling stack', () => {
    const { startView, getViewUpdate } = viewTest

    startView({ name: 'foo', handlingStack: 'Error\n    at foo\n    at bar' })

    // The new view is at index 2 (after the initial view end and the new view start)
    expect(getViewUpdate(2).handlingStack).toBe('Error\n    at foo\n    at bar')
  })
})

describe('view event count', () => {
  const lifeCycle = new LifeCycle()
  let clock: Clock
  let viewTest: ViewTest

  beforeEach(() => {
    clock = mockClock()

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('should be updated when notified with a RUM_EVENT_COLLECTED event', () => {
    viewTest = setupViewTest({ lifeCycle })
    const { getViewUpdate, getViewUpdateCount } = viewTest

    lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeActionEvent())

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    expect(getViewUpdate(getViewUpdateCount() - 1).eventCounts.actionCount).toBe(1)
  })

  it('should take child events occurring on view end into account', () => {
    viewTest = setupViewTest({ lifeCycle, initialLocation: 'http://foo.com' })
    const { getViewUpdate, getViewUpdateCount } = viewTest

    lifeCycle.subscribe(LifeCycleEventType.VIEW_ENDED, () => {
      lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeActionEvent())
    })

    viewTest.changeLocation('/bar')

    expect(getViewUpdate(getViewUpdateCount() - 2).eventCounts.actionCount).toBe(1)
  })

  it('should be updated for 5 min after view end', () => {
    viewTest = setupViewTest({ lifeCycle })
    const { getViewUpdate, getViewUpdateCount, getViewCreateCount, startView } = viewTest
    startView()
    expect(getViewCreateCount()).toEqual(2)
    const firstView = getViewUpdate(0)

    clock.tick(KEEP_TRACKING_AFTER_VIEW_DELAY - 1)

    lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, {
      type: RumEventType.RESOURCE,
      view: { id: firstView.id },
    } as AssembledRumEvent)

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const latestUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(latestUpdate.id).toEqual(firstView.id)
    expect(latestUpdate.eventCounts.resourceCount).toEqual(1)
  })

  it('should not be updated 5 min after view end', () => {
    viewTest = setupViewTest({ lifeCycle })
    const { getViewUpdate, getViewUpdateCount, getViewCreateCount, startView } = viewTest
    startView()
    expect(getViewCreateCount()).toEqual(2)
    const firstView = getViewUpdate(0)

    clock.tick(KEEP_TRACKING_AFTER_VIEW_DELAY)

    lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, {
      type: RumEventType.RESOURCE,
      view: { id: firstView.id },
    } as AssembledRumEvent)

    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const latestUpdate = getViewUpdate(getViewUpdateCount() - 1)
    expect(latestUpdate.id).not.toEqual(firstView.id)
  })

  function createFakeActionEvent() {
    return {
      type: RumEventType.ACTION,
      action: {},
      view: viewTest.getLatestViewContext(),
    } as AssembledRumEvent
  }

  describe('view specific context', () => {
    it('should update view context if startView has context parameter', () => {
      viewTest = setupViewTest({ lifeCycle })
      const { getViewUpdate, startView } = viewTest

      startView({ context: { foo: 'bar' } })
      expect(getViewUpdate(2).context).toEqual({ foo: 'bar' })
    })

    it('should replace current context set on view event', () => {
      viewTest = setupViewTest({ lifeCycle })
      const { getViewUpdate, startView } = viewTest

      startView({ context: { foo: 'bar' } })
      expect(getViewUpdate(2).context).toEqual({ foo: 'bar' })

      startView({ context: { bar: 'baz' } })
      expect(getViewUpdate(4).context).toEqual({ bar: 'baz' })
    })

    it('should set view context with setViewContext', () => {
      viewTest = setupViewTest({ lifeCycle })
      const { getViewUpdate, setViewContext } = viewTest

      setViewContext({ foo: 'bar' })
      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

      expect(getViewUpdate(1).context).toEqual({ foo: 'bar' })
    })

    it('should set view context with setViewContextProperty', () => {
      viewTest = setupViewTest({ lifeCycle })
      const { getViewUpdate, setViewContextProperty } = viewTest

      setViewContextProperty('foo', 'bar')
      clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

      expect(getViewUpdate(1).context).toEqual({ foo: 'bar' })
    })

    it('should get view context with getViewContext', () => {
      viewTest = setupViewTest({ lifeCycle })
      const { getViewContext, setViewContextProperty } = viewTest

      setViewContextProperty('foo', 'bar')
      expect(getViewContext()).toEqual({ foo: 'bar' })
    })
  })

  describe('set view name', () => {
    it('should set an undefined view name', () => {
      viewTest = setupViewTest({ lifeCycle })

      const { getViewUpdate, startView, setViewName } = viewTest

      startView()
      setViewName('foo')
      expect(getViewUpdate(3).name).toEqual('foo')
    })

    it('should set a defined view name', () => {
      viewTest = setupViewTest({ lifeCycle })

      const { getViewUpdate, startView, setViewName } = viewTest

      startView({ name: 'initial view name' })
      setViewName('foo')
      expect(getViewUpdate(3).name).toEqual('foo')
    })
  })
})

describe('service and version', () => {
  const lifeCycle = new LifeCycle()
  let viewTest: ViewTest

  beforeEach(() => {
    mockClock()

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('should come from the init configuration by default', () => {
    viewTest = setupViewTest({ lifeCycle, partialConfig: { service: 'service', version: 'version' } })

    const { getViewUpdate } = viewTest

    expect(getViewUpdate(0).service).toEqual('service')
    expect(getViewUpdate(0).version).toEqual('version')
  })

  it('should come from the view option if defined', () => {
    viewTest = setupViewTest(
      { lifeCycle, partialConfig: { service: 'service', version: 'version' } },
      {
        service: 'view service',
        version: 'view version',
      }
    )

    const { getViewUpdate } = viewTest

    expect(getViewUpdate(0).service).toEqual('view service')
    expect(getViewUpdate(0).version).toEqual('view version')
  })
})

describe('BFCache views', () => {
  const lifeCycle = new LifeCycle()
  let viewTest: ViewTest

  beforeEach(() => {
    viewTest = setupViewTest({ lifeCycle })

    registerCleanupTask(() => {
      viewTest.stop()
    })
  })

  it('should create a new "bf_cache" view when restoring from the BFCache', () => {
    const { getViewCreateCount, getViewEndCount, getViewUpdate, getViewUpdateCount } = viewTest

    expect(getViewCreateCount()).toBe(1)
    expect(getViewEndCount()).toBe(0)

    const event = createNewEvent('pageshow', { persisted: true })

    window.dispatchEvent(event)

    expect(getViewEndCount()).toBe(1)
    expect(getViewCreateCount()).toBe(2)
    expect(getViewUpdate(getViewUpdateCount() - 1).loadingType).toBe(ViewLoadingType.BF_CACHE)
  })
})
