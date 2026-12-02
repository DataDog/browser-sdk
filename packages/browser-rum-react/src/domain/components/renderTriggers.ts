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

export interface CommitTriggerRecord {
  trigger: CommitTrigger
  // `event.timeStamp` of each event of the trigger's interaction (pointerdown to click, keydown to
  // keyup), growing until the interaction ends: an INP entry can measure any of them.
  interactionTimeStamps: readonly number[]
}

interface UserEvent {
  type: string
  target: EventTarget | null
  time: RelativeTime
  inTask: boolean
  description?: ReactTargetDescription | null
  interactionTimeStamps: number[]
}

// The events of user interactions. Each one but keypress and keyup can trigger a commit.
const USER_EVENTS = [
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
  'keypress' as const,
  'keyup' as const,
  DOM_EVENT.INPUT,
  DOM_EVENT.CHANGE,
  DOM_EVENT.POP_STATE,
  DOM_EVENT.HASH_CHANGE,
]
// Touch events follow the pointer events of the same touch, so they don't start an interaction.
const INTERACTION_START_EVENTS: string[] = [
  DOM_EVENT.POINTER_DOWN,
  DOM_EVENT.KEY_DOWN,
  DOM_EVENT.POP_STATE,
  DOM_EVENT.HASH_CHANGE,
]
const PROBABLE_TRIGGER_WINDOW = 1000

let lastEvent: UserEvent | undefined
let currentInteraction: number[] | undefined
// Interactions of the keys held down, by `KeyboardEvent.code`: a keyup belongs to its keydown's.
const keyInteractions = new Map<string, number[]>()
let stopListening: (() => void) | undefined

export function startTriggerTracking() {
  if (stopListening) {
    return
  }
  ;({ stop: stopListening } = addEventListeners(
    window,
    USER_EVENTS,
    (event) => {
      const interactionTimeStamps = addToInteraction(event.type, event.timeStamp, (event as KeyboardEvent).code)
      if (event.type === 'keypress' || event.type === 'keyup') {
        return
      }
      const userEvent: UserEvent = {
        type: event.type,
        target: event.target,
        time: relativeNow(),
        inTask: true,
        interactionTimeStamps,
      }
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
  currentInteraction = undefined
  keyInteractions.clear()
}

function addToInteraction(type: (typeof USER_EVENTS)[number], timeStamp: number, code: string) {
  if (!currentInteraction || INTERACTION_START_EVENTS.includes(type)) {
    currentInteraction = []
    if (type === DOM_EVENT.KEY_DOWN) {
      keyInteractions.set(code, currentInteraction)
    }
  }
  let interaction = currentInteraction
  if (type === 'keyup') {
    interaction = keyInteractions.get(code) ?? interaction
    keyInteractions.delete(code)
  }
  interaction.push(timeStamp)
  return interaction
}

export function getCommitTrigger(now: RelativeTime): CommitTriggerRecord | undefined {
  const event = lastEvent
  if (!event || (!event.inTask && elapsed(event.time, now) > PROBABLE_TRIGGER_WINDOW)) {
    return
  }
  if (event.description === undefined) {
    event.description =
      event.target instanceof Element ? (getReactTargetDescription(describeReactElement(event.target)) ?? null) : null
  }
  return {
    trigger: {
      e: event.type,
      ...(event.description && { t: event.description }),
      q: event.inTask ? 'exact' : 'probable',
    },
    interactionTimeStamps: event.interactionTimeStamps,
  }
}
