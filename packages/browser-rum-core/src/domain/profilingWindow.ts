import { generateUUID } from '@datadog/js-core/util'

let currentProfileWindowId: string | undefined

/**
 * Returns a profile window ID shared between profilers (browser CPU profiler and React profiler)
 * running in the same page.
 *
 * When a profiler rotates out of `previousWindowId`, the first profiler to rotate mints a new ID
 * and the second adopts it. When starting fresh (`previousWindowId` is `undefined`), if a sibling
 * profiler already opened a window, that ID is adopted so both profiles share the same window ID.
 */
export function acquireProfileWindowId(previousWindowId?: string): string {
  if (currentProfileWindowId && currentProfileWindowId !== previousWindowId) {
    return currentProfileWindowId
  }

  currentProfileWindowId = generateUUID()
  return currentProfileWindowId
}

/**
 * Releases the shared profile window ID when a profiler pauses or stops without immediately
 * starting a new window, so the next resume starts a fresh window.
 */
export function releaseProfileWindowId(windowId: string): void {
  if (currentProfileWindowId === windowId) {
    currentProfileWindowId = undefined
  }
}

/**
 * Resets shared window state. Intended for unit tests.
 */
export function resetProfileWindowId(): void {
  currentProfileWindowId = undefined
}
