import { addEventListener, DOM_EVENT } from '@datadog/js-core/dom'
import type { ActionPointerSignalsServer } from '../../rawRumEvent.types'
import type { MouseEventOnElement } from './listenActionEvents'

// Same leading-edge throttle as the session replay mouse move tracker, so that one sample matches
// one replay MouseMove record.
export const POINTER_MOVE_SAMPLE_THRESHOLD = 50

// Telling single-event moves from batched ones is enough, and keeps device details out.
const MAX_COALESCED_COUNT = 2

/**
 * Aggregates mouse pointer moves between two pointerdowns. Only counts, distances and durations
 * are kept: no coordinates leave this module.
 */
export function trackPointerStats() {
  let sampleCount = 0
  let lastSampleTimeStamp = -Infinity
  let coalescedMaxCount: number | undefined
  let lastX: number | undefined
  let lastY = 0
  let lastMoveTimeStamp: number | undefined

  const pointerMoveListener = addEventListener(
    window,
    DOM_EVENT.POINTER_MOVE,
    (event) => {
      if (event.isPrimary === false || event.pointerType !== 'mouse') {
        return
      }
      if (event.timeStamp - lastSampleTimeStamp >= POINTER_MOVE_SAMPLE_THRESHOLD) {
        sampleCount += 1
        lastSampleTimeStamp = event.timeStamp
        // CDP dispatches one move per event, while real devices often batch several per frame
        const coalescedCount = event.getCoalescedEvents?.().length
        if (coalescedCount !== undefined) {
          coalescedMaxCount = Math.min(Math.max(coalescedMaxCount || 0, coalescedCount), MAX_COALESCED_COUNT)
        }
      }
      lastX = event.clientX
      lastY = event.clientY
      lastMoveTimeStamp = event.timeStamp
    },
    { capture: true, passive: true }
  )

  return {
    /**
     * Returns the pointer signals of a mouse pointerdown and starts a new interval for the next
     * one. Restricting to mouse `pointerdown` excludes touch, pen, and keyboard-activated clicks
     * (keyboard clicks with `detail === 0` do not emit `pointerdown`, and `pointerdown.detail` is
     * always `0` per W3C Pointer Events).
     */
    takeSnapshot: (pointerDownEvent: MouseEventOnElement): ActionPointerSignalsServer | undefined => {
      if (pointerDownEvent.pointerType !== 'mouse') {
        return undefined
      }

      const signals: ActionPointerSignalsServer = {
        pointer_type: pointerDownEvent.pointerType,
        move_sample_count: sampleCount,
      }

      if (lastMoveTimeStamp !== undefined) {
        signals.time_since_last_move_ms = Math.round(pointerDownEvent.timeStamp - lastMoveTimeStamp)
      }
      if (coalescedMaxCount !== undefined) {
        signals.coalesced_max_count = coalescedMaxCount
      }
      if (lastX !== undefined) {
        signals.down_jump_px = Math.round(
          Math.hypot(pointerDownEvent.clientX - lastX, pointerDownEvent.clientY - lastY)
        )
      }

      sampleCount = 0
      lastSampleTimeStamp = -Infinity
      coalescedMaxCount = undefined
      return signals
    },
    stop: () => {
      pointerMoveListener.stop()
    },
  }
}
