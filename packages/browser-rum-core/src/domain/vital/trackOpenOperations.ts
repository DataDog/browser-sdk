import { addTelemetryDebug, PageExitReason, SESSION_EXPIRATION_DELAY } from '@datadog/browser-core'
import { generateUUID } from '@datadog/js-core/util'
import { addEventListener, DOM_EVENT } from '@datadog/js-core/dom'
import type { TimeStamp } from '@datadog/js-core/time'
import { timeStampNow } from '@datadog/js-core/time'
import type { LifeCycle } from '../lifeCycle'
import { LifeCycleEventType } from '../lifeCycle'
import { onBFCacheRestore } from '../view/bfCacheSupport'

export const MAX_TRACKED_OPEN_OPERATIONS = 100
export const OPEN_OPERATIONS_STORAGE_KEY = '_dd_open_operations'

interface OpenOperation {
  name: string
  operationKey: string | undefined
  startTime: TimeStamp
}

interface StoredOpenOperation extends OpenOperation {
  pageId: string
  lastSeen?: TimeStamp
}

export interface LeftPageAbandonContext {
  abandon_cause: 'page_left'
  left_at: TimeStamp
}

/**
 * Keeps track of the operations started with `abandonOnPageExit`, and reports the ones still open
 * as abandoned when the page is terminated.
 *
 * Only PAGE_TERMINATED (pagehide without entering the back/forward cache) abandons them right away:
 * the page can come back after the other exit reasons. Open operations are forgotten when the session
 * expires or is renewed, as the backend already closes them at the end of the session.
 *
 * A page kept in the back/forward cache can be dropped from it later without any event. To not lose
 * its open operations, they are also kept in sessionStorage, and the next page loaded in the same tab
 * reports the ones left by another page as abandoned, with the time that page was last seen.
 *
 * Each start is tracked separately, because two starts with the same name and operationKey open
 * two operations, each one needing its own end.
 */
export function trackOpenOperations(
  lifeCycle: LifeCycle,
  abandonOperation: (name: string, operationKey: string | undefined, context?: LeftPageAbandonContext) => void
) {
  const pageId = generateUUID()
  let openOperations: OpenOperation[] = []
  let lastSeen: TimeStamp | undefined
  let limitReported = false

  abandonOperationsLeftByOtherPages()

  function forgetAll() {
    openOperations = []
    persist()
  }

  const subscriptions = [
    lifeCycle.subscribe(LifeCycleEventType.PREPARE_URGENT_FLUSH, (reason) => {
      if (reason !== PageExitReason.PAGE_TERMINATED) {
        return
      }
      const abandonedOperations = openOperations
      forgetAll()
      abandonedOperations.forEach(({ name, operationKey }) => abandonOperation(name, operationKey))
    }),
    lifeCycle.subscribe(LifeCycleEventType.SESSION_EXPIRED, forgetAll),
    lifeCycle.subscribe(LifeCycleEventType.SESSION_RENEWED, forgetAll),
  ]

  const { stop: stopPageHideListener } = addEventListener(window, DOM_EVENT.PAGE_HIDE, () => {
    lastSeen = timeStampNow()
    persist()
  })

  // When a page comes back from the back/forward cache after another page already reported its
  // operations as abandoned, forget them, so they are not ended a second time.
  const stopOnBFCacheRestore = onBFCacheRestore(() => {
    lastSeen = undefined
    const stillStored = readStoredOperations().some((operation) => operation.pageId === pageId)
    if (!stillStored) {
      openOperations = []
    }
    persist()
  })

  function abandonOperationsLeftByOtherPages() {
    const now = timeStampNow()
    readStoredOperations()
      .filter((operation) => operation.pageId !== pageId)
      .forEach(({ name, operationKey, startTime, lastSeen: leftAt = startTime }) => {
        // Older than the session inactivity delay: the session already ended, and the backend
        // closed the operation with it.
        if (now - leftAt <= SESSION_EXPIRATION_DELAY) {
          abandonOperation(name, operationKey, { abandon_cause: 'page_left', left_at: leftAt })
        }
      })
    writeStoredOperations([])
  }

  function persist() {
    const fromOtherPages = readStoredOperations().filter((operation) => operation.pageId !== pageId)
    const fromThisPage = openOperations.map((operation) => ({ ...operation, pageId, lastSeen }))
    writeStoredOperations(fromOtherPages.concat(fromThisPage))
  }

  function start(name: string, operationKey: string | undefined) {
    if (openOperations.length >= MAX_TRACKED_OPEN_OPERATIONS) {
      // Drop the oldest one: it is the most likely to never be ended, and the backend will close it
      // at the end of the session anyway.
      openOperations.shift()
      if (!limitReported) {
        limitReported = true
        // monitor-until: 2027-02-03
        addTelemetryDebug('Open operations limit reached', { limit: MAX_TRACKED_OPEN_OPERATIONS })
      }
    }
    openOperations.push({ name, operationKey, startTime: timeStampNow() })
    persist()
  }

  function end(name: string, operationKey: string | undefined) {
    const index = openOperations.findIndex(
      (operation) => operation.name === name && operation.operationKey === operationKey
    )
    if (index !== -1) {
      openOperations.splice(index, 1)
      persist()
    }
  }

  function stop() {
    subscriptions.forEach((subscription) => subscription.unsubscribe())
    stopPageHideListener()
    stopOnBFCacheRestore()
    openOperations = []
  }

  return { start, end, stop }
}

function readStoredOperations(): StoredOpenOperation[] {
  try {
    const stored = window.sessionStorage.getItem(OPEN_OPERATIONS_STORAGE_KEY)
    const parsed: unknown = stored ? JSON.parse(stored) : []
    return Array.isArray(parsed) ? (parsed as StoredOpenOperation[]) : []
  } catch {
    // sessionStorage can be unavailable (blocked storage, sandboxed iframe) or hold invalid data
    return []
  }
}

function writeStoredOperations(operations: StoredOpenOperation[]) {
  try {
    if (operations.length) {
      window.sessionStorage.setItem(OPEN_OPERATIONS_STORAGE_KEY, JSON.stringify(operations))
    } else {
      window.sessionStorage.removeItem(OPEN_OPERATIONS_STORAGE_KEY)
    }
  } catch {
    // sessionStorage can be unavailable or full: tracking still works for this page
  }
}
