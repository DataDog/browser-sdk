import type { RelativeTime, TimeStamp } from '@datadog/js-core/time'
import type { TrustableEvent } from '@datadog/js-core/dom'
import {
  addEventListener,
  DOM_EVENT,
  getDroppedUntrustedEventsCount,
  setAllowUntrustedEvents,
} from '@datadog/js-core/dom'
import { noop } from '@datadog/js-core/util'
import { createNewEvent, registerCleanupTask, waitAfterNextPaint } from '@datadog/browser-core/test'
import { DefaultPrivacyLevel } from '@datadog/browser-core'
import { createRawRumEvent, mockRumConfiguration } from '../../../test'
import type { RumConfiguration } from '../configuration'
import type { ActionAgentSignalsServer } from '../../rawRumEvent.types'
import { RumEventType, ViewLoadingType } from '../../rawRumEvent.types'
import type { AssembleHookParams, DefaultRumEventAttributes, Hooks } from '../hooks'
import { createHooks } from '../hooks'
import { LifeCycle, LifeCycleEventType } from '../lifeCycle'
import {
  INPUT_KEYDOWN_WINDOW,
  MAX_KEY_INTERVAL,
  ROUTE_CHANGE_GESTURE_WINDOW,
  SCROLL_GESTURE_WINDOW,
  SUBMIT_GESTURE_WINDOW,
  startAgentSignalsCollection,
} from './agentSignalsCollection'

describe('agentSignalsCollection', () => {
  let lifeCycle: LifeCycle
  let hooks: Hooks
  let textInput: HTMLInputElement
  let stopCollection: () => void

  beforeEach(() => {
    textInput = document.createElement('input')
    document.body.appendChild(textInput)
    startCollection()
    registerCleanupTask(() => {
      stopCollection()
      textInput.remove()
    })
  })

  function startCollection(partialConfiguration: Partial<RumConfiguration> = {}) {
    stopCollection?.()
    lifeCycle = new LifeCycle()
    hooks = createHooks()
    stopCollection = startAgentSignalsCollection(lifeCycle, hooks, mockRumConfiguration(partialConfiguration)).stop
  }

  function createView(startTime: number, loadingType?: ViewLoadingType) {
    lifeCycle.notify(LifeCycleEventType.VIEW_CREATED, {
      id: `view-${startTime}`,
      startClocks: { relative: startTime as RelativeTime, timeStamp: startTime as TimeStamp },
      loadingType,
    })
  }

  function getDefaultAttributes(eventType: RumEventType) {
    return hooks.assembleEventDefaults.trigger({
      eventType,
      rawRumEvent: createRawRumEvent(eventType),
      domainContext: {},
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes | undefined
  }

  // Assembles an action event, and sends it unless it is discarded
  function getActionSignals({ discarded = false } = {}): ActionAgentSignalsServer | undefined {
    const attributes = getDefaultAttributes(RumEventType.ACTION)
    if (!discarded) {
      hooks.eventCollected.trigger({ eventType: RumEventType.ACTION, domainContext: {} })
    }
    return (attributes?._dd as { action?: { signals?: ActionAgentSignalsServer } } | undefined)?.action?.signals
  }

  function dispatchKeydown(
    timeStamp: number,
    properties: { [key: string]: unknown } = {},
    target: EventTarget = textInput
  ) {
    target.dispatchEvent(createNewEvent('keydown', { timeStamp, key: 'a', ...properties }))
  }

  function dispatchKeyup(
    timeStamp: number,
    properties: { [key: string]: unknown } = {},
    target: EventTarget = textInput
  ) {
    target.dispatchEvent(createNewEvent('keyup', { timeStamp, key: 'a', ...properties }))
  }

  // Presses a distinct key for each time stamp, and releases it `holdDuration` later
  function pressKeys(timeStamps: number[], holdDuration = 50, target: EventTarget = textInput) {
    timeStamps.forEach((timeStamp, index) => {
      dispatchKeydown(timeStamp, { code: `Key${index}` }, target)
      dispatchKeyup(timeStamp + holdDuration, { code: `Key${index}` }, target)
    })
  }

  function dispatchTextInput(
    timeStamp: number,
    { inputType = 'insertText', isComposing = false }: { inputType?: string; isComposing?: boolean } = {},
    target: HTMLElement = textInput
  ) {
    const event: TrustableEvent = new InputEvent('input', { inputType, isComposing, composed: true })
    event.__ddIsTrusted = true
    Object.defineProperty(event, 'timeStamp', { value: timeStamp })
    // Safari 14.0 ignores InputEventInit.inputType and InputEventInit.isComposing
    Object.defineProperty(event, 'inputType', { value: inputType })
    Object.defineProperty(event, 'isComposing', { value: isComposing })
    target.dispatchEvent(event)
  }

  function appendInput(attributes: { [name: string]: string }, parent: Node = document.body) {
    const input = document.createElement('input')
    Object.entries(attributes).forEach(([name, value]) => input.setAttribute(name, value))
    parent.appendChild(input)
    registerCleanupTask(() => input.remove())
    return input
  }

  it('reports zero counters without interactions', () => {
    createView(0)

    expect(getActionSignals()).toEqual({
      keydown_count: 0,
      input_count: 0,
      input_without_keydown_count: 0,
      paste_count: 0,
      autofill_count: 0,
      submit_without_gesture_count: 0,
      scroll_max_step_px: 0,
      scroll_without_gesture_count: 0,
      route_change_without_gesture_count: 0,
    })
  })

  it('does not add signals to non-action events', () => {
    createView(0)

    expect(getDefaultAttributes(RumEventType.VIEW)).toBeUndefined()
    expect(getDefaultAttributes(RumEventType.ERROR)).toBeUndefined()
  })

  it('ignores interactions before the first view', () => {
    dispatchKeydown(100)
    createView(200)

    expect(getActionSignals()!.keydown_count).toBe(0)
  })

  describe('action signals', () => {
    it('reports the counters since the previous sent action', () => {
      createView(0)
      dispatchKeydown(100)
      expect(getActionSignals()).toEqual({
        keydown_count: 1,
        input_count: 0,
        input_without_keydown_count: 0,
        paste_count: 0,
        autofill_count: 0,
        submit_without_gesture_count: 0,
        scroll_max_step_px: 0,
        scroll_without_gesture_count: 0,
        route_change_without_gesture_count: 0,
      })

      dispatchKeydown(200)
      dispatchKeydown(250)

      expect(getActionSignals()!.keydown_count).toBe(2)
    })

    it('reports the signals of a discarded action on the next action', () => {
      createView(0)
      dispatchKeydown(100)
      getActionSignals({ discarded: true })
      dispatchKeydown(200)

      expect(getActionSignals()!.keydown_count).toBe(2)
    })

    it('keeps counting across views', () => {
      createView(0)
      dispatchKeydown(100)
      createView(5000)
      dispatchKeydown(5100)

      expect(getActionSignals()!.keydown_count).toBe(2)
    })

    it('counts route changes without a gesture since the previous action', () => {
      createView(0, ViewLoadingType.INITIAL_LOAD)
      createView(5000, ViewLoadingType.ROUTE_CHANGE)
      window.dispatchEvent(createNewEvent('pointerdown', { timeStamp: 9900 }))
      createView(10000, ViewLoadingType.ROUTE_CHANGE)

      expect(getActionSignals()!.route_change_without_gesture_count).toBe(1)
      expect(getActionSignals()!.route_change_without_gesture_count).toBe(0)
    })

    it('counts untrusted events dropped since the previous action', () => {
      setAllowUntrustedEvents(false)
      createView(0)
      textInput.dispatchEvent(createNewEvent('keydown', { __ddIsTrusted: undefined }))
      expect(getActionSignals()!.untrusted_event_count).toBe(1)
      textInput.dispatchEvent(createNewEvent('keydown', { __ddIsTrusted: undefined }))
      textInput.dispatchEvent(createNewEvent('keydown', { __ddIsTrusted: undefined }))

      expect(getActionSignals()!.untrusted_event_count).toBe(2)
    })

    it('does not report untrusted events when they are allowed', () => {
      setAllowUntrustedEvents(true)
      createView(0)
      textInput.dispatchEvent(createNewEvent('keydown', { __ddIsTrusted: undefined }))

      expect(getActionSignals()!.untrusted_event_count).toBeUndefined()
    })

    it('stops counting untrusted events when stopped', () => {
      setAllowUntrustedEvents(false)
      stopCollection()
      registerCleanupTask(addEventListener(textInput, DOM_EVENT.KEY_DOWN, noop).stop)
      const droppedCountAfterStop = getDroppedUntrustedEventsCount()
      textInput.dispatchEvent(createNewEvent('keydown', { __ddIsTrusted: undefined }))

      expect(getDroppedUntrustedEventsCount()).toBe(droppedCountAfterStop)
    })

    it('stops adding signals when stopped', () => {
      createView(0)
      stopCollection()

      expect(getActionSignals()).toBeUndefined()
    })
  })

  describe('inputs', () => {
    it('counts keydowns and text inputs', () => {
      createView(0)
      dispatchKeydown(10)
      dispatchTextInput(20)
      dispatchTextInput(30, { inputType: 'deleteContentBackward' })

      expect(getActionSignals()).toEqual(
        jasmine.objectContaining({ keydown_count: 1, input_count: 2, input_without_keydown_count: 0 })
      )
    })

    it('counts text insertions without a recent keydown', () => {
      createView(0)
      dispatchKeydown(10, { key: 'a' })
      dispatchTextInput(10 + INPUT_KEYDOWN_WINDOW + 1)
      dispatchTextInput(10 + INPUT_KEYDOWN_WINDOW + 2, { inputType: 'insertText', isComposing: true })
      dispatchTextInput(10 + INPUT_KEYDOWN_WINDOW + 3, { inputType: 'deleteContentBackward' })

      expect(getActionSignals()).toEqual(jasmine.objectContaining({ input_count: 3, input_without_keydown_count: 1 }))
    })

    it('does not count text insertions within 250 ms of a keydown, and counts those after 250 ms', () => {
      createView(0)
      dispatchKeydown(100, { key: 'a' })
      dispatchTextInput(300)
      dispatchTextInput(360)

      expect(getActionSignals()).toEqual(jasmine.objectContaining({ input_count: 2, input_without_keydown_count: 1 }))
    })

    it('counts a fill after a select-all shortcut as an input without keydown', () => {
      createView(0)
      dispatchKeydown(10, { key: 'Control' })
      dispatchKeydown(20, { key: 'a', ctrlKey: true })
      dispatchTextInput(500)

      expect(getActionSignals()!.input_without_keydown_count).toBe(1)
    })

    it('counts pastes and autofills separately from inputs without keydown', () => {
      createView(0)
      dispatchTextInput(1000, { inputType: 'insertFromPaste' })
      dispatchTextInput(2000, { inputType: 'insertReplacementText' })

      expect(getActionSignals()).toEqual(
        jasmine.objectContaining({ input_count: 2, input_without_keydown_count: 0, paste_count: 1, autofill_count: 1 })
      )
    })

    it('does not count typeless input events as inputs', () => {
      createView(0)
      textInput.dispatchEvent(createNewEvent('input'))
      dispatchTextInput(1000, { inputType: '' })

      expect(getActionSignals()).toEqual(jasmine.objectContaining({ input_count: 0, autofill_count: 0 }))
    })

    function stubMatches(matches: (selector: string) => boolean) {
      spyOn(textInput as { matches: (selector: string) => boolean }, 'matches').and.callFake(matches)
    }

    it('counts typeless input events on autofilled fields as autofills', () => {
      stubMatches((selector) => selector === ':autofill')
      createView(0)
      textInput.dispatchEvent(createNewEvent('input'))

      expect(getActionSignals()).toEqual(jasmine.objectContaining({ input_count: 0, autofill_count: 1 }))
    })

    it('falls back to the prefixed autofill pseudo-class', () => {
      stubMatches((selector) => {
        if (selector === ':autofill') {
          throw new SyntaxError('unsupported selector')
        }
        return selector === ':-webkit-autofill'
      })
      createView(0)
      textInput.dispatchEvent(createNewEvent('input'))

      expect(getActionSignals()!.autofill_count).toBe(1)
    })

    it('ignores inputs on non-text fields', () => {
      const checkbox = appendInput({ type: 'checkbox' })
      createView(0)
      checkbox.dispatchEvent(createNewEvent('input'))
      dispatchTextInput(1000, {}, checkbox)

      expect(getActionSignals()!.input_count).toBe(0)
    })

    it('ignores inputs on radio, range, and select controls', () => {
      const radio = appendInput({ type: 'radio' })
      const range = appendInput({ type: 'range' })
      const select = document.createElement('select')
      document.body.appendChild(select)
      registerCleanupTask(() => select.remove())
      createView(0)
      dispatchTextInput(1000, {}, radio)
      dispatchTextInput(1000, {}, range)
      dispatchTextInput(1000, {}, select)

      expect(getActionSignals()).toEqual(jasmine.objectContaining({ input_count: 0, input_without_keydown_count: 0 }))
    })

    it('counts inputs without a recent keydown on search and url inputs', () => {
      const search = appendInput({ type: 'search' })
      const url = appendInput({ type: 'url' })
      createView(0)
      dispatchTextInput(1000, {}, search)
      dispatchTextInput(1000, {}, url)

      expect(getActionSignals()).toEqual(jasmine.objectContaining({ input_count: 2, input_without_keydown_count: 2 }))
    })

    it('counts inputs on textareas and contenteditable elements', () => {
      const textarea = document.createElement('textarea')
      const editable = document.createElement('div')
      editable.contentEditable = 'true'
      document.body.append(textarea, editable)
      registerCleanupTask(() => {
        textarea.remove()
        editable.remove()
      })
      createView(0)
      dispatchTextInput(1000, {}, textarea)
      dispatchTextInput(1000, {}, editable)

      expect(getActionSignals()!.input_count).toBe(2)
    })
  })

  describe('key intervals', () => {
    it('computes key interval statistics, ignoring auto-repeat and pauses', () => {
      createView(0)
      dispatchKeydown(100)
      dispatchKeydown(200)
      dispatchKeydown(250, { repeat: true })
      dispatchKeydown(300)
      dispatchKeydown(500)
      dispatchKeydown(600)
      dispatchKeydown(800)
      dispatchKeydown(800 + MAX_KEY_INTERVAL + 1)

      expect(getActionSignals()!.key_interval_ms).toEqual({ count: 5, mean: 140, cv: 0.35 })
    })

    it('does not report key intervals with fewer than 5 samples', () => {
      createView(0)
      dispatchKeydown(100)
      dispatchKeydown(200)
      dispatchKeydown(300)
      dispatchKeydown(400)
      dispatchKeydown(500)

      const signals = getActionSignals()!
      expect(signals.keydown_count).toBe(5)
      expect(signals.key_interval_ms).toBeUndefined()
    })

    it('ignores keydowns without a key', () => {
      createView(0)
      textInput.dispatchEvent(new Event('keydown'))
      textInput.dispatchEvent(new Event('keyup'))

      expect(getActionSignals()!.keydown_count).toBe(0)
    })
  })

  describe('key holds', () => {
    it('computes key hold statistics per key', () => {
      createView(0)
      dispatchKeydown(100, { code: 'KeyA' })
      dispatchKeydown(150, { code: 'KeyB' })
      dispatchKeyup(180, { code: 'KeyA' })
      dispatchKeyup(170, { code: 'KeyB' })
      pressKeys([200, 300, 400], 60)

      expect(getActionSignals()!.key_hold_ms).toEqual({ count: 5, mean: 56 })
    })

    it('does not report key holds with fewer than 5 samples', () => {
      createView(0)
      pressKeys([100, 200, 300, 400])

      expect(getActionSignals()!.key_hold_ms).toBeUndefined()
    })

    it('ignores the holds of auto-repeated keys', () => {
      createView(0)
      pressKeys([100, 200, 300, 400, 500])
      dispatchKeydown(1000, { code: 'KeyA' })
      dispatchKeydown(1500, { code: 'KeyA', repeat: true })
      dispatchKeyup(1600, { code: 'KeyA' })

      expect(getActionSignals()!.key_hold_ms).toEqual({ count: 5, mean: 50 })
    })

    it('ignores holds longer than the maximum key interval', () => {
      createView(0)
      pressKeys([100, 200, 300, 400])
      dispatchKeydown(1000, { code: 'KeyA' })
      dispatchKeyup(1000 + MAX_KEY_INTERVAL + 1, { code: 'KeyA' })

      expect(getActionSignals()!.key_hold_ms).toBeUndefined()
    })

    it('ignores modifier keys and keyups without a keydown', () => {
      createView(0)
      dispatchKeydown(100, { code: 'ShiftLeft', key: 'Shift' })
      dispatchKeyup(200, { code: 'ShiftLeft', key: 'Shift' })
      dispatchKeyup(300, { code: 'KeyA' })

      const signals = getActionSignals()!
      expect(signals.keydown_count).toBe(0)
      expect(signals.key_hold_ms).toBeUndefined()
    })
    ;[
      { description: 'the window loses focus', loseFocus: () => window.dispatchEvent(createNewEvent('blur')) },
      {
        description: 'the page visibility changes',
        loseFocus: () => document.dispatchEvent(createNewEvent('visibilitychange')),
      },
    ].forEach(({ description, loseFocus }) => {
      it(`forgets pressed keys when ${description}`, () => {
        createView(0)
        pressKeys([100, 200, 300, 400])
        dispatchKeydown(1000, { code: 'KeyA' })
        loseFocus()
        dispatchKeyup(1050, { code: 'KeyA' })

        expect(getActionSignals()!.key_hold_ms).toBeUndefined()
      })
    })
  })

  describe('masked fields', () => {
    const maskedFields: Array<{ description: string; attributes: { [name: string]: string } }> = [
      { description: 'password inputs', attributes: { type: 'password' } },
      { description: 'credit card inputs', attributes: { autocomplete: 'cc-number' } },
      { description: 'inputs with a mask privacy level', attributes: { 'data-dd-privacy': 'mask' } },
      {
        description: 'inputs with a mask-unless-allowlisted privacy level',
        attributes: { 'data-dd-privacy': 'mask-unless-allowlisted' },
      },
      { description: 'hidden elements', attributes: { 'data-dd-privacy': 'hidden' } },
    ]
    maskedFields.forEach(({ description, attributes }) => {
      it(`ignores keys and inputs in ${description}`, () => {
        const maskedInput = appendInput(attributes)
        createView(0)
        dispatchKeydown(100, {}, maskedInput)
        dispatchTextInput(1000, {}, maskedInput)

        expect(getActionSignals()).toEqual(
          jasmine.objectContaining({ keydown_count: 0, input_count: 0, input_without_keydown_count: 0 })
        )
      })
    })

    it('does not measure key intervals spanning a masked field', () => {
      const passwordInput = appendInput({ type: 'password' })
      createView(0)
      dispatchKeydown(100)
      dispatchKeydown(200, {}, passwordInput)
      dispatchKeydown(300)
      dispatchKeydown(400)
      dispatchKeydown(500)
      dispatchKeydown(600)
      dispatchKeydown(700)
      dispatchKeydown(800)

      expect(getActionSignals()!.key_interval_ms).toEqual({ count: 5, mean: 100, cv: 0 })
    })

    it('ignores keys released in masked fields', () => {
      const passwordInput = appendInput({ type: 'password' })
      createView(0)
      pressKeys([100, 200, 300, 400])
      dispatchKeydown(1000, { code: 'KeyA' })
      dispatchKeyup(1050, { code: 'KeyA' }, passwordInput)

      expect(getActionSignals()!.key_hold_ms).toBeUndefined()
    })

    it('forgets a key pressed again in a masked field', () => {
      const passwordInput = appendInput({ type: 'password' })
      createView(0)
      pressKeys([100, 200, 300, 400])
      dispatchKeydown(1000, { code: 'KeyA' })
      dispatchKeydown(1500, { code: 'KeyA' }, passwordInput)
      dispatchKeyup(1550, { code: 'KeyA' })

      expect(getActionSignals()!.key_hold_ms).toBeUndefined()
    })

    it('ignores every field when the default privacy level is mask', () => {
      startCollection({ defaultPrivacyLevel: DefaultPrivacyLevel.MASK })
      createView(0)
      dispatchKeydown(100)
      dispatchTextInput(110)

      expect(getActionSignals()).toEqual(jasmine.objectContaining({ keydown_count: 0, input_count: 0 }))
    })

    it('ignores every field when the default privacy level is mask-unless-allowlisted', () => {
      startCollection({ defaultPrivacyLevel: DefaultPrivacyLevel.MASK_UNLESS_ALLOWLISTED })
      createView(0)
      dispatchKeydown(100)
      dispatchTextInput(110)

      expect(getActionSignals()).toEqual(jasmine.objectContaining({ keydown_count: 0, input_count: 0 }))
    })

    it('keeps counting fields with the default mask-user-input privacy level', () => {
      startCollection({ defaultPrivacyLevel: DefaultPrivacyLevel.MASK_USER_INPUT })
      createView(0)
      dispatchKeydown(100)
      dispatchTextInput(110)

      expect(getActionSignals()).toEqual(jasmine.objectContaining({ keydown_count: 1, input_count: 1 }))
    })

    it('counts keys pressed outside of fields', () => {
      createView(0)
      dispatchKeydown(100, {}, document.body)
      dispatchKeydown(200, {}, document)

      expect(getActionSignals()!.keydown_count).toBe(2)
    })

    it('ignores keys pressed on other elements', () => {
      const button = document.createElement('button')
      document.body.appendChild(button)
      registerCleanupTask(() => button.remove())
      createView(0)
      dispatchKeydown(100, {}, button)

      expect(getActionSignals()!.keydown_count).toBe(0)
    })

    it('notices a field becoming masked while focused', () => {
      createView(0)
      dispatchKeydown(100)
      textInput.type = 'password'
      dispatchKeydown(200)

      expect(getActionSignals()!.keydown_count).toBe(1)
    })

    it('notices a field ancestor becoming masked on the next focus', () => {
      const container = document.createElement('div')
      document.body.appendChild(container)
      registerCleanupTask(() => container.remove())
      const input = appendInput({}, container)
      createView(0)
      dispatchKeydown(100, {}, input)
      container.setAttribute('data-dd-privacy', 'mask')
      input.dispatchEvent(createNewEvent('focus'))
      dispatchKeydown(200, {}, input)

      expect(getActionSignals()!.keydown_count).toBe(1)
    })

    describe('in shadow roots', () => {
      function dispatchComposedEvent(target: EventTarget, type: string, properties: { [key: string]: unknown }) {
        const event: TrustableEvent = new Event(type, { bubbles: true, composed: true })
        event.__ddIsTrusted = true
        Object.entries(properties).forEach(([name, value]) => Object.defineProperty(event, name, { value }))
        target.dispatchEvent(event)
      }

      ;(['open', 'closed'] as const).forEach((mode) => {
        it(`ignores keys and inputs in a password input inside a ${mode} shadow root`, () => {
          const host = document.createElement('div')
          document.body.appendChild(host)
          registerCleanupTask(() => host.remove())
          const passwordInput = appendInput({ type: 'password' }, host.attachShadow({ mode }))
          createView(0)
          dispatchComposedEvent(passwordInput, 'keydown', { key: 'a', code: 'KeyA', timeStamp: 100 })
          dispatchComposedEvent(passwordInput, 'keyup', { key: 'a', code: 'KeyA', timeStamp: 150 })
          dispatchTextInput(200, {}, passwordInput)

          expect(getActionSignals()).toEqual(jasmine.objectContaining({ keydown_count: 0, input_count: 0 }))
        })
      })

      it('counts keys in a text input inside an open shadow root', () => {
        const host = document.createElement('div')
        document.body.appendChild(host)
        registerCleanupTask(() => host.remove())
        const input = appendInput({}, host.attachShadow({ mode: 'open' }))
        createView(0)
        dispatchComposedEvent(input, 'keydown', { key: 'a', code: 'KeyA', timeStamp: 100 })

        expect(getActionSignals()!.keydown_count).toBe(1)
      })
    })
  })

  describe('form submits', () => {
    function dispatchSubmit(timeStamp: number) {
      const form = document.createElement('form')
      // Prevent Firefox < 85 from submitting the form on synthetic submit events
      form.onsubmit = (event) => event.preventDefault()
      document.body.appendChild(form)
      const event: TrustableEvent = new Event('submit', { cancelable: true })
      event.__ddIsTrusted = true
      Object.defineProperty(event, 'timeStamp', { value: timeStamp })
      form.dispatchEvent(event)
      form.remove()
    }

    it('counts submits without a recent gesture', () => {
      createView(0)
      dispatchSubmit(1000)
      window.dispatchEvent(createNewEvent('pointerdown', { timeStamp: 2000 }))
      dispatchSubmit(2000 + SUBMIT_GESTURE_WINDOW)
      dispatchSubmit(2000 + SUBMIT_GESTURE_WINDOW + 1)

      expect(getActionSignals()!.submit_without_gesture_count).toBe(2)
    })

    it('considers keydowns and touchstarts as gestures', () => {
      createView(0)
      dispatchKeydown(1000)
      dispatchSubmit(1100)
      window.dispatchEvent(createNewEvent('touchstart', { timeStamp: 2000 }))
      dispatchSubmit(2100)

      expect(getActionSignals()!.submit_without_gesture_count).toBe(0)
    })

    it('considers the end of long presses as gestures', () => {
      createView(0)
      window.dispatchEvent(createNewEvent('pointerdown', { timeStamp: 1000 }))
      window.dispatchEvent(createNewEvent('pointerup', { timeStamp: 1000 + SUBMIT_GESTURE_WINDOW + 100 }))
      dispatchSubmit(1000 + SUBMIT_GESTURE_WINDOW + 150)
      dispatchKeydown(3000)
      dispatchKeyup(3000 + SUBMIT_GESTURE_WINDOW + 100)
      dispatchSubmit(3000 + SUBMIT_GESTURE_WINDOW + 150)

      expect(getActionSignals()!.submit_without_gesture_count).toBe(0)
    })

    it('considers trusted clicks as gestures', () => {
      createView(0)
      window.dispatchEvent(createNewEvent('click', { timeStamp: 1000 }))
      dispatchSubmit(1100)
      window.dispatchEvent(createNewEvent('click', { timeStamp: 5000, __ddIsTrusted: undefined }))
      dispatchSubmit(5100)

      expect(getActionSignals()!.submit_without_gesture_count).toBe(1)
    })

    it('does not consider back/forward navigations as gestures', () => {
      createView(0)
      window.dispatchEvent(createNewEvent('popstate', { timeStamp: 1000 }))
      dispatchSubmit(1100)

      expect(getActionSignals()!.submit_without_gesture_count).toBe(1)
    })
  })

  describe('scrolls', () => {
    function dispatchScroll(timeStamp: number, target: EventTarget = document) {
      target.dispatchEvent(createNewEvent('scroll', { timeStamp }))
    }

    afterEach(async () => {
      document.body.style.removeProperty('margin-bottom')
      window.scrollTo(0, 0)
      // Wait for the asynchronous scroll events so they do not reach the next tests
      await waitAfterNextPaint()
    })

    it('reports the largest document scroll step', () => {
      document.body.style.setProperty('margin-bottom', '5000px')
      createView(0)
      window.scrollTo(0, 300)
      dispatchScroll(1000)
      window.scrollTo(0, 350)
      dispatchScroll(1010)

      expect(getActionSignals()!.scroll_max_step_px).toBe(300)
    })

    it('counts scrolls not started by a wheel, key, touch or pointer gesture', () => {
      createView(0)
      dispatchScroll(1000)
      dispatchScroll(1000 + SCROLL_GESTURE_WINDOW)
      window.dispatchEvent(createNewEvent('wheel', { timeStamp: 2000 }))
      dispatchScroll(2000 + SCROLL_GESTURE_WINDOW)
      window.dispatchEvent(createNewEvent('touchmove', { timeStamp: 3000 }))
      dispatchScroll(3050)
      dispatchScroll(4000)

      expect(getActionSignals()!.scroll_without_gesture_count).toBe(2)
    })

    it('considers the end of a press as a gesture', () => {
      createView(0)
      window.dispatchEvent(createNewEvent('pointerdown', { timeStamp: 1000 }))
      window.dispatchEvent(createNewEvent('pointerup', { timeStamp: 1150 }))
      dispatchScroll(1170)
      dispatchKeydown(3000)
      dispatchKeyup(3150)
      dispatchScroll(3170)

      expect(getActionSignals()!.scroll_without_gesture_count).toBe(0)
    })

    it('ignores element scrolls', () => {
      createView(0)
      dispatchScroll(1000, textInput)

      expect(getActionSignals()!.scroll_without_gesture_count).toBe(0)
    })
  })

  describe('route changes', () => {
    it('counts and times a route change without a preceding gesture', () => {
      createView(0)
      dispatchKeydown(100)
      createView(100 + ROUTE_CHANGE_GESTURE_WINDOW + 1, ViewLoadingType.ROUTE_CHANGE)

      expect(getActionSignals()).toEqual(
        jasmine.objectContaining({
          route_change_without_gesture_count: 1,
          route_change_time_since_gesture_ms: ROUTE_CHANGE_GESTURE_WINDOW + 1,
        })
      )
    })

    it('does not time a route change before any gesture', () => {
      createView(0)
      createView(5000, ViewLoadingType.ROUTE_CHANGE)

      const signals = getActionSignals()!
      expect(signals.route_change_without_gesture_count).toBe(1)
      expect(signals.route_change_time_since_gesture_ms).toBeUndefined()
    })

    it('does not count a route change shortly after a pointerdown', () => {
      createView(0)
      window.dispatchEvent(createNewEvent('pointerdown', { timeStamp: 4900 }))
      createView(5000, ViewLoadingType.ROUTE_CHANGE)

      expect(getActionSignals()).toEqual(
        jasmine.objectContaining({ route_change_without_gesture_count: 0, route_change_time_since_gesture_ms: 100 })
      )
    })

    it('does not count a route change right after popstate', () => {
      createView(0)
      window.dispatchEvent(createNewEvent('popstate', { timeStamp: 4900 }))
      createView(5000, ViewLoadingType.ROUTE_CHANGE)

      expect(getActionSignals()).toEqual(
        jasmine.objectContaining({ route_change_without_gesture_count: 0, route_change_time_since_gesture_ms: 100 })
      )
    })

    it('times the last route change since the previous action', () => {
      createView(0)
      window.dispatchEvent(createNewEvent('pointerdown', { timeStamp: 4900 }))
      createView(5000, ViewLoadingType.ROUTE_CHANGE)
      createView(5000 + ROUTE_CHANGE_GESTURE_WINDOW + 1000, ViewLoadingType.ROUTE_CHANGE)

      expect(getActionSignals()).toEqual(
        jasmine.objectContaining({
          route_change_without_gesture_count: 1,
          route_change_time_since_gesture_ms: ROUTE_CHANGE_GESTURE_WINDOW + 1100,
        })
      )
    })

    it('does not report route change signals on initial loads', () => {
      createView(0, ViewLoadingType.INITIAL_LOAD)

      const signals = getActionSignals()!
      expect(signals.route_change_without_gesture_count).toBe(0)
      expect(signals.route_change_time_since_gesture_ms).toBeUndefined()
    })
  })
})
