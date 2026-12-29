import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RelativeTime, Duration, ServerDuration, TimeStamp } from '@datadog/js-core/time'
import { ONE_SECOND } from '@datadog/js-core/time'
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
import { startActionCollection } from './actionCollection'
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
      expect(rawRumEvents[0].domainContext).toEqual(expect.objectContaining({ elementStack: 'mfe-stack' }))
    })

    it('replaces the registered stack for subsequent clicks', () => {
      attachElementStack(button, 'first-stack')
      clickButton()
      attachElementStack(button, 'second-stack')
      clickButton()

      expect(rawRumEvents.length).toBe(2)
      expect(rawRumEvents[0].domainContext).toEqual(expect.objectContaining({ elementStack: 'first-stack' }))
      expect(rawRumEvents[1].domainContext).toEqual(expect.objectContaining({ elementStack: 'second-stack' }))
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
      date: expect.any(Number),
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
        id: expect.any(String),
        target: {
          name: 'foo',
        },
        type: ActionType.CUSTOM,
        frustration: {
          type: [],
        },
      },
      date: expect.any(Number),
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
        vi.spyOn(actionContexts, 'findActionId').mockReturnValue(actionId)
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
        vi.spyOn(actionContexts, 'findActionId').mockReturnValue(actionId)
        const defaultRumEventAttributes = hooks.assembleEventDefaults.trigger({
          eventType,
          startTime: 0 as RelativeTime,
        } as AssembleHookParams)

        expect(defaultRumEventAttributes).toEqual(undefined)
      })
    })

    describe('long task association', () => {
      const ACTION_START = 100
      const ACTION_END = 200

      beforeEach(() => {
        vi.spyOn(actionContexts, 'findActionId').mockImplementation((startTime) =>
          startTime !== undefined && startTime >= ACTION_START && startTime <= ACTION_END ? ['action-id'] : []
        )
      })

      function triggerLongTask(startTime: number, duration: number) {
        return hooks.assembleEventDefaults.trigger({
          eventType: RumEventType.LONG_TASK,
          startTime: startTime as RelativeTime,
          duration: duration as Duration,
        } as AssembleHookParams)
      }

      it('should link a long task starting during the action', () => {
        expect(triggerLongTask(150, 100)).toEqual({ type: RumEventType.LONG_TASK, action: { id: ['action-id'] } })
      })

      it('should link a long task starting before the action and ending during it', () => {
        expect(triggerLongTask(96, 67)).toEqual({ type: RumEventType.LONG_TASK, action: { id: ['action-id'] } })
      })

      it('should not duplicate the action id when the long task starts and ends during the action', () => {
        expect(triggerLongTask(120, 50)).toEqual({ type: RumEventType.LONG_TASK, action: { id: ['action-id'] } })
      })

      it('should not link a long task ending before the action', () => {
        expect(triggerLongTask(20, 60)).toBeUndefined()
      })

      it('should not use the end time for other event types', () => {
        expect(
          hooks.assembleEventDefaults.trigger({
            eventType: RumEventType.RESOURCE,
            startTime: 96 as RelativeTime,
            duration: 67 as Duration,
          } as AssembleHookParams)
        ).toBeUndefined()
      })
    })
  })

  describe('assemble telemetry hook', () => {
    it('should add action id', () => {
      const actionId = ['1']
      vi.spyOn(actionContexts, 'findActionId').mockReturnValue(actionId)
      const telemetryEventAttributes = hooks.assembleTelemetry.trigger({
        startTime: 0 as RelativeTime,
      }) as DefaultTelemetryEventAttributes
      // todo: fix telemetry event type
      expect(telemetryEventAttributes.action?.id).toEqual(actionId)
    })

    it('should not add action id if the action is not found', () => {
      vi.spyOn(actionContexts, 'findActionId').mockReturnValue([])
      const telemetryEventAttributes = hooks.assembleTelemetry.trigger({
        startTime: 0 as RelativeTime,
      }) as DefaultTelemetryEventAttributes

      expect(telemetryEventAttributes.action?.id).toEqual([])
    })
  })
})
