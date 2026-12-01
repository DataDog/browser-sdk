import { relativeNow, ONE_SECOND, elapsed } from '@datadog/js-core/time'
import type { RelativeTime } from '@datadog/js-core/time'
import type { ElementDescription } from '../elementDescription'

// Maximum duration for click actions
export const CLICK_ACTION_MAX_DURATION = 10 * ONE_SECOND
export const interactionSelectorCache = new Map<RelativeTime, string>()

export function getInteractionSelector(relativeTimestamp: RelativeTime) {
  const selector = interactionSelectorCache.get(relativeTimestamp)
  interactionSelectorCache.delete(relativeTimestamp)
  return selector
}

// Element descriptions from plugins, keyed and pruned like the selectors.
const interactionDescriptionCache = new Map<RelativeTime, ElementDescription>()

export function getInteractionDescription(relativeTimestamp: RelativeTime) {
  const description = interactionDescriptionCache.get(relativeTimestamp)
  interactionDescriptionCache.delete(relativeTimestamp)
  return description
}

export function updateInteractionDescription(relativeTimestamp: RelativeTime, description: ElementDescription) {
  interactionDescriptionCache.set(relativeTimestamp, description)
  interactionDescriptionCache.forEach((_, timestamp) => {
    if (elapsed(timestamp, relativeNow()) > CLICK_ACTION_MAX_DURATION) {
      interactionDescriptionCache.delete(timestamp)
    }
  })
}

export function updateInteractionSelector(relativeTimestamp: RelativeTime, selector: string) {
  interactionSelectorCache.set(relativeTimestamp, selector)
  interactionSelectorCache.forEach((_, relativeTimestamp) => {
    if (elapsed(relativeTimestamp, relativeNow()) > CLICK_ACTION_MAX_DURATION) {
      interactionSelectorCache.delete(relativeTimestamp)
    }
  })
}
