import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { timeStampNow, addDuration, clocksNow, relativeNow } from '@datadog/js-core/time'
import type { Duration, RelativeTime } from '@datadog/js-core/time'
import { DefaultPrivacyLevel, PageExitReason } from '@datadog/browser-core'
import { Observable } from '@datadog/js-core/util'
import type { Clock } from '@datadog/browser-core/test'
import { createNewEvent, mockClock } from '@datadog/browser-core/test'
import type { MutationRecord } from '@datadog/js-core/dom'
import { createFakeClick, createMutationRecord, mockRumConfiguration } from '../../../test'
import type { AssembledRumEvent } from '../../rawRumEvent.types'
import { RumEventType, ActionType, FrustrationType } from '../../rawRumEvent.types'
import { LifeCycle, LifeCycleEventType } from '../lifeCycle'
import { PAGE_ACTIVITY_VALIDATION_DELAY } from '../waitPageActivityEnd'
import type { RumConfiguration } from '../configuration'
import type { BrowserWindow } from '../privacy'
import { SHADOW_DOM_MARKER } from '../getSelectorFromElement'
import type { ClickAction } from './trackClickActions'
import { finalizeClicks, trackClickActions } from './trackClickActions'
import { MAX_DURATION_BETWEEN_CLICKS } from './clickChain'
import { getInteractionSelector, CLICK_ACTION_MAX_DURATION } from './interactionSelectorCache'
import { ActionNameSource } from './actionNameConstants'

// Used to wait some time after the creation of an action
const BEFORE_PAGE_ACTIVITY_VALIDATION_DELAY = PAGE_ACTIVITY_VALIDATION_DELAY * 0.8
// A long delay used to wait after any action is finished.
const EXPIRE_DELAY = CLICK_ACTION_MAX_DURATION * 10
// Arbitrary duration between pointerdown and pointerup for emulated clicks
const EMULATED_CLICK_DURATION = 80 as Duration

function eventsCollector<T>() {
  const events: T[] = []
  beforeEach(() => {
    events.length = 0
  })
  return {
    events,
    pushEvent: (event: T) => {
      events.push(event)
    },
  }
}

describe('trackClickActions', () => {
  let elementStacks: WeakMap<Element, string>
  let lifeCycle: LifeCycle
  let domMutationObservable: Observable<MutationRecord[]>
  let windowOpenObservable: Observable<void>
  let clock: Clock

  const { events, pushEvent } = eventsCollector<ClickAction>()
  let button: HTMLButtonElement
  let emptyElement: HTMLHRElement
  let input: HTMLInputElement
  let findActionId: (startTime?: RelativeTime) => string[]
  let stopClickActionsTracking: () => void

  function startClickActionsTracking(partialConfig: Partial<RumConfiguration> = {}) {
    const subscription = lifeCycle.subscribe(LifeCycleEventType.AUTO_ACTION_COMPLETED, pushEvent)

    const trackClickActionsResult = trackClickActions(
      lifeCycle,
      domMutationObservable,
      windowOpenObservable,
      mockRumConfiguration(partialConfig),
      elementStacks
    )

    findActionId = trackClickActionsResult.findActionId
    stopClickActionsTracking = () => {
      trackClickActionsResult.stop()
      subscription.unsubscribe()
    }
  }

  beforeEach(() => {
    elementStacks = new WeakMap()
    lifeCycle = new LifeCycle()
    clock = mockClock()
    domMutationObservable = new Observable<MutationRecord[]>()
    windowOpenObservable = new Observable<void>()

    button = document.createElement('button')
    button.type = 'button'
    button.id = 'button'
    button.style.width = '100px'
    button.style.height = '100px'
    button.appendChild(document.createTextNode('Click me'))
    document.body.appendChild(button)

    emptyElement = document.createElement('hr')
    document.body.appendChild(emptyElement)

    input = document.createElement('input')
    input.value = 'foo bar'
    document.body.appendChild(input)
  })

  afterEach(() => {
    stopClickActionsTracking()
    button.parentNode!.removeChild(button)
    emptyElement.parentNode!.removeChild(emptyElement)
    input.parentNode!.removeChild(input)
  })

  describe('element stack attribution', () => {
    it('captures the nearest registered boundary at pointerdown', () => {
      startClickActionsTracking()
      elementStacks.set(document.body, 'shell-stack')
      elementStacks.set(button, 'first-stack')
      emulateClick({ activity: {}, afterPointerDown: () => elementStacks.set(button, 'second-stack') })
      clock.tick(EXPIRE_DELAY)
      expect(events[0].elementStack).toBe('first-stack')
      emulateClick({ activity: {} })
      clock.tick(EXPIRE_DELAY)
      expect(events[1].elementStack).toBe('second-stack')
    })

    it('preserves the boundary when the target moves after pointerdown', () => {
      startClickActionsTracking()
      elementStacks.set(document.body, 'shell-stack')
      elementStacks.set(emptyElement, 'other-stack')
      emulateClick({ activity: {}, afterPointerDown: () => emptyElement.appendChild(button) })
      document.body.appendChild(button)
      clock.tick(EXPIRE_DELAY)
      expect(events[0].elementStack).toBe('shell-stack')
    })

    it('preserves the stack when the target is removed after the click', () => {
      startClickActionsTracking()
      elementStacks.set(button, 'first-stack')
      emulateClick({ activity: {} })
      button.remove()
      elementStacks.set(button, 'second-stack')
      clock.tick(EXPIRE_DELAY)
      document.body.appendChild(button)
      expect(events[0].elementStack).toBe('first-stack')
    })

    it('keeps the first stack for a rage click group', () => {
      startClickActionsTracking()
      elementStacks.set(button, 'first-stack')
      emulateClick({ activity: { delay: 5 } })
      elementStacks.set(button, 'second-stack')
      emulateClick({ activity: { delay: 5 } })
      emulateClick({ activity: { delay: 5 } })
      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].frustrationTypes).toEqual([FrustrationType.RAGE_CLICK])
      expect(events[0].elementStack).toBe('first-stack')
    })

    it('leaves an unregistered click without an element stack', () => {
      startClickActionsTracking()
      emulateClick({ activity: {} })
      clock.tick(EXPIRE_DELAY)
      expect(events[0].elementStack).toBeUndefined()
    })
  })

  it('starts a click action when clicking on an element', () => {
    startClickActionsTracking()
    const pointerDownClocks = clocksNow()
    emulateClick({ activity: {} })
    expect(findActionId()).not.toBeUndefined()
    clock.tick(EXPIRE_DELAY)
    const domEvent = createNewEvent('pointerup', { target: document.createElement('button') })
    expect(events).toEqual([
      expect.objectContaining({
        counts: expect.objectContaining({
          errorCount: 0,
          longTaskCount: 0,
          resourceCount: 0,
        }),
        duration: BEFORE_PAGE_ACTIVITY_VALIDATION_DELAY as Duration,
        id: expect.any(String),
        name: 'Click me',
        nameSource: ActionNameSource.TEXT_CONTENT,
        startClocks: {
          relative: addDuration(pointerDownClocks.relative, EMULATED_CLICK_DURATION),
          timeStamp: addDuration(pointerDownClocks.timeStamp, EMULATED_CLICK_DURATION),
        },
        type: ActionType.CLICK,
        event: domEvent,
        frustrationTypes: [],
        target: {
          selector: '#button',
          width: 100,
          height: 100,
          composedPathSelector: expect.any(String),
        },
        position: { x: 50, y: 50 },
        events: [domEvent],
      }),
    ])
  })

  it('should keep track of previously validated click actions', () => {
    startClickActionsTracking()
    const pointerDownStart = relativeNow()
    emulateClick({ activity: {} })
    clock.tick(EXPIRE_DELAY)

    expect(findActionId(addDuration(pointerDownStart, EMULATED_CLICK_DURATION))).not.toBeUndefined()
  })

  it('counts errors occurring during the click action', () => {
    startClickActionsTracking()

    emulateClick({ activity: {} })

    lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeErrorEvent())
    clock.tick(BEFORE_PAGE_ACTIVITY_VALIDATION_DELAY)
    domMutationObservable.notify([createMutationRecord()])
    lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeErrorEvent())
    clock.tick(EXPIRE_DELAY)
    lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeErrorEvent())

    expect(events.length).toBe(1)
    const clickAction = events[0]
    expect(clickAction.counts).toEqual(
      expect.objectContaining({
        errorCount: 2,
        longTaskCount: 0,
        resourceCount: 0,
      })
    )
  })

  it('does not count child events unrelated to the click action', () => {
    startClickActionsTracking()

    emulateClick({ activity: {} })

    lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, {
      type: RumEventType.RESOURCE,
      action: { id: 'unrelated-action-id' },
    } as AssembledRumEvent)

    clock.tick(EXPIRE_DELAY)

    expect(events.length).toBe(1)
    const clickAction = events[0]
    expect(clickAction.counts.resourceCount).toBe(0)
  })

  it('should take the name from user-configured attribute', () => {
    startClickActionsTracking({ actionNameAttribute: 'data-my-custom-attribute' })

    button.setAttribute('data-my-custom-attribute', 'test-1')
    emulateClick({ activity: {} })

    clock.tick(EXPIRE_DELAY)
    expect(events.length).toBe(1)
    expect(events[0].name).toBe('test-1')
  })

  it('discards any click action with a negative duration', () => {
    startClickActionsTracking()
    emulateClick({ activity: { delay: -1 } })
    expect(findActionId().length).toEqual(2)
    clock.tick(EXPIRE_DELAY)

    expect(events).toEqual([])
    expect(findActionId()).toEqual([])
  })

  it('ongoing click action is stopped on view end', () => {
    startClickActionsTracking()
    emulateClick({ activity: { delay: BEFORE_PAGE_ACTIVITY_VALIDATION_DELAY } })

    clock.tick(BEFORE_PAGE_ACTIVITY_VALIDATION_DELAY)

    lifeCycle.notify(LifeCycleEventType.VIEW_ENDED, {
      endClocks: clocksNow(),
    })

    expect(events.length).toBe(1)
    expect(events[0].duration).toBe((2 * BEFORE_PAGE_ACTIVITY_VALIDATION_DELAY) as Duration)
  })

  it('ongoing click action is stopped on page exit', () => {
    startClickActionsTracking()
    emulateClick()

    clock.tick(12)

    lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.HIDDEN)

    expect(events.length).toBe(1)
    expect(events[0].duration).toBe(12 as Duration)
    expect(events[0].frustrationTypes).toEqual([])
  })

  it('ongoing click action is not stopped when the page is terminated', () => {
    startClickActionsTracking()
    emulateClick()

    clock.tick(12)

    lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.PAGE_TERMINATED)

    expect(events.length).toBe(0)
  })

  it('collect click actions even if another one is ongoing', () => {
    startClickActionsTracking()

    const firstPointerDownTimeStamp = timeStampNow()
    emulateClick({ activity: {} })
    const secondPointerDownTimeStamp = timeStampNow()
    emulateClick({ activity: {} })

    clock.tick(EXPIRE_DELAY)
    expect(events.length).toBe(2)
    expect(events[0].startClocks.timeStamp).toBe(addDuration(firstPointerDownTimeStamp, EMULATED_CLICK_DURATION))
    expect(events[1].startClocks.timeStamp).toBe(addDuration(secondPointerDownTimeStamp, EMULATED_CLICK_DURATION))
  })

  it('collect click actions even if nothing happens after a click (dead click)', () => {
    startClickActionsTracking()
    emulateClick()

    clock.tick(EXPIRE_DELAY)
    expect(events.length).toBe(1)
    expect(events[0].frustrationTypes).toEqual([FrustrationType.DEAD_CLICK])
    expect(findActionId()).toEqual([])
  })

  it('does not set a duration for dead clicks', () => {
    startClickActionsTracking()
    emulateClick()

    clock.tick(EXPIRE_DELAY)
    expect(events.length).toBe(1)
    expect(events[0].duration).toBeUndefined()
  })

  it('collect click actions even if it fails to find a name', () => {
    startClickActionsTracking()
    emulateClick({ activity: {}, target: emptyElement })
    expect(findActionId().length).toBeGreaterThan(0)
    clock.tick(EXPIRE_DELAY)

    expect(events.length).toBe(1)
  })

  describe('with enablePrivacyForActionName false', () => {
    it('extracts action name when default privacy level is mask', () => {
      startClickActionsTracking({
        defaultPrivacyLevel: DefaultPrivacyLevel.MASK,
        enablePrivacyForActionName: false,
      })

      emulateClick({ activity: {} })
      expect(findActionId()).not.toBeUndefined()
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].name).toBe('Click me')
    })
  })

  describe('with enablePrivacyForActionName true', () => {
    it('does not track click actions when html override set hidden', () => {
      button.setAttribute('data-dd-privacy', 'hidden')
      startClickActionsTracking({
        enablePrivacyForActionName: true,
      })

      emulateClick({ activity: {} })
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(0)
    })
    it('get placeholder when defaultPrivacyLevel is mask without programmatically declared action name', () => {
      startClickActionsTracking({
        defaultPrivacyLevel: DefaultPrivacyLevel.MASK,
        enablePrivacyForActionName: true,
      })

      emulateClick({ activity: {} })
      expect(findActionId()).not.toBeUndefined()
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].name).toBe('Masked Element')
    })
  })

  describe('rage clicks', () => {
    it('considers a chain of three clicks or more as a single action with "rage" frustration type', () => {
      startClickActionsTracking()
      const firstPointerDownTimeStamp = timeStampNow()
      const activityDelay = 5
      emulateClick({ activity: { delay: activityDelay } })
      emulateClick({ activity: { delay: activityDelay } })
      emulateClick({ activity: { delay: activityDelay } })

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].startClocks.timeStamp).toBe(addDuration(firstPointerDownTimeStamp, EMULATED_CLICK_DURATION))
      expect(events[0].frustrationTypes).toEqual([FrustrationType.RAGE_CLICK])
      expect(events[0].duration).toBe(
        (MAX_DURATION_BETWEEN_CLICKS + 2 * activityDelay + 2 * EMULATED_CLICK_DURATION) as Duration
      )
    })

    it('should contain original events from of rage sequence', () => {
      startClickActionsTracking()
      const activityDelay = 5
      emulateClick({ activity: { delay: activityDelay } })
      emulateClick({ activity: { delay: activityDelay } })
      emulateClick({ activity: { delay: activityDelay } })

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].frustrationTypes).toEqual([FrustrationType.RAGE_CLICK])
      expect(events[0].events?.length).toBe(3)
    })

    it('aggregates frustration Types from all clicks', () => {
      startClickActionsTracking()

      // Dead
      emulateClick()
      clock.tick(PAGE_ACTIVITY_VALIDATION_DELAY)

      // Error
      emulateClick({ activity: {} })
      lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeErrorEvent())
      clock.tick(PAGE_ACTIVITY_VALIDATION_DELAY)

      // Third click to make a rage click
      emulateClick({ activity: {} })

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect([...events[0].frustrationTypes].sort()).toEqual(
        [FrustrationType.DEAD_CLICK, FrustrationType.ERROR_CLICK, FrustrationType.RAGE_CLICK].sort()
      )
    })

    it('captures the rage ignore state before the attribute changes', () => {
      button.setAttribute('data-dd-ignore-frustration', '')
      startClickActionsTracking()

      emulateClick({ activity: {} })
      emulateClick({ activity: {} })
      emulateClick({ activity: {} })
      button.removeAttribute('data-dd-ignore-frustration')

      clock.tick(EXPIRE_DELAY)
      expect(events).toHaveLength(3)
      events.forEach((event) => expect(event.frustrationTypes).not.toContain(FrustrationType.RAGE_CLICK))
    })

    it('keeps the current chain when a previous chain finalizes', () => {
      startClickActionsTracking()

      emulateClick({ target: emptyElement })
      emulateClick({ activity: { delay: 5 } })
      emulateClick({ activity: { delay: 5 } })
      emulateClick({ activity: { delay: 5 } })

      clock.tick(EXPIRE_DELAY)
      const rageActions = events.filter((event) => event.frustrationTypes.includes(FrustrationType.RAGE_CLICK))
      expect(rageActions).toHaveLength(1)
      expect(rageActions[0].events).toHaveLength(3)
    })
  })

  describe('error clicks', () => {
    it('considers a "click with activity" followed by an error as a click action with "error" frustration type', () => {
      startClickActionsTracking()

      emulateClick({ activity: {} })
      lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeErrorEvent())

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].frustrationTypes).toEqual([FrustrationType.ERROR_CLICK])
    })

    it('does not consider an ignored error as an error click', () => {
      button.setAttribute('data-dd-ignore-frustration', 'error-click')
      startClickActionsTracking()

      emulateClick({ activity: {} })
      lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeErrorEvent())

      clock.tick(EXPIRE_DELAY)
      expect(events).toHaveLength(1)
      expect(events[0].frustrationTypes).not.toContain(FrustrationType.ERROR_CLICK)
    })

    it('captures the ignore state from the pointer-down element', () => {
      button.setAttribute('data-dd-ignore-frustration', 'error-click')
      startClickActionsTracking()

      emulateClick({
        activity: {},
        afterPointerDown: () => button.removeAttribute('data-dd-ignore-frustration'),
      })
      lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeErrorEvent())

      clock.tick(EXPIRE_DELAY)
      expect(events).toHaveLength(1)
      expect(events[0].frustrationTypes).not.toContain(FrustrationType.ERROR_CLICK)
    })

    it('considers a "click without activity" followed by an error as a click action with "error" (and "dead") frustration type', () => {
      startClickActionsTracking()

      emulateClick()
      lifeCycle.notify(LifeCycleEventType.RUM_EVENT_COLLECTED, createFakeErrorEvent())

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect([...events[0].frustrationTypes].sort()).toEqual(
        [FrustrationType.ERROR_CLICK, FrustrationType.DEAD_CLICK].sort()
      )
    })
  })

  describe('dead clicks', () => {
    it('considers a "click without activity" as a dead click', () => {
      startClickActionsTracking()

      emulateClick()

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].frustrationTypes).toEqual([FrustrationType.DEAD_CLICK])
    })

    it('does not consider a click with activity happening on pointerdown as a dead click', () => {
      startClickActionsTracking()

      emulateClick({ activity: { on: 'pointerdown' } })

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].frustrationTypes).toEqual([])
    })

    it('activity happening on pointerdown is not taken into account for the action duration', () => {
      startClickActionsTracking()

      emulateClick({ activity: { on: 'pointerdown' } })

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].duration).toBe(0 as Duration)
    })

    it('does not consider a click with activity happening on pointerup as a dead click', () => {
      startClickActionsTracking()

      emulateClick({ activity: { on: 'pointerup' } })

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].frustrationTypes).toEqual([])
    })

    it('should last until the resource stops, without being a dead click, when the click starts a manual resource included in the activity', () => {
      startClickActionsTracking()

      emulateClick()
      lifeCycle.notify(LifeCycleEventType.MANUAL_RESOURCE_STARTED, { id: 'resource-1', includeInActivity: true })
      clock.tick(500)
      lifeCycle.notify(LifeCycleEventType.MANUAL_RESOURCE_ENDED, { id: 'resource-1' })

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].duration).toBe(500 as Duration)
      expect(events[0].frustrationTypes).toEqual([])
    })

    it('should last the maximum click duration when a manual resource included in the activity never stops', () => {
      startClickActionsTracking()

      emulateClick()
      lifeCycle.notify(LifeCycleEventType.MANUAL_RESOURCE_STARTED, { id: 'resource-1', includeInActivity: true })

      clock.tick(EXPIRE_DELAY)
      expect(events.length).toBe(1)
      expect(events[0].duration).toBe(CLICK_ACTION_MAX_DURATION as Duration)
      expect(events[0].frustrationTypes).toEqual([])
    })
  })

  describe('interactionSelectorCache', () => {
    it('should add pointer down to the map', () => {
      startClickActionsTracking()
      const timeStamp = relativeNow()

      emulateClick({ eventProperty: { timeStamp } })
      expect(getInteractionSelector(timeStamp)).toBe('#button')
    })

    it('should add pointerup to the map', () => {
      startClickActionsTracking()
      const timeStamp = relativeNow()

      emulateClick({ eventProperty: { timeStamp } })
      expect(getInteractionSelector(timeStamp)).toBe('#button')
    })
  })

  describe('NodePrivacyLevel masking when enablePrivacyForActionName is true', () => {
    beforeAll(() => {
      ;(window as BrowserWindow).$DD_ALLOW = new Set(['foo-bar'])
    })

    afterAll(() => {
      ;(window as BrowserWindow).$DD_ALLOW = undefined
    })

    it('should mask action name when defaultPrivacyLevel is mask_unless_allowlisted and not in allowlist', () => {
      startClickActionsTracking({
        defaultPrivacyLevel: DefaultPrivacyLevel.MASK_UNLESS_ALLOWLISTED,
        enablePrivacyForActionName: true,
      })

      emulateClick({ activity: {} })
      expect(findActionId()).not.toBeUndefined()
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].name).toBe('')
      expect(events[0].nameSource).toBe(ActionNameSource.BLANK)
    })

    it('should not mask action name when defaultPrivacyLevel is allow', () => {
      startClickActionsTracking({
        defaultPrivacyLevel: DefaultPrivacyLevel.ALLOW,
        enablePrivacyForActionName: true,
      })

      emulateClick({ activity: {} })
      expect(findActionId()).not.toBeUndefined()
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].name).toBe('Click me')
    })

    it('should not use allowlist masking when enablePrivacyForActionName is true and defaultPrivacyLevel is mask', () => {
      startClickActionsTracking({
        defaultPrivacyLevel: DefaultPrivacyLevel.MASK,
        enablePrivacyForActionName: true,
      })

      emulateClick({ activity: {} })
      expect(findActionId()).not.toBeUndefined()
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].name).toBe('Masked Element')
      expect(events[0].nameSource).toBe(ActionNameSource.MASK_PLACEHOLDER)
    })

    it('should use allowlist masking when defaultPrivacyLevel is allow and node privacy level is mask-unless-allowlisted', () => {
      button.setAttribute('data-dd-privacy', 'mask-unless-allowlisted')
      startClickActionsTracking({
        defaultPrivacyLevel: DefaultPrivacyLevel.ALLOW,
        enablePrivacyForActionName: true,
      })

      emulateClick({ activity: {} })
      expect(findActionId()).not.toBeUndefined()
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].name).toBe('')
      expect(events[0].nameSource).toBe(ActionNameSource.BLANK)
    })

    it('should preserve mask levels when defaultPrivacyLevel is mask-unless-allowlisted', () => {
      button.setAttribute('data-dd-privacy', 'mask')
      startClickActionsTracking({
        defaultPrivacyLevel: DefaultPrivacyLevel.MASK_UNLESS_ALLOWLISTED,
        enablePrivacyForActionName: true,
      })

      emulateClick({ activity: {} })
      expect(findActionId()).not.toBeUndefined()
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].name).toBe('Masked Element')
      expect(events[0].nameSource).toBe(ActionNameSource.MASK_PLACEHOLDER)
    })

    it('should not use allowlist masking when defaultPrivacyLevel is mask-unless-allowlisted but dd-privacy is allow', () => {
      button.setAttribute('data-dd-privacy', 'allow')
      startClickActionsTracking({
        defaultPrivacyLevel: DefaultPrivacyLevel.MASK_UNLESS_ALLOWLISTED,
        enablePrivacyForActionName: true,
      })

      emulateClick({ activity: {} })
      expect(findActionId()).not.toBeUndefined()
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].name).toBe('Click me')
    })
  })

  function emulateClick({
    target = button,
    activity,
    eventProperty,
    afterPointerDown,
  }: {
    target?: HTMLElement
    activity?: {
      delay?: number
      on?: 'pointerup' | 'click' | 'pointerdown'
    }
    eventProperty?: { [key: string]: any }
    afterPointerDown?: () => void
  } = {}) {
    const targetPosition = target.getBoundingClientRect()
    const offsetX = targetPosition.width / 2
    const offsetY = targetPosition.height / 2
    const baseEventProperties = {
      target,
      clientX: targetPosition.left + offsetX,
      clientY: targetPosition.top + offsetY,
      offsetX,
      offsetY,
      isPrimary: true,
      ...eventProperty,
    }
    target.dispatchEvent(createNewEvent('pointerdown', { ...baseEventProperties, timeStamp: relativeNow() }))
    afterPointerDown?.()
    emulateActivityIfNeeded('pointerdown')
    clock!.tick(EMULATED_CLICK_DURATION)
    target.dispatchEvent(createNewEvent('pointerup', { ...baseEventProperties, timeStamp: relativeNow() }))
    emulateActivityIfNeeded('pointerup')
    target.dispatchEvent(createNewEvent('click', { ...baseEventProperties, timeStamp: relativeNow() }))
    emulateActivityIfNeeded('click')

    function emulateActivityIfNeeded(event: 'pointerdown' | 'pointerup' | 'click') {
      if (activity && (activity.on ?? 'click') === event) {
        const delay = activity.delay ?? BEFORE_PAGE_ACTIVITY_VALIDATION_DELAY
        if (delay < 0) {
          // Do not use `.tick()` here because fake timers can't tick back in time
          clock!.setDate(new Date(Date.now() + delay))
        } else {
          clock!.tick(delay)
        }
        // Since we don't collect dom mutations for this test, manually dispatch one
        domMutationObservable.notify([createMutationRecord()])
      }
    }
  }

  function createFakeErrorEvent() {
    return { type: RumEventType.ERROR, action: { id: findActionId() } } as AssembledRumEvent
  }

  describe('shadow DOM support', () => {
    let shadowHost: HTMLElement
    let shadowButton: HTMLButtonElement

    beforeEach(() => {
      shadowHost = document.createElement('div')
      shadowHost.id = 'shadow-host'
      shadowHost.style.width = '100px'
      shadowHost.style.height = '100px'
      document.body.appendChild(shadowHost)

      const shadowRoot = shadowHost.attachShadow({ mode: 'open' })
      shadowButton = document.createElement('button')
      shadowButton.textContent = 'Shadow Button'
      shadowRoot.appendChild(shadowButton)
    })

    afterEach(() => {
      shadowHost.remove()
    })

    it('gets action name from composedPath', () => {
      startClickActionsTracking()

      emulateClick({
        target: shadowHost,
        activity: {},
        eventProperty: {
          composed: true,
          composedPath: () => [shadowButton, shadowHost.shadowRoot, shadowHost, document.body, document],
        },
      })
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].name).toBe('Shadow Button')
    })

    it('gets selector with shadow marker from composedPath', () => {
      startClickActionsTracking()

      emulateClick({
        target: shadowHost,
        activity: {},
        eventProperty: {
          composed: true,
          composedPath: () => [shadowButton, shadowHost.shadowRoot, shadowHost, document.body, document],
        },
      })
      clock.tick(EXPIRE_DELAY)

      expect(events.length).toBe(1)
      expect(events[0].target?.selector).toContain(SHADOW_DOM_MARKER)
      expect(events[0].target?.selector).toContain('BUTTON')
    })

    it('does not use an ignored click as the basis of a rage action', () => {
      shadowButton.setAttribute('data-dd-ignore-frustration', 'rage-click')
      const contributingButton = document.createElement('button')
      contributingButton.textContent = 'Contributing Button'
      shadowHost.shadowRoot!.appendChild(contributingButton)
      startClickActionsTracking()

      emulateShadowClick(shadowButton)
      emulateShadowClick(contributingButton)
      emulateShadowClick(contributingButton)
      emulateShadowClick(contributingButton)

      clock.tick(EXPIRE_DELAY)
      expect(events).toHaveLength(2)
      expect(events[0].frustrationTypes).not.toContain(FrustrationType.RAGE_CLICK)
      expect(events[1].frustrationTypes).toContain(FrustrationType.RAGE_CLICK)
      expect(events[1].name).toBe('Contributing Button')
      expect(events[1].events).toHaveLength(3)

      function emulateShadowClick(target: HTMLButtonElement) {
        emulateClick({
          target: shadowHost,
          activity: { delay: 5 },
          eventProperty: {
            composed: true,
            composedPath: () => [target, shadowHost.shadowRoot, shadowHost, document.body, document],
          },
        })
      }
    })
  })

  describe('when composed path selector is enabled', () => {
    it('should return a composed_path_selector', () => {
      startClickActionsTracking()
      emulateClick({
        target: button,
        activity: {},
        eventProperty: {
          composed: true,
          composedPath: () => [button, document.body, document],
        },
      })

      clock.tick(EXPIRE_DELAY)
      expect(events[0].target?.composedPathSelector).toBeDefined()
    })
  })

  describe('ACTION_STARTED and ACTION_DISCARDED notifications', () => {
    it('should not notify ACTION_STARTED for the rage click clone on a normal click', () => {
      startClickActionsTracking()
      const startedIds: string[] = []
      const discardedIds: string[] = []
      lifeCycle.subscribe(LifeCycleEventType.ACTION_STARTED, ({ id }) => startedIds.push(id))
      lifeCycle.subscribe(LifeCycleEventType.ACTION_DISCARDED, ({ id }) => discardedIds.push(id))

      emulateClick({ target: button, activity: {} })
      clock.tick(EXPIRE_DELAY)

      expect(events).toHaveLength(1)
      expect(startedIds).toEqual([events[0].id])
      expect(discardedIds).toEqual([])
    })

    it('should notify ACTION_DISCARDED for each individual click aggregated into a rage click', () => {
      startClickActionsTracking()
      const startedIds: string[] = []
      const discardedIds: string[] = []
      lifeCycle.subscribe(LifeCycleEventType.ACTION_STARTED, ({ id }) => startedIds.push(id))
      lifeCycle.subscribe(LifeCycleEventType.ACTION_DISCARDED, ({ id }) => discardedIds.push(id))

      emulateClick({ target: button, activity: {} })
      clock.tick(10)
      emulateClick({ target: button, activity: {} })
      clock.tick(10)
      emulateClick({ target: button, activity: {} })
      clock.tick(EXPIRE_DELAY)

      expect(events).toHaveLength(1)
      expect(events[0].frustrationTypes).toContain(FrustrationType.RAGE_CLICK)
      expect(startedIds).toHaveLength(3)
      expect(discardedIds).toEqual(startedIds)
      expect(startedIds).not.toContain(events[0].id)
    })

    it('should notify ACTION_DISCARDED when session renewal drops an in-flight click', () => {
      startClickActionsTracking()
      const startedIds: string[] = []
      const discardedIds: string[] = []
      lifeCycle.subscribe(LifeCycleEventType.ACTION_STARTED, ({ id }) => startedIds.push(id))
      lifeCycle.subscribe(LifeCycleEventType.ACTION_DISCARDED, ({ id }) => discardedIds.push(id))

      emulateClick({ target: button, activity: { delay: 50 } })
      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)
      clock.tick(EXPIRE_DELAY)

      expect(events).toHaveLength(0)
      expect(startedIds).toHaveLength(1)
      expect(discardedIds).toEqual(startedIds)
    })
  })
})

describe('finalizeClicks', () => {
  describe('when no rage is detected', () => {
    it('discards the rage click', () => {
      const clicks = [createFakeClick(), createFakeClick()]
      const rageClick = createFakeClick()
      finalizeClicks(clicks, rageClick)
      expect(rageClick.discard).toHaveBeenCalled()
    })

    it('validates individual clicks', () => {
      const clicks = [createFakeClick(), createFakeClick()]
      const rageClick = createFakeClick()
      finalizeClicks(clicks, rageClick)
      clicks.forEach((click) => expect(click.validate).toHaveBeenCalled())
    })
  })

  describe('when rage is detected', () => {
    it('discards individual clicks', () => {
      const clicks = [createFakeClick(), createFakeClick(), createFakeClick()]
      const rageClick = createFakeClick()
      finalizeClicks(clicks, rageClick)
      clicks.forEach((click) => expect(click.discard).toHaveBeenCalled())
    })

    it('validates the rage click', () => {
      const clicks = [createFakeClick(), createFakeClick(), createFakeClick()]
      const rageClick = createFakeClick()
      finalizeClicks(clicks, rageClick)
      expect(rageClick.validate).toHaveBeenCalled()
    })

    it('the rage click should have a "rage" frustration', () => {
      const clicks = [createFakeClick(), createFakeClick(), createFakeClick()]
      const rageClick = createFakeClick()
      finalizeClicks(clicks, rageClick)
      expect(rageClick.addFrustration).toHaveBeenCalledWith(FrustrationType.RAGE_CLICK)
    })
  })
})
