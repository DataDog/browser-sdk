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
      addPageStateUnlessPageExited(computePageState(event), event.type, event.timeStamp as RelativeTime)
    },
    { capture: true }
  )

  // Record the exit state here, before later subscribers such as trackViews build the view update
  // in the same urgent flush. The DOM listener above can run too late: the page exit observable
  // registers its visibilitychange and freeze listeners first, and for pagehide the order would rely
  // on capture listeners running first at the target.
  const urgentFlushSubscription =
    lifeCycle && isExperimentalFeatureEnabled(ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT)
      ? lifeCycle.subscribe(LifeCycleEventType.PREPARE_URGENT_FLUSH, (reason) => {
          if (reason === PageExitReason.HIDDEN) {
            addPageStateUnlessPageExited(PageState.HIDDEN, DOM_EVENT.VISIBILITY_CHANGE)
          } else if (reason === PageExitReason.FROZEN) {
            addPageStateUnlessPageExited(PageState.FROZEN, DOM_EVENT.FREEZE)
          } else if (reason === PageExitReason.PAGE_TERMINATED) {
            // Emitted only for a pagehide that does not enter the back/forward cache.
            addPageStateUnlessPageExited(PageState.TERMINATED, DOM_EVENT.PAGE_HIDE)
          }
        })
      : undefined

  function addPageStateUnlessPageExited(nextPageState: PageState, eventType: DOM_EVENT, startTime?: RelativeTime) {
    if (!isOverriddenByPageExit(currentPageState, nextPageState, eventType)) {
      addPageState(nextPageState, startTime)
    }
  }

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
 *
 * Nothing follows `terminated`: the page is being discarded, but Chrome still fires `visibilitychange`
 * after `pagehide` when a tab closes or reloads.
 *
 * A `visibilitychange` to hidden does not follow `frozen`: entering the back/forward cache can fire it
 * after `pagehide`, and a frozen page is already hidden. A `resume` or `pageshow` still records the
 * state, so a page that runs again is tracked as before.
 */
function isOverriddenByPageExit(currentPageState: PageState, nextPageState: PageState, eventType: DOM_EVENT) {
  if (!isExperimentalFeatureEnabled(ExperimentalFeature.VIEW_UPDATE_ON_PAGE_EXIT)) {
    return false
  }
  if (currentPageState === PageState.TERMINATED) {
    return true
  }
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
