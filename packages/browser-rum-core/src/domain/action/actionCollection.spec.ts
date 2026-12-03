import type { RelativeTime, Duration, ServerDuration, TimeStamp } from '@datadog/js-core/time'
import { addDuration, ONE_SECOND } from '@datadog/js-core/time'
import { Observable } from '@datadog/js-core/util'
import { createNewEvent, registerCleanupTask, mockClock } from '@datadog/browser-core/test'
import type { MutationRecord } from '@datadog/js-core/dom'
import { collectAndValidateRawRumEvents, mockRumConfiguration } from '../../../test'
import type { RawRumActionEvent, RawRumEvent } from '../../rawRumEvent.types'
import { RumEventType, ActionType } from '../../rawRumEvent.types'
import type { RawRumEventCollectedData } from '../lifeCycle'
import { LifeCycle, LifeCycleEventType } from '../lifeCycle'
import type { AssembleHookParams, DefaultTelemetryEventAttributes, Hooks } from '../hooks'
import { createHooks } from '../hooks'
import { LONG_TASK_START_TIME_CORRECTION, startActionCollection } from './actionCollection'
import { ActionNameSource } from './actionNameConstants'
import type { ActionContexts } from './actionCollection'

describe('actionCollection', () => {
  const lifeCycle = new LifeCycle()
  let hooks: Hooks
  let attachElementStack: ReturnType<typeof startActionCollection>['attachElementStack']
  let addAction: ReturnType<typeof startActionCollection>['addAction']
  let rawRumEvents: Array<RawRumEventCollectedData<RawRumEvent>>
  let actionContexts: ActionContexts

  beforeEach(() => {
    const domMutationObservable = new Observable<MutationRecord[]>()
    const windowOpenObservable = new Observable<void>()
    hooks = createHooks()

    const actionCollection = startActionCollection(
      lifeCycle,
      hooks,
      domMutationObservable,
      windowOpenObservable,
      mockRumConfiguration()
    )
    registerCleanupTask(actionCollection.stop)
    attachElementStack = actionCollection.attachElementStack
    addAction = actionCollection.addAction
    actionContexts = actionCollection.actionContexts

    rawRumEvents = collectAndValidateRawRumEvents(lifeCycle)
  })

  describe('attachElementStack', () => {
    let button: HTMLButtonElement
    let clock: ReturnType<typeof mockClock>

    beforeEach(() => {
      clock = mockClock()
      button = document.createElement('button')
      button.textContent = 'Click me'
      document.body.appendChild(button)
      registerCleanupTask(() => button.remove())
    })

    function clickButton() {
      const properties = { target: button, isPrimary: true, clientX: 0, clientY: 0 }
      button.dispatchEvent(createNewEvent('pointerdown', properties))
      button.dispatchEvent(createNewEvent('pointerup', properties))
      clock.tick(ONE_SECOND)
    }

    it('attributes clicks to a registered element', () => {
      attachElementStack(button, 'mfe-stack')
      clickButton()

      expect(rawRumEvents.length).toBe(1)
      expect(rawRumEvents[0].domainContext).toEqual(jasmine.objectContaining({ elementStack: 'mfe-stack' }))
    })

    it('replaces the registered stack for subsequent clicks', () => {
      attachElementStack(button, 'first-stack')
      clickButton()
      attachElementStack(button, 'second-stack')
      clickButton()

      expect(rawRumEvents.length).toBe(2)
      expect(rawRumEvents[0].domainContext).toEqual(jasmine.objectContaining({ elementStack: 'first-stack' }))
      expect(rawRumEvents[1].domainContext).toEqual(jasmine.objectContaining({ elementStack: 'second-stack' }))
    })
  })

  it('should create action from auto action with name source', () => {
    const event = createNewEvent('pointerup', { target: document.createElement('button') })
    lifeCycle.notify(LifeCycleEventType.AUTO_ACTION_COMPLETED, {
      counts: {
        errorCount: 10,
        longTaskCount: 10,
        resourceCount: 10,
      },
      frustrationTypes: [],
      duration: 100 as Duration,
      id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      name: 'foo',
      elementStack: 'mfe-stack',
      nameSource: ActionNameSource.TEXT_CONTENT,
      startClocks: { relative: 1234 as RelativeTime, timeStamp: 123456789 as TimeStamp },
      type: ActionType.CLICK,
      event,
      target: {
        selector: '#foo',
        width: 1,
        height: 2,
      },
      position: { x: 1, y: 2 },
      events: [event],
    })

    expect(rawRumEvents[0].startClocks.relative).toBe(1234 as RelativeTime)
    expect(rawRumEvents[0].rawRumEvent).toEqual({
      action: {
        error: {
          count: 10,
        },
        id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        loading_time: (100 * 1e6) as ServerDuration,
        frustration: {
          type: [],
        },
        long_task: {
          count: 10,
        },
        resource: {
          count: 10,
        },
        target: {
          name: 'foo',
        },
        type: ActionType.CLICK,
      },
      date: jasmine.any(Number),
      type: RumEventType.ACTION,
      _dd: {
        action: {
          target: {
            selector: '#foo',
            width: 1,
            height: 2,
            composed_path_selector: undefined,
          },
          name_source: 'text_content',
          position: {
            x: 1,
            y: 2,
          },
        },
      },
    })
    expect(rawRumEvents[0].domainContext).toEqual({
      events: [event],
      elementStack: 'mfe-stack',
    })
  })

  it('should add the pointer signals of auto actions', () => {
    const event = createNewEvent('pointerup', { target: document.createElement('button') })
    const pointer = {
      pointer_type: 'mouse',
      move_sample_count: 12,
      time_since_last_move_ms: 67,
      coalesced_max_count: 2,
      down_jump_px: 3,
    }
    lifeCycle.notify(LifeCycleEventType.AUTO_ACTION_COMPLETED, {
      counts: { errorCount: 0, longTaskCount: 0, resourceCount: 0 },
      frustrationTypes: [],
      duration: 100 as Duration,
      id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      name: 'foo',
      nameSource: ActionNameSource.TEXT_CONTENT,
      startClocks: { relative: 1234 as RelativeTime, timeStamp: 123456789 as TimeStamp },
      type: ActionType.CLICK,
      event,
      pointer,
      events: [event],
    })

    const actionDd = (rawRumEvents[0].rawRumEvent as RawRumActionEvent)._dd!.action!
    expect(actionDd.pointer).toEqual(pointer)
  })

  it('should create action from custom action', () => {
    addAction({
      name: 'foo',
      startClocks: { relative: 1234 as RelativeTime, timeStamp: 123456789 as TimeStamp },
      type: ActionType.CUSTOM,
      context: { foo: 'bar' },
    })

    expect(rawRumEvents[0].startClocks.relative).toBe(1234 as RelativeTime)
    expect(rawRumEvents[0].rawRumEvent).toEqual({
      action: {
        id: jasmine.any(String),
        target: {
          name: 'foo',
        },
        type: ActionType.CUSTOM,
        frustration: {
          type: [],
        },
      },
      date: jasmine.any(Number),
      type: RumEventType.ACTION,
      context: { foo: 'bar' },
    })

    expect(rawRumEvents[0].domainContext).toEqual({ handlingStack: undefined })
  })
  it('should not set the loading time field of the action', () => {
    const event = createNewEvent('pointerup', { target: document.createElement('button') })
    lifeCycle.notify(LifeCycleEventType.AUTO_ACTION_COMPLETED, {
      counts: {
        errorCount: 0,
        longTaskCount: 0,
        resourceCount: 0,
      },
      duration: -10 as Duration,
      event,
      events: [event],
      frustrationTypes: [],
      id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      name: 'foo',
      nameSource: ActionNameSource.TEXT_CONTENT,
      startClocks: { relative: 0 as RelativeTime, timeStamp: 0 as TimeStamp },
      type: ActionType.CLICK,
    })
    expect((rawRumEvents[0].rawRumEvent as RawRumActionEvent).action.loading_time).toBeUndefined()
  })

  it('should create action with handling stack', () => {
    addAction({
      name: 'foo',
      startClocks: { relative: 1234 as RelativeTime, timeStamp: 123456789 as TimeStamp },
      type: ActionType.CUSTOM,
      handlingStack: 'Error\n    at foo\n    at bar',
    })

    expect(rawRumEvents[0].domainContext).toEqual({
      handlingStack: 'Error\n    at foo\n    at bar',
    })
  })

  describe('assembly hook', () => {
    ;[RumEventType.RESOURCE, RumEventType.LONG_TASK, RumEventType.ERROR].forEach((eventType) => {
      it(`should add action properties on ${eventType} from the context`, () => {
        const actionId = ['1']
        spyOn(actionContexts, 'findActionId').and.returnValue(actionId)
        const defaultRumEventAttributes = hooks.assembleEventDefaults.trigger({
          eventType,
          startTime: 0 as RelativeTime,
        } as AssembleHookParams)

        expect(defaultRumEventAttributes).toEqual({ type: eventType, action: { id: actionId } })
      })
    })
    ;[RumEventType.VIEW, RumEventType.VITAL].forEach((eventType) => {
      it(`should not add action properties on ${eventType} from the context`, () => {
        const actionId = ['1']
        spyOn(actionContexts, 'findActionId').and.returnValue(actionId)
        const defaultRumEventAttributes = hooks.assembleEventDefaults.trigger({
          eventType,
          startTime: 0 as RelativeTime,
        } as AssembleHookParams)

        expect(defaultRumEventAttributes).toEqual(undefined)
      })
    })

    it('should add action properties on long task from the context when the start time is slightly before the action start time', () => {
      const longTaskStartTime = 100 as RelativeTime
      const findActionIdSpy = spyOn(actionContexts, 'findActionId').and.returnValue([])

      hooks.assembleEventDefaults.trigger({
        eventType: RumEventType.LONG_TASK,
        startTime: longTaskStartTime,
        duration: 50 as Duration,
      } as AssembleHookParams)

      const [correctedStartTime] = findActionIdSpy.calls.mostRecent().args
      expect(correctedStartTime).toEqual(addDuration(longTaskStartTime, LONG_TASK_START_TIME_CORRECTION))
    })
  })

  describe('assemble telemetry hook', () => {
    it('should add action id', () => {
      const actionId = ['1']
      spyOn(actionContexts, 'findActionId').and.returnValue(actionId)
      const telemetryEventAttributes = hooks.assembleTelemetry.trigger({
        startTime: 0 as RelativeTime,
      }) as DefaultTelemetryEventAttributes
      // todo: fix telemetry event type
      expect(telemetryEventAttributes.action?.id).toEqual(actionId)
    })

    it('should not add action id if the action is not found', () => {
      spyOn(actionContexts, 'findActionId').and.returnValue([])
      const telemetryEventAttributes = hooks.assembleTelemetry.trigger({
        startTime: 0 as RelativeTime,
      }) as DefaultTelemetryEventAttributes

      expect(telemetryEventAttributes.action?.id).toEqual([])
    })
  })
})
