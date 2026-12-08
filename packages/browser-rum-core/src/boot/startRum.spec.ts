import {
  ONE_MINUTE,
  ONE_SECOND,
  clocksNow,
  toServerDuration,
  relativeNow,
  relativeToClocks,
} from '@datadog/js-core/time'
import type { Duration } from '@datadog/js-core/time'
import type { BufferedData, SessionManager } from '@datadog/browser-core'
import { findLast, createIdentityEncoder } from '@datadog/browser-core'
import { Observable, BufferedObservable, noop } from '@datadog/js-core/util'
import type { Clock, SessionManagerMock } from '@datadog/browser-core/test'
import {
  createNewEvent,
  interceptRequests,
  mockClock,
  mockEventBridge,
  registerCleanupTask,
  createFakeTelemetryObject,
  createSessionManagerMock,
} from '@datadog/browser-core/test'
import { mockRumConfiguration, noopProfilerApi, noopRecorderApi } from '../../test'
import { LifeCycle, LifeCycleEventType } from '../domain/lifeCycle'
import { SESSION_KEEP_ALIVE_INTERVAL, THROTTLE_VIEW_UPDATE_PERIOD } from '../domain/view/trackViews'
import type { RumErrorEvent, RumEvent, RumViewEvent } from '../rumEvent.types'
import type { RumConfiguration } from '../domain/configuration'
import { RumEventType } from '../rawRumEvent.types'
import { createHooks } from '../domain/hooks'
import { startRum, startRumEventCollection } from './startRum'

function collectServerEvents(lifeCycle: LifeCycle) {
  const serverRumEvents: RumEvent[] = []
  lifeCycle.subscribe(LifeCycleEventType.RUM_EVENT_COLLECTED, (serverRumEvent) => {
    serverRumEvents.push(serverRumEvent)
  })
  return serverRumEvents
}

function startRumStub(
  lifeCycle: LifeCycle,
  configuration: RumConfiguration,
  sessionManager: SessionManager,
  reportError: (message: string) => void
) {
  const hooks = createHooks()

  const { stop: rumEventCollectionStop } = startRumEventCollection(
    lifeCycle,
    hooks,
    configuration,
    sessionManager,
    noopRecorderApi,
    undefined,
    new Observable(),
    undefined,
    reportError
  )

  return {
    stop: () => {
      rumEventCollectionStop()
    },
  }
}

describe('session expiration lifecycle', () => {
  it('notifies session expiration with clocks captured when the session expires', () => {
    const clock = mockClock()
    const sessionManager = createSessionManagerMock()
    const notifySpy = spyOn(LifeCycle.prototype, 'notify').and.callThrough()
    const { stop } = startRum(
      mockRumConfiguration(),
      sessionManager,
      noopRecorderApi,
      noopProfilerApi,
      undefined,
      createIdentityEncoder,
      new BufferedObservable<BufferedData>(100),
      createFakeTelemetryObject(),
      createHooks()
    )
    registerCleanupTask(stop)

    clock.tick(123)
    const endClocks = relativeToClocks(relativeNow())
    sessionManager.expire()

    expect(notifySpy).toHaveBeenCalledWith(LifeCycleEventType.SESSION_EXPIRED, { endClocks })
  })
})

describe('rum session', () => {
  let serverRumEvents: RumEvent[]
  let lifeCycle: LifeCycle
  let sessionManager: SessionManagerMock

  beforeEach(() => {
    lifeCycle = new LifeCycle()
    sessionManager = createSessionManagerMock().setId('42')

    serverRumEvents = collectServerEvents(lifeCycle)
    const { stop } = startRumStub(lifeCycle, mockRumConfiguration(), sessionManager, noop)

    registerCleanupTask(stop)
  })

  it('when the session is renewed, a new view event should be sent', () => {
    expect(serverRumEvents.length).toEqual(1)
    expect(serverRumEvents[0].type).toEqual('view')
    expect(serverRumEvents[0].session.id).toEqual('42')

    lifeCycle.notify(LifeCycleEventType.SESSION_EXPIRED, { endClocks: relativeToClocks(relativeNow()) })
    expect(serverRumEvents.length).toEqual(2)

    sessionManager.setId('43')
    lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)

    expect(serverRumEvents.length).toEqual(3)

    // New view event
    expect(serverRumEvents[2].type).toEqual('view')
    expect(serverRumEvents[2].session.id).toEqual('43')
    expect(serverRumEvents[2].view.id).not.toEqual(serverRumEvents[0].view.id)
  })
})

describe('rum session keep alive', () => {
  let lifeCycle: LifeCycle
  let clock: Clock
  let sessionManager: SessionManagerMock
  let serverRumEvents: RumEvent[]

  beforeEach(() => {
    lifeCycle = new LifeCycle()
    clock = mockClock()
    sessionManager = createSessionManagerMock().setId('1234')

    serverRumEvents = collectServerEvents(lifeCycle)
    const { stop } = startRumStub(lifeCycle, mockRumConfiguration(), sessionManager, noop)

    registerCleanupTask(() => {
      stop()
    })
  })

  it('should send a view update regularly', () => {
    // clear initial events
    clock.tick(SESSION_KEEP_ALIVE_INTERVAL * 0.9)
    serverRumEvents.length = 0

    clock.tick(SESSION_KEEP_ALIVE_INTERVAL * 0.1)

    // view update
    expect(serverRumEvents.length).toEqual(1)
    expect(serverRumEvents[0].type).toEqual('view')

    clock.tick(SESSION_KEEP_ALIVE_INTERVAL)

    // view update
    expect(serverRumEvents.length).toEqual(2)
    expect(serverRumEvents[1].type).toEqual('view')
  })

  it('should not send view update when sessionManager is expired', () => {
    // clear initial events
    clock.tick(SESSION_KEEP_ALIVE_INTERVAL * 0.9)
    serverRumEvents.length = 0

    // expire session
    sessionManager.setNotTracked()

    clock.tick(SESSION_KEEP_ALIVE_INTERVAL * 0.1)

    expect(serverRumEvents.length).toEqual(0)
  })
})

describe('view events', () => {
  let clock: Clock
  let interceptor: ReturnType<typeof interceptRequests>
  let stop: () => void

  function setupViewCollectionTest() {
    const startResult = startRum(
      mockRumConfiguration(),
      createSessionManagerMock(),
      noopRecorderApi,
      noopProfilerApi,
      undefined,
      createIdentityEncoder,
      new BufferedObservable<BufferedData>(100),
      createFakeTelemetryObject(),
      createHooks(),
      'rum'
    )

    stop = startResult.stop
    interceptor = interceptRequests()
  }

  beforeEach(() => {
    clock = mockClock()

    registerCleanupTask(() => {
      stop()
    })
  })

  it('sends a view update on page unload when bridge is absent', () => {
    // Note: this test is intentionally very high level to make sure the view update is correctly
    // made right before flushing the Batch.

    // Arbitrary duration to simulate a non-zero view duration
    const VIEW_DURATION = ONE_SECOND as Duration

    setupViewCollectionTest()

    clock.tick(VIEW_DURATION - relativeNow())
    window.dispatchEvent(createNewEvent('beforeunload'))

    const lastRumEvents = interceptor.requests[interceptor.requests.length - 1].body
      .split('\n')
      .map((line) => JSON.parse(line) as RumEvent)
    const lastRumViewEvent = findLast(
      lastRumEvents,
      (serverRumEvent): serverRumEvent is RumViewEvent => serverRumEvent.type === RumEventType.VIEW
    )!

    expect(lastRumViewEvent.view.time_spent).toBe(toServerDuration(VIEW_DURATION))
  })

  it('sends a view update on page unload when bridge is present', () => {
    const eventBridge = mockEventBridge()
    const sendSpy = spyOn(eventBridge, 'send')

    const VIEW_DURATION = ONE_SECOND as Duration

    setupViewCollectionTest()

    clock.tick(VIEW_DURATION - relativeNow())
    window.dispatchEvent(createNewEvent('beforeunload'))

    const lastBridgeMessage = JSON.parse(sendSpy.calls.mostRecent().args[0]) as {
      eventType: 'rum'
      event: RumEvent
    }
    expect(lastBridgeMessage.event.type).toBe('view')
    expect(lastBridgeMessage.event.view.time_spent).toBe(toServerDuration(VIEW_DURATION))
  })

  it('sends a view update with the correct sdk name', () => {
    // Arbitrary duration to simulate a non-zero view duration
    const VIEW_DURATION = ONE_SECOND as Duration

    setupViewCollectionTest()

    clock.tick(VIEW_DURATION - relativeNow())
    window.dispatchEvent(createNewEvent('beforeunload'))

    const lastRumEvents = interceptor.requests[interceptor.requests.length - 1].body
      .split('\n')
      .map((line) => JSON.parse(line) as RumEvent)
    const lastRumViewEvent = findLast(
      lastRumEvents,
      (serverRumEvent): serverRumEvent is RumViewEvent => serverRumEvent.type === RumEventType.VIEW
    )!
    expect(lastRumViewEvent._dd.sdk_name).toBe('rum')
  })
})

describe('structured error collection', () => {
  let clock: Clock

  beforeEach(() => {
    clock = mockClock()
  })

  function setup(partialConfiguration: Partial<RumConfiguration> = {}) {
    mockEventBridge()
    const result = startRum(
      mockRumConfiguration(partialConfiguration),
      createSessionManagerMock().setId('structured-error-session'),
      noopRecorderApi,
      noopProfilerApi,
      { name: 'first view' },
      createIdentityEncoder,
      new BufferedObservable<BufferedData>(100),
      createFakeTelemetryObject(),
      createHooks()
    )
    registerCleanupTask(result.stop)
    const events = collectServerEvents(result.lifeCycle)
    return { result, events }
  }

  it('associates a delayed error with its capture-time view and updates that view error count', () => {
    const { result, events } = setup()
    clock.tick(100)
    const startClocks = clocksNow()
    const firstViewId = result.viewHistory.findView(startClocks.relative)!.id
    clock.tick(100)
    result.startView({ name: 'second view' })
    const secondViewId = result.viewHistory.findView()!.id

    result.addErrorWithStacktrace({
      message: 'Dart failure',
      stack: '#0 Widget.build (package:app/widget.dart:42:3)',
      type: 'StateError',
      sourceType: 'flutter',
      startClocks,
    })
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    const error = events.find((event): event is RumErrorEvent => event.type === RumEventType.ERROR)!
    expect(error.date).toBe(startClocks.timeStamp)
    expect(error.view.id).toBe(firstViewId)
    expect(error.session.id).toBe('structured-error-session')
    expect(error.error.stack).toBe('#0 Widget.build (package:app/widget.dart:42:3)')
    const firstView = findLast(
      events,
      (event): event is RumViewEvent => event.type === RumEventType.VIEW && event.view.id === firstViewId
    )!
    const secondView = findLast(
      events,
      (event): event is RumViewEvent => event.type === RumEventType.VIEW && event.view.id === secondViewId
    )!
    expect(firstView.view.error.count).toBe(1)
    expect(secondView.view.error.count).toBe(0)
  })

  it('respects beforeSend rejection without incrementing the view error count', () => {
    const { result, events } = setup({ beforeSend: (event) => event.type !== RumEventType.ERROR })
    result.addErrorWithStacktrace({ message: 'discarded error', startClocks: clocksNow() })
    clock.tick(THROTTLE_VIEW_UPDATE_PERIOD)

    expect(events.some((event) => event.type === RumEventType.ERROR)).toBeFalse()
    const view = findLast(events, (event): event is RumViewEvent => event.type === RumEventType.VIEW)!
    expect(view.view.error.count).toBe(0)
  })

  it('shares the error rate limit with the existing addError API', () => {
    const { result, events } = setup()
    const startClocks = clocksNow()
    for (let index = 0; index < 3000; index++) {
      result.addError({ error: 'existing error', handlingStack: '', startClocks })
    }

    result.addErrorWithStacktrace({ message: 'rate-limited error', startClocks })
    expect(
      events.some((event) => event.type === RumEventType.ERROR && event.error.message === 'rate-limited error')
    ).toBeFalse()

    clock.tick(ONE_MINUTE)
    result.addErrorWithStacktrace({ message: 'allowed after reset', startClocks: clocksNow() })
    expect(
      events.some((event) => event.type === RumEventType.ERROR && event.error.message === 'allowed after reset')
    ).toBeTrue()
  })
})
