import type { RelativeTime, Duration, ServerDuration, ClocksState } from '@datadog/js-core/time'
import { elapsed, relativeNow, timeStampNow } from '@datadog/js-core/time'
import { addExperimentalFeatures, ExperimentalFeature, PageExitReason } from '@datadog/browser-core'
import { createHook } from '@datadog/js-core/assembly'
import { DOM_EVENT } from '@datadog/js-core/dom'
import type { Clock } from '../../../../browser-core/test'
import {
  createNewEvent,
  mockClock,
  registerCleanupTask,
  restorePageVisibility,
  setPageVisibility,
} from '../../../../browser-core/test'
import { createPerformanceEntry, mockPerformanceObserver } from '../../../test'
import { RumEventType } from '../../rawRumEvent.types'
import * as performanceObservable from '../../browser/performanceObservable'
import type { AssembleHook, AssembleHookParams } from '../hooks'
import { LifeCycle, LifeCycleEventType } from '../lifeCycle'
import { computeViewDuration } from '../view/trackViews'
import type { PageStateHistory } from './pageStateHistory'
import { PageState, startPageStateHistory } from './pageStateHistory'

describe('pageStateHistory', () => {
  let clock: Clock
  let hook: AssembleHook

  beforeEach(() => {
    clock = mockClock()
    hook = createHook()
  })

  describe('wasInPageStateDuringPeriod', () => {
    let pageStateHistory: PageStateHistory

    beforeEach(() => {
      mockPerformanceObserver()
      pageStateHistory = startPageStateHistory(new LifeCycle(), hook)
      registerCleanupTask(pageStateHistory.stop)
    })

    it('should return true if the page was in the given state during the given period', () => {
      pageStateHistory.addPageState(PageState.ACTIVE)
      clock.tick(10)
      pageStateHistory.addPageState(PageState.PASSIVE)
      clock.tick(10)
      pageStateHistory.addPageState(PageState.HIDDEN)
      clock.tick(10)

      expect(pageStateHistory.wasInPageStateDuringPeriod(PageState.PASSIVE, clock.relative(0), 30 as Duration)).toEqual(
        true
      )
    })

    it('should return false if the page was not in the given state during the given period', () => {
      pageStateHistory.addPageState(PageState.ACTIVE)
      clock.tick(10)
      pageStateHistory.addPageState(PageState.PASSIVE)
      clock.tick(10)
      pageStateHistory.addPageState(PageState.HIDDEN)
      clock.tick(10)

      expect(pageStateHistory.wasInPageStateDuringPeriod(PageState.FROZEN, clock.relative(0), 30 as Duration)).toEqual(
        false
      )
    })

    it('should return false if there was no page state during the given period', () => {
      // pageStateHistory is initialized with the current page state
      // look for a period before the initialization to make sure there is no page state
      expect(
        pageStateHistory.wasInPageStateDuringPeriod(PageState.ACTIVE, clock.relative(-40), 30 as Duration)
      ).toEqual(false)
    })
  })

  describe('assemble hook', () => {
    describe('for view events', () => {
      let pageStateHistory: PageStateHistory

      beforeEach(() => {
        mockPerformanceObserver()
        pageStateHistory = startPageStateHistory(new LifeCycle(), hook)
        registerCleanupTask(pageStateHistory.stop)
      })

      it('should add the correct page states for the given time period', () => {
        pageStateHistory.addPageState(PageState.ACTIVE)

        clock.tick(10)
        pageStateHistory.addPageState(PageState.PASSIVE)

        clock.tick(10)
        pageStateHistory.addPageState(PageState.HIDDEN)

        clock.tick(10)
        pageStateHistory.addPageState(PageState.FROZEN)

        clock.tick(10)
        pageStateHistory.addPageState(PageState.TERMINATED)

        /*
      page state time    0     10    20    30    40
      event time                  15<-------->35
      */
        const defaultRumEventAttributes = hook.trigger({
          eventType: 'view',
          startTime: clock.relative(15),
          duration: 20 as Duration,
        } as AssembleHookParams)

        expect(defaultRumEventAttributes).toEqual({
          type: 'view',
          _dd: {
            page_states: [
              {
                state: PageState.PASSIVE,
                start: -5000000 as ServerDuration,
              },
              {
                state: PageState.HIDDEN,
                start: 5000000 as ServerDuration,
              },
              {
                state: PageState.FROZEN,
                start: 15000000 as ServerDuration,
              },
            ],
          },
        })
      })

      it('should add the current state when starting', () => {
        const defaultRumEventAttributes = hook.trigger({
          eventType: 'view',
          startTime: clock.relative(0),
          duration: 10 as Duration,
        } as AssembleHookParams)
        expect(defaultRumEventAttributes).toEqual({
          type: 'view',
          _dd: { page_states: jasmine.any(Array) },
        })
      })

      it('should not add the page state if the time period is out of history bounds', () => {
        const defaultRumEventAttributes = hook.trigger({
          eventType: 'view',
          startTime: clock.relative(-10),
          duration: 0 as Duration,
        } as AssembleHookParams)

        expect(defaultRumEventAttributes).toEqual({
          type: 'view',
          _dd: { page_states: undefined },
        })
      })

      it('should limit the number of page states added', () => {
        pageStateHistory.stop()
        const maxPageStateEntriesSelectable = 1
        pageStateHistory = startPageStateHistory(new LifeCycle(), hook, maxPageStateEntriesSelectable)
        registerCleanupTask(pageStateHistory.stop)

        pageStateHistory.addPageState(PageState.ACTIVE)
        clock.tick(10)
        pageStateHistory.addPageState(PageState.PASSIVE)

        const defaultRumEventAttributes = hook.trigger({
          eventType: 'view',
          startTime: clock.relative(0),
          duration: Infinity as Duration,
        } as AssembleHookParams)

        expect(defaultRumEventAttributes).toEqual({
          type: 'view',
          _dd: {
            page_states: [
              {
                state: PageState.PASSIVE,
                start: 0 as ServerDuration,
              },
            ],
          },
        })
      })
    })
  })
  ;[RumEventType.ACTION, RumEventType.ERROR].forEach((eventType) => {
    describe(`for ${eventType} events`, () => {
      let pageStateHistory: PageStateHistory

      beforeEach(() => {
        mockPerformanceObserver()
        pageStateHistory = startPageStateHistory(new LifeCycle(), hook)
        registerCleanupTask(pageStateHistory.stop)
      })

      it('should add in_foreground: true when the page is active', () => {
        pageStateHistory.addPageState(PageState.ACTIVE)

        const defaultRumEventAttributes = hook.trigger({
          eventType,
          startTime: clock.relative(0),
          duration: 0 as Duration,
        } as AssembleHookParams)

        expect(defaultRumEventAttributes).toEqual({
          type: eventType,
          view: { in_foreground: true },
        })
      })

      it('should add in_foreground: false when the page is not active', () => {
        pageStateHistory.addPageState(PageState.HIDDEN)

        const defaultRumEventAttributes = hook.trigger({
          eventType,
          startTime: clock.relative(0),
          duration: 0 as Duration,
        } as AssembleHookParams)

        expect(defaultRumEventAttributes).toEqual({
          type: eventType,
          view: { in_foreground: false },
        })
      })
    })
  })

  describe('initialization with visibility-state backfill', () => {
    let pageStateHistory: PageStateHistory

    afterEach(() => {
      if (pageStateHistory) {
        pageStateHistory.stop()
      }
    })

    it('should backfill history if visibility-state is supported and entries exist', () => {
      const { notifyPerformanceEntries } = mockPerformanceObserver({
        supportedEntryTypes: [performanceObservable.RumPerformanceEntryType.VISIBILITY_STATE],
      })

      notifyPerformanceEntries([
        createPerformanceEntry(performanceObservable.RumPerformanceEntryType.VISIBILITY_STATE, {
          name: 'visible',
          startTime: 5 as RelativeTime,
        }),
        createPerformanceEntry(performanceObservable.RumPerformanceEntryType.VISIBILITY_STATE, {
          name: 'hidden',
          startTime: 15 as RelativeTime,
        }),
      ])

      pageStateHistory = startPageStateHistory(new LifeCycle(), hook)
      registerCleanupTask(pageStateHistory.stop)

      expect(pageStateHistory.wasInPageStateDuringPeriod(PageState.ACTIVE, 5 as RelativeTime, 5 as Duration)).toBeTrue()
      expect(
        pageStateHistory.wasInPageStateDuringPeriod(PageState.HIDDEN, 15 as RelativeTime, 5 as Duration)
      ).toBeTrue()
    })

    it('should not backfill if visibility-state is not supported', () => {
      mockPerformanceObserver({
        supportedEntryTypes: [],
      })

      pageStateHistory = startPageStateHistory(new LifeCycle(), hook)
      registerCleanupTask(pageStateHistory.stop)

      expect(
        pageStateHistory.wasInPageStateDuringPeriod(PageState.ACTIVE, 5 as RelativeTime, 5 as Duration)
      ).toBeFalse()
    })
  })

  describe('page exit', () => {
    ;[
      { reason: PageExitReason.HIDDEN, state: PageState.HIDDEN },
      { reason: PageExitReason.FROZEN, state: PageState.FROZEN },
      { reason: PageExitReason.PAGE_TERMINATED, state: PageState.TERMINATED },
    ].forEach(({ reason, state }) => {
      it(`ends the page states of a view assembled later in the ${reason} urgent flush with ${state}`, () => {
        addExperimentalFeatures([ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT])
        const lifeCycle = new LifeCycle()
        const pageStateHistory = startPageStateHistory(lifeCycle, hook)
        registerCleanupTask(pageStateHistory.stop)
        // trackViews subscribes after pageStateHistory (startRum creates it first) and assembles its
        // view update inside the same urgent flush, so it must already see the exit state.
        let pageStates: Array<{ state: PageState }> | undefined
        const subscription = lifeCycle.subscribe(LifeCycleEventType.PREPARE_URGENT_FLUSH, () => {
          const attributes = hook.trigger({
            eventType: 'view',
            startTime: clock.relative(0),
            duration: 10 as Duration,
          } as AssembleHookParams) as unknown as { _dd: { page_states: Array<{ state: PageState }> } }
          pageStates = attributes._dd.page_states
        })
        registerCleanupTask(() => subscription.unsubscribe())

        clock.tick(10)
        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, reason)

        expect(pageStates?.[pageStates.length - 1].state).toBe(state)
      })

      it(`records ${state} on the ${reason} urgent flush with view_update_on_page_exit`, () => {
        addExperimentalFeatures([ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT])
        const lifeCycle = new LifeCycle()
        const pageStateHistory = startPageStateHistory(lifeCycle, hook)
        registerCleanupTask(pageStateHistory.stop)

        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, reason)

        expect(pageStateHistory.wasInPageStateDuringPeriod(state, clock.relative(0), 0 as Duration)).toBe(true)
      })

      it(`does not record ${state} on the ${reason} urgent flush by default`, () => {
        const lifeCycle = new LifeCycle()
        const pageStateHistory = startPageStateHistory(lifeCycle, hook)
        registerCleanupTask(pageStateHistory.stop)

        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, reason)

        expect(pageStateHistory.wasInPageStateDuringPeriod(state, clock.relative(0), 0 as Duration)).toBe(false)
      })
    })

    describe('when the system clock is behind the monotonic clock', () => {
      // A view started with the test: its update ends where trackViews says it ends.
      const viewStartClocks = (): ClocksState => ({ relative: clock.relative(0), timeStamp: clock.timeStamp(0) })

      function getViewPageStates(duration: Duration) {
        const attributes = hook.trigger({
          eventType: 'view',
          startTime: clock.relative(0),
          duration,
        } as AssembleHookParams) as unknown as { _dd: { page_states: Array<{ state: PageState }> } }
        return attributes._dd.page_states.map(({ state }) => state)
      }

      beforeEach(() => {
        addExperimentalFeatures([ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT])
        const lifeCycle = new LifeCycle()
        const pageStateHistory = startPageStateHistory(lifeCycle, hook)
        registerCleanupTask(pageStateHistory.stop)

        clock.tick(10)
        // Date.now() steps back 1 ms while performance.now() carries on.
        clock.jumpSystemClock(-1)
        lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.HIDDEN)
      })

      it('should end the page states of the page exit view update with the exit state', () => {
        const pageStates = getViewPageStates(computeViewDuration(viewStartClocks()))

        expect(pageStates[pageStates.length - 1]).toBe(PageState.HIDDEN)
      })

      it('should leave the exit state out of a view update measured with the system clock only', () => {
        const pageStates = getViewPageStates(elapsed(viewStartClocks().timeStamp, timeStampNow()))

        expect(pageStates).not.toContain(PageState.HIDDEN)
      })
    })

    describe('page states after the exit', () => {
      let lifeCycle: LifeCycle

      function startHistory() {
        mockPerformanceObserver()
        lifeCycle = new LifeCycle()
        const pageStateHistory = startPageStateHistory(lifeCycle, hook)
        registerCleanupTask(pageStateHistory.stop)
        registerCleanupTask(restorePageVisibility)
      }

      function getPageStates() {
        const attributes = hook.trigger({
          eventType: 'view',
          startTime: clock.relative(0),
          duration: Infinity as Duration,
        } as AssembleHookParams) as unknown as { _dd: { page_states: Array<{ state: PageState }> } }
        return attributes._dd.page_states.map(({ state }) => state)
      }

      // The event is timed with the mocked clock: the browser's own timeStamp can be earlier than
      // clock.relative(0), which would leave the entry out of the view. It is dispatched on document:
      // the pageStateHistory capture listener on window still sees it, but the other listeners on
      // window (such as the test runner's) are not told that the page exits.
      function dispatchPageEvent(eventName: DOM_EVENT, properties: { [name: string]: unknown } = {}) {
        clock.tick(1)
        document.dispatchEvent(createNewEvent(eventName, { timeStamp: relativeNow(), ...properties }))
      }

      function hidePage() {
        setPageVisibility('hidden')
        dispatchPageEvent(DOM_EVENT.VISIBILITY_CHANGE)
      }

      describe('with view_update_on_page_exit', () => {
        beforeEach(() => {
          addExperimentalFeatures([ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT])
          startHistory()
        })

        it('should keep terminated as the last page state when the page is hidden after pagehide', () => {
          dispatchPageEvent(DOM_EVENT.PAGE_HIDE, { persisted: false })
          hidePage()
          lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.HIDDEN)

          const pageStates = getPageStates()
          expect(pageStates[pageStates.length - 1]).toBe(PageState.TERMINATED)
        })

        it('should keep frozen as the last page state when the page is hidden after entering the back/forward cache', () => {
          dispatchPageEvent(DOM_EVENT.PAGE_HIDE, { persisted: true })
          hidePage()
          lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.HIDDEN)

          const pageStates = getPageStates()
          expect(pageStates[pageStates.length - 1]).toBe(PageState.FROZEN)
        })

        it('should record hidden when a frozen page resumes while hidden', () => {
          hidePage()
          dispatchPageEvent(DOM_EVENT.FREEZE)
          dispatchPageEvent(DOM_EVENT.RESUME)

          expect(getPageStates().slice(-3)).toEqual([PageState.HIDDEN, PageState.FROZEN, PageState.HIDDEN])
        })
      })

      it('should record hidden after terminated by default', () => {
        startHistory()

        dispatchPageEvent(DOM_EVENT.PAGE_HIDE, { persisted: false })
        hidePage()

        expect(getPageStates().slice(-2)).toEqual([PageState.TERMINATED, PageState.HIDDEN])
      })
    })
  })
})
