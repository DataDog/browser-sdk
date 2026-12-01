import { addEventListeners, DOM_EVENT } from '@datadog/js-core/dom'
import { relativeNow, elapsed } from '@datadog/js-core/time'
import type { RelativeTime } from '@datadog/js-core/time'
import { setTimeout } from '@datadog/js-core/util'
import type { ReactTargetDescription } from './describeReactElement'
import { describeReactElement, getReactTargetDescription } from './describeReactElement'

// Wire format: the user event behind a commit. `exact` when the commit ran in the event's task,
// `probable` when the latest user event was less than `PROBABLE_TRIGGER_WINDOW` ms before it.
export interface CommitTrigger {
  e: string
  t?: ReactTargetDescription
  q: 'exact' | 'probable'
}

interface UserEvent {
  type: string
  target: EventTarget | null
  time: RelativeTime
  inTask: boolean
  description?: ReactTargetDescription | null
}

const TRIGGER_EVENTS = [
  DOM_EVENT.POINTER_DOWN,
  DOM_EVENT.POINTER_UP,
  DOM_EVENT.MOUSE_DOWN,
  DOM_EVENT.MOUSE_UP,
  DOM_EVENT.CLICK,
  DOM_EVENT.DBL_CLICK,
  DOM_EVENT.CONTEXT_MENU,
  DOM_EVENT.TOUCH_START,
  DOM_EVENT.TOUCH_END,
  DOM_EVENT.KEY_DOWN,
  DOM_EVENT.INPUT,
  DOM_EVENT.CHANGE,
  DOM_EVENT.POP_STATE,
  DOM_EVENT.HASH_CHANGE,
]
const PROBABLE_TRIGGER_WINDOW = 1000

let lastEvent: UserEvent | undefined
let stopListening: (() => void) | undefined

export function startTriggerTracking() {
  if (stopListening) {
    return
  }
  ;({ stop: stopListening } = addEventListeners(
    window,
    TRIGGER_EVENTS,
    (event) => {
      const userEvent: UserEvent = { type: event.type, target: event.target, time: relativeNow(), inTask: true }
      lastEvent = userEvent
      // React commits discrete updates in the event's task; a timeout runs in a later one.
      setTimeout(() => (userEvent.inTask = false))
    },
    { capture: true, passive: true }
  ))
}

export function stopTriggerTracking() {
  stopListening?.()
  stopListening = undefined
  lastEvent = undefined
}

export function getCommitTrigger(now: RelativeTime): CommitTrigger | undefined {
  const event = lastEvent
  if (!event || (!event.inTask && elapsed(event.time, now) > PROBABLE_TRIGGER_WINDOW)) {
    return
  }
  if (event.description === undefined) {
    event.description =
      event.target instanceof Element ? (getReactTargetDescription(describeReactElement(event.target)) ?? null) : null
  }
  return {
    e: event.type,
    ...(event.description && { t: event.description }),
    q: event.inTask ? 'exact' : 'probable',
  }
}
