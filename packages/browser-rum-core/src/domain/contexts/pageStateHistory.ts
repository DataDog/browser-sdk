import { elapsed, toServerDuration, relativeNow } from '@datadog/js-core/time'
import type { Duration, RelativeTime } from '@datadog/js-core/time'
import { SKIPPED } from '@datadog/js-core/assembly'
import { globalObject, noop } from '@datadog/js-core/util'
import {
  createValueHistory,
  ExperimentalFeature,
  isExperimentalFeatureEnabled,
  PageExitReason,
  SESSION_TIME_OUT_DELAY,
} from '@datadog/browser-core'
import { addEventListeners, DOM_EVENT } from '@datadog/js-core/dom'
import { supportPerformanceTimingEvent, RumPerformanceEntryType } from '../../browser/performanceObservable'
import type { PageStateServerEntry } from '../../rawRumEvent.types'
import { RumEventType } from '../../rawRumEvent.types'
import type { AssembleHook, DefaultRumEventAttributes } from '../hooks'
import type { LifeCycle } from '../lifeCycle'
import { LifeCycleEventType } from '../lifeCycle'

// Arbitrary value to cap number of element for memory consumption in the browser
export const MAX_PAGE_STATE_ENTRIES = 4000
// Arbitrary value to cap number of element for backend & to save bandwidth
export const MAX_PAGE_STATE_ENTRIES_SELECTABLE = 500

export const PAGE_STATE_CONTEXT_TIME_OUT_DELAY = SESSION_TIME_OUT_DELAY

export const enum PageState {
  ACTIVE = 'active',
  PASSIVE = 'passive',
  HIDDEN = 'hidden',
  FROZEN = 'frozen',
  TERMINATED = 'terminated',
}

export interface PageStateEntry {
  state: PageState
  startTime: RelativeTime
}

export interface PageStateHistory {
  wasInPageStateDuringPeriod: (state: PageState, startTime: RelativeTime, duration: Duration) => boolean
  addPageState(nextPageState: PageState, startTime?: RelativeTime): void
  stop: () => void
}

function isExitStateRecordedOnUrgentFlush(lifeCycle: LifeCycle | undefined): lifeCycle is LifeCycle {
  return (
    // Only startRum passes a lifeCycle; without one, only the DOM listener records page states.
    lifeCycle !== undefined &&
    // The experimental feature gates the page exit view update.
    isExperimentalFeatureEnabled(ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT)
  )
}

export function startPageStateHistory(
  assembleHook: AssembleHook,
  maxPageStateEntriesSelectable = MAX_PAGE_STATE_ENTRIES_SELECTABLE,
  lifeCycle?: LifeCycle
): PageStateHistory {
  // Without a window (e.g. in a Web Worker), there are no page lifecycle events to track.
  if (!globalObject.window) {
    return { wasInPageStateDuringPeriod: () => false, addPageState: noop, stop: noop }
  }

  const pageStateEntryHistory = createValueHistory<PageStateEntry>({
    expireDelay: PAGE_STATE_CONTEXT_TIME_OUT_DELAY,
    maxEntries: MAX_PAGE_STATE_ENTRIES,
  })

  let currentPageState: PageState

  if (supportPerformanceTimingEvent(RumPerformanceEntryType.VISIBILITY_STATE)) {
    const visibilityEntries = performance.getEntriesByType(RumPerformanceEntryType.VISIBILITY_STATE)

    visibilityEntries.forEach((entry) => {
      const state = entry.name === 'hidden' ? PageState.HIDDEN : PageState.ACTIVE
      addPageState(state, entry.startTime as RelativeTime)
    })
  }

  addPageState(getPageState(), relativeNow())

  const { stop: stopEventListeners } = addEventListeners(
    window,
    [
      DOM_EVENT.PAGE_SHOW,
      DOM_EVENT.FOCUS,
      DOM_EVENT.BLUR,
      DOM_EVENT.VISIBILITY_CHANGE,
      DOM_EVENT.RESUME,
      DOM_EVENT.FREEZE,
      DOM_EVENT.PAGE_HIDE,
    ],
    (event) => {
      const nextPageState = computePageState(event)
      if (isOverriddenByPageExit(currentPageState, nextPageState, event.type)) {
        return
      }
      addPageState(nextPageState, event.timeStamp as RelativeTime)
    },
    { capture: true }
  )

  // Record the exit state before trackViews builds its page exit view update in the same urgent flush.
  // The DOM listener above can run too late, because the page exit observable listens first.
  const urgentFlushSubscription = isExitStateRecordedOnUrgentFlush(lifeCycle)
    ? lifeCycle.subscribe(LifeCycleEventType.PREPARE_URGENT_FLUSH, (reason) => {
        let nextPageState: PageState
        let eventType: DOM_EVENT
        switch (reason) {
          case PageExitReason.HIDDEN:
            nextPageState = PageState.HIDDEN
            eventType = DOM_EVENT.VISIBILITY_CHANGE
            break
          case PageExitReason.FROZEN:
            nextPageState = PageState.FROZEN
            eventType = DOM_EVENT.FREEZE
            break
          case PageExitReason.PAGE_TERMINATED:
            // Emitted only for a pagehide that does not enter the back/forward cache.
            nextPageState = PageState.TERMINATED
            eventType = DOM_EVENT.PAGE_HIDE
            break
          default:
            // before_unload and non-exit flushes add no page state.
            return
        }
        if (isOverriddenByPageExit(currentPageState, nextPageState, eventType)) {
          return
        }
        addPageState(nextPageState)
      })
    : undefined

  function addPageState(nextPageState: PageState, startTime = relativeNow()) {
    if (nextPageState === currentPageState) {
      return
    }

    currentPageState = nextPageState
    pageStateEntryHistory.closeActive(startTime)
    pageStateEntryHistory.add({ state: currentPageState, startTime }, startTime)
  }

  function wasInPageStateDuringPeriod(state: PageState, startTime: RelativeTime, duration: Duration) {
    return pageStateEntryHistory.findAll(startTime, duration).some((pageState) => pageState.state === state)
  }

  assembleHook.register(({ startTime, duration = 0 as Duration, eventType }): DefaultRumEventAttributes | SKIPPED => {
    if (eventType === RumEventType.VIEW) {
      const pageStates = pageStateEntryHistory.findAll(startTime, duration)
      return {
        type: eventType,
        _dd: { page_states: processPageStates(pageStates, startTime, maxPageStateEntriesSelectable) },
      }
    }

    if (eventType === RumEventType.ACTION || eventType === RumEventType.ERROR) {
      return {
        type: eventType,
        view: { in_foreground: wasInPageStateDuringPeriod(PageState.ACTIVE, startTime, 0 as Duration) },
      }
    }

    return SKIPPED
  })

  return {
    wasInPageStateDuringPeriod,
    addPageState,
    stop: () => {
      stopEventListeners()
      urgentFlushSubscription?.unsubscribe()
      pageStateEntryHistory.stop()
    },
  }
}

function processPageStates(
  pageStateEntries: PageStateEntry[],
  eventStartTime: RelativeTime,
  maxPageStateEntriesSelectable: number
): PageStateServerEntry[] | undefined {
  if (pageStateEntries.length === 0) {
    return
  }

  return pageStateEntries
    .slice(-maxPageStateEntriesSelectable)
    .reverse()
    .map(({ state, startTime }) => ({
      state,
      start: toServerDuration(elapsed(eventStartTime, startTime)),
    }))
}

/**
 * With view_update_on_page_exit, keeps the exit state as the last page state.
 */
function isOverriddenByPageExit(currentPageState: PageState, nextPageState: PageState, eventType: DOM_EVENT) {
  if (!isExperimentalFeatureEnabled(ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT)) {
    return false
  }
  // Nothing follows terminated: Chrome still fires visibilitychange after pagehide when a tab closes or reloads.
  if (currentPageState === PageState.TERMINATED) {
    return true
  }
  // A frozen page is already hidden: entering the back/forward cache can fire visibilitychange after pagehide.
  // resume and pageshow still record the state, so a page that runs again is tracked as before.
  return (
    currentPageState === PageState.FROZEN &&
    nextPageState === PageState.HIDDEN &&
    eventType === DOM_EVENT.VISIBILITY_CHANGE
  )
}

function computePageState(event: Event & { type: DOM_EVENT }) {
  if (event.type === DOM_EVENT.FREEZE) {
    return PageState.FROZEN
  } else if (event.type === DOM_EVENT.PAGE_HIDE) {
    return (event as PageTransitionEvent).persisted ? PageState.FROZEN : PageState.TERMINATED
  }
  return getPageState()
}

function getPageState() {
  if (document.visibilityState === 'hidden') {
    return PageState.HIDDEN
  }

  if (document.hasFocus()) {
    return PageState.ACTIVE
  }

  return PageState.PASSIVE
}
