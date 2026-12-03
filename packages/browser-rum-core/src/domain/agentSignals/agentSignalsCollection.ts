import {
  addEventListener,
  areUntrustedEventsAllowed,
  DOM_EVENT,
  getDroppedUntrustedEventsCount,
  setTrackDroppedUntrustedEvents,
} from '@datadog/js-core/dom'
import { SKIPPED } from '@datadog/js-core/assembly'
import { globalObject, noop } from '@datadog/js-core/util'
import type { ActionAgentSignalsServer } from '../../rawRumEvent.types'
import { RumEventType } from '../../rawRumEvent.types'
import type { DefaultRumEventAttributes, Hooks } from '../hooks'
import type { RumConfiguration } from '../configuration'
import { getNodePrivacyLevel, getNodeSelfPrivacyLevel, reducePrivacyLevel } from '../privacy'
import { getParentNode } from '../../browser/htmlDomUtils'
import { NodePrivacyLevel } from '../privacyConstants'
import type { LifeCycle } from '../lifeCycle'
import { LifeCycleEventType } from '../lifeCycle'

// Longer gaps are pauses between typing bursts, not key intervals. Longer holds are not typing either.
export const MAX_KEY_INTERVAL = 2000

// Fewer samples give statistics close to the raw timings, and too noisy to tell typing patterns apart
export const MIN_KEY_TIMING_SAMPLE_COUNT = 5

// Modifiers are held while other keys are pressed: their timings say nothing about typing
const MODIFIER_KEY = /^(?:Alt|CapsLock|Control|Fn|Hyper|Meta|OS|Shift|Super)/

// Text inserted more than 250 ms after the last keydown was not typed
export const INPUT_KEYDOWN_WINDOW = 250

// Other input types (checkboxes, selects, dates...) legitimately fire `input` events without keys
const TEXT_INPUT_TYPES = ['text', 'search', 'url']

const CAPTURE_PASSIVE = { capture: true, passive: true }

interface DurationStats {
  count: number
  sum: number
  sumOfSquares: number
}

// Counters are kept under their wire names, so that they are serialized without a copy
interface ActionAgentSignals extends Omit<
  ActionAgentSignalsServer,
  'untrusted_event_count' | 'key_interval_ms' | 'key_hold_ms'
> {
  keyIntervals: DurationStats
  keyHolds: DurationStats
  untrustedEventCountAtStart: number
}

type CounterName = Exclude<
  {
    [Name in keyof ActionAgentSignals]: ActionAgentSignals[Name] extends number ? Name : never
  }[keyof ActionAgentSignals],
  undefined
>

/**
 * Adds `_dd.action.signals` to action events: keyboard, input and untrusted event counters since the
 * previous action that was sent. They are not added to view events, since intake drops their
 * unknown `_dd` fields. Only counts and durations are collected, never keys or text. Keys and
 * inputs in masked fields
 * (passwords, credit cards, `mask` and `mask-unless-allowlisted` privacy levels...) are left out, so
 * that their length and typing rhythm are not leaked.
 */
export function startAgentSignalsCollection(lifeCycle: LifeCycle, hooks: Hooks, configuration: RumConfiguration) {
  // Without a window (e.g. in a Web Worker), there are no user interactions to observe.
  if (!globalObject.window) {
    return { stop: noop }
  }

  setTrackDroppedUntrustedEvents(true)
  let hasViewStarted = false
  let lastKeydownTimeStamp: number | undefined
  let lastAnyKeydownTimeStamp = -Infinity
  // Keyed by `KeyboardEvent.code`: the time each currently pressed key went down
  const keydownTimeStamps = new Map<string, number>()
  let actionSignals = createActionAgentSignals()
  // Keys and inputs mostly target the focused element: compute the privacy level of its ancestors
  // once per focus
  let privacyLevelCacheParent: Node | null | undefined
  let parentPrivacyLevel: NodePrivacyLevel = configuration.defaultPrivacyLevel

  function increment(counter: CounterName) {
    if (hasViewStarted) {
      actionSignals[counter] += 1
    }
  }

  function isMasked(target: EventTarget | undefined) {
    if (!(target instanceof Node)) {
      return false
    }
    // Other elements may be the host of a closed shadow root, hiding the actual target (e.g. a password input)
    if (
      target instanceof Element &&
      target !== document.body &&
      target !== document.documentElement &&
      !isTextEntryElement(target)
    ) {
      return true
    }
    const parent = getParentNode(target)
    if (parent !== privacyLevelCacheParent) {
      privacyLevelCacheParent = parent
      parentPrivacyLevel = parent
        ? getNodePrivacyLevel(parent, configuration.defaultPrivacyLevel)
        : configuration.defaultPrivacyLevel
    }
    // The target itself may change while focused (e.g. a password visibility toggle)
    return isMaskedPrivacyLevel(reducePrivacyLevel(getNodeSelfPrivacyLevel(target), parentPrivacyLevel))
  }

  function clearKeydownTimeStamps() {
    // Keyups are lost when the page loses focus while a key is held
    keydownTimeStamps.clear()
  }

  const { unsubscribe: unsubscribeViewCreated } = lifeCycle.subscribe(LifeCycleEventType.VIEW_CREATED, () => {
    hasViewStarted = true
  })

  const listeners = [
    addEventListener(
      window,
      DOM_EVENT.FOCUS,
      () => {
        privacyLevelCacheParent = undefined
      },
      CAPTURE_PASSIVE
    ),
    addEventListener(window, DOM_EVENT.BLUR, clearKeydownTimeStamps),
    addEventListener(document, DOM_EVENT.VISIBILITY_CHANGE, clearKeydownTimeStamps),
    addEventListener(
      window,
      DOM_EVENT.KEY_DOWN,
      (event) => {
        // Chrome autofill fires keydowns without a key
        if (typeof event.key !== 'string') {
          return
        }
        lastAnyKeydownTimeStamp = event.timeStamp
        const keyId = event.code || event.key
        if (event.repeat) {
          // The hold time of an auto-repeated key says nothing about typing
          keydownTimeStamps.delete(keyId)
          return
        }
        if (!hasViewStarted || MODIFIER_KEY.test(event.key)) {
          return
        }
        if (isMasked(getInnermostTarget(event))) {
          // Do not measure intervals spanning a masked field either
          lastKeydownTimeStamp = undefined
          keydownTimeStamps.delete(keyId)
          return
        }
        actionSignals.keydown_count += 1
        if (lastKeydownTimeStamp !== undefined && event.timeStamp - lastKeydownTimeStamp <= MAX_KEY_INTERVAL) {
          addDurationSample(actionSignals.keyIntervals, event.timeStamp - lastKeydownTimeStamp)
        }
        lastKeydownTimeStamp = event.timeStamp
        keydownTimeStamps.set(keyId, event.timeStamp)
      },
      CAPTURE_PASSIVE
    ),
    addEventListener(
      window,
      DOM_EVENT.KEY_UP,
      (event) => {
        if (typeof event.key !== 'string') {
          return
        }
        const keyId = event.code || event.key
        const keydownTimeStamp = keydownTimeStamps.get(keyId)
        if (keydownTimeStamp === undefined) {
          return
        }
        keydownTimeStamps.delete(keyId)
        const holdDuration = event.timeStamp - keydownTimeStamp
        if (hasViewStarted && holdDuration <= MAX_KEY_INTERVAL && !isMasked(getInnermostTarget(event))) {
          addDurationSample(actionSignals.keyHolds, holdDuration)
        }
      },
      CAPTURE_PASSIVE
    ),
    addEventListener(
      window,
      DOM_EVENT.INPUT,
      (event) => {
        const target = getInnermostTarget(event)
        if (!hasViewStarted || !isTextEntryElement(target) || isMasked(target)) {
          return
        }
        if (!isInputEventWithType(event)) {
          // Chrome autofill fires typeless `input` events too
          if (isAutofilled(target)) {
            increment('autofill_count')
          }
          return
        }
        increment('input_count')
        if (event.inputType === 'insertFromPaste') {
          increment('paste_count')
        } else if (event.inputType === 'insertReplacementText') {
          increment('autofill_count')
        } else if (
          event.inputType === 'insertText' &&
          !event.isComposing &&
          event.timeStamp - lastAnyKeydownTimeStamp > INPUT_KEYDOWN_WINDOW
        ) {
          increment('input_without_keydown_count')
        }
      },
      CAPTURE_PASSIVE
    ),
  ]

  const { unregister: unregisterAssembleHook } = hooks.assembleEventDefaults.register(
    ({ eventType }): DefaultRumEventAttributes | SKIPPED => {
      if (eventType !== RumEventType.ACTION) {
        return SKIPPED
      }
      return {
        type: eventType,
        _dd: {
          action: { signals: serializeActionAgentSignals(actionSignals) },
        },
      }
    }
  )

  // Start a new interval only once the action is sent, so that the signals of a discarded action
  // are reported on the next one
  const { unregister: unregisterEventCollectedHook } = hooks.eventCollected.register(({ eventType }) => {
    if (eventType === RumEventType.ACTION) {
      actionSignals = createActionAgentSignals()
    }
  })

  return {
    stop: () => {
      unsubscribeViewCreated()
      listeners.forEach((listener) => listener.stop())
      unregisterAssembleHook()
      unregisterEventCollectedHook()
      setTrackDroppedUntrustedEvents(false)
    },
  }
}

function serializeActionAgentSignals({
  keyIntervals,
  keyHolds,
  untrustedEventCountAtStart,
  ...counters
}: ActionAgentSignals): ActionAgentSignalsServer {
  const serialized: ActionAgentSignalsServer = { ...counters }

  // When untrusted events are allowed, none are dropped: 0 would not mean that there were none
  if (!areUntrustedEventsAllowed()) {
    serialized.untrusted_event_count = getDroppedUntrustedEventsCount() - untrustedEventCountAtStart
  }

  const { count, sum, sumOfSquares } = keyIntervals
  if (count >= MIN_KEY_TIMING_SAMPLE_COUNT) {
    const mean = sum / count
    const variance = Math.max(0, sumOfSquares / count - mean * mean)
    serialized.key_interval_ms = {
      count,
      mean: Math.round(mean),
      cv: mean > 0 ? Math.round((Math.sqrt(variance) / mean) * 100) / 100 : 0,
    }
  }

  if (keyHolds.count >= MIN_KEY_TIMING_SAMPLE_COUNT) {
    serialized.key_hold_ms = {
      count: keyHolds.count,
      mean: Math.round(keyHolds.sum / keyHolds.count),
    }
  }

  return serialized
}

function createActionAgentSignals(): ActionAgentSignals {
  return {
    keydown_count: 0,
    input_count: 0,
    input_without_keydown_count: 0,
    paste_count: 0,
    autofill_count: 0,
    keyIntervals: createDurationStats(),
    keyHolds: createDurationStats(),
    untrustedEventCountAtStart: getDroppedUntrustedEventsCount(),
  }
}

function createDurationStats(): DurationStats {
  return { count: 0, sum: 0, sumOfSquares: 0 }
}

function addDurationSample(stats: DurationStats, duration: number) {
  stats.count += 1
  stats.sum += duration
  stats.sumOfSquares += duration * duration
}

function isInputEventWithType(event: Event): event is InputEvent {
  return typeof InputEvent === 'function' && event instanceof InputEvent && !!event.inputType
}

function isTextEntryElement(target: EventTarget | undefined): target is HTMLElement {
  return (
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && TEXT_INPUT_TYPES.includes(target.type)) ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

function isAutofilled(element: HTMLElement) {
  try {
    return element.matches(':autofill')
  } catch {
    // Browsers without the standard pseudo-class throw on it
    try {
      return element.matches(':-webkit-autofill')
    } catch {
      return false
    }
  }
}

function getInnermostTarget(event: Event): EventTarget | undefined {
  // Events from inside an open shadow root are retargeted to its host
  return typeof event.composedPath === 'function' ? event.composedPath()[0] : (event.target ?? undefined)
}

function isMaskedPrivacyLevel(privacyLevel: NodePrivacyLevel) {
  return (
    privacyLevel === NodePrivacyLevel.MASK ||
    privacyLevel === NodePrivacyLevel.MASK_UNLESS_ALLOWLISTED ||
    privacyLevel === NodePrivacyLevel.HIDDEN ||
    privacyLevel === NodePrivacyLevel.IGNORE
  )
}
