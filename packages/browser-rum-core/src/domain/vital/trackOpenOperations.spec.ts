import { createContextManager, PageExitReason, SESSION_EXPIRATION_DELAY } from '@datadog/browser-core'
import { createNewEvent, mockClock, registerCleanupTask, startMockTelemetry } from '@datadog/browser-core/test'
import { clocksNow } from '@datadog/js-core/time'
import { LifeCycle, LifeCycleEventType } from '../lifeCycle'
import {
  LEFT_OPERATIONS_MAX_DELAY,
  MAX_TRACKED_OPEN_OPERATIONS,
  OPEN_OPERATIONS_STORAGE_KEY,
  trackOpenOperations,
} from './trackOpenOperations'

describe('trackOpenOperations', () => {
  let lifeCycle: LifeCycle
  let abandonOperationSpy: jasmine.Spy<(name: string, operationKey: string | undefined) => void>
  let tracker: ReturnType<typeof trackOpenOperations>

  beforeEach(() => {
    clearStoredOperations()
    registerCleanupTask(clearStoredOperations)
    lifeCycle = new LifeCycle()
    abandonOperationSpy = jasmine.createSpy('abandonOperation')
    tracker = trackOpenOperations(lifeCycle, abandonOperationSpy)
    registerCleanupTask(tracker.stop)
  })

  function terminatePage() {
    lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.PAGE_TERMINATED)
  }

  it('abandons an open operation when the page is terminated', () => {
    tracker.start('foo', 'key')

    terminatePage()

    expect(abandonOperationSpy).toHaveBeenCalledOnceWith('foo', 'key')
  })

  it('abandons open operations only once', () => {
    tracker.start('foo', undefined)

    terminatePage()
    terminatePage()

    expect(abandonOperationSpy).toHaveBeenCalledTimes(1)
  })

  it('does not abandon operations that already ended', () => {
    tracker.start('foo', 'key')
    tracker.end('foo', 'key')

    terminatePage()

    expect(abandonOperationSpy).not.toHaveBeenCalled()
  })

  it('abandons each start of the same operation separately', () => {
    tracker.start('foo', 'key')
    tracker.start('foo', 'key')
    tracker.start('foo', 'key')
    tracker.end('foo', 'key')

    terminatePage()

    expect(abandonOperationSpy.calls.allArgs()).toEqual([
      ['foo', 'key'],
      ['foo', 'key'],
    ])
  })

  it('matches ends on both the name and the operation key', () => {
    tracker.start('foo', 'a')
    tracker.start('foo', undefined)
    tracker.start('a:b', undefined)
    tracker.start('a', 'b')
    tracker.end('foo', undefined)
    tracker.end('a', 'b')

    terminatePage()

    expect(abandonOperationSpy.calls.allArgs()).toEqual([
      ['foo', 'a'],
      ['a:b', undefined],
    ])
  })

  it('ignores an end without a tracked start', () => {
    tracker.end('foo', 'key')

    terminatePage()

    expect(abandonOperationSpy).not.toHaveBeenCalled()
  })
  ;[PageExitReason.HIDDEN, PageExitReason.FROZEN, PageExitReason.UNLOADING].forEach((reason) => {
    it(`does not abandon open operations on "${reason}"`, () => {
      tracker.start('foo', undefined)

      lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, reason)
      expect(abandonOperationSpy).not.toHaveBeenCalled()

      terminatePage()
      expect(abandonOperationSpy).toHaveBeenCalledOnceWith('foo', undefined)
    })
  })

  it('forgets open operations when the session expires', () => {
    tracker.start('foo', undefined)

    lifeCycle.notify(LifeCycleEventType.SESSION_EXPIRED, { endClocks: clocksNow() })
    terminatePage()

    expect(abandonOperationSpy).not.toHaveBeenCalled()
  })

  it('forgets open operations when the session is renewed', () => {
    tracker.start('foo', undefined)

    lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)
    terminatePage()

    expect(abandonOperationSpy).not.toHaveBeenCalled()
  })

  it('tracks operations started after the session is renewed', () => {
    lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)
    tracker.start('foo', undefined)

    terminatePage()

    expect(abandonOperationSpy).toHaveBeenCalledOnceWith('foo', undefined)
  })

  it('drops the oldest open operations beyond the limit', () => {
    for (let i = 0; i <= MAX_TRACKED_OPEN_OPERATIONS; i++) {
      tracker.start(`operation-${i}`, undefined)
    }

    terminatePage()

    const abandonedNames = abandonOperationSpy.calls.allArgs().map(([name]) => name)
    expect(abandonedNames.length).toBe(MAX_TRACKED_OPEN_OPERATIONS)
    expect(abandonedNames).not.toContain('operation-0')
    expect(abandonedNames).toContain(`operation-${MAX_TRACKED_OPEN_OPERATIONS}`)
  })

  it('reports reaching the limit once', async () => {
    const telemetry = startMockTelemetry()

    for (let i = 0; i < MAX_TRACKED_OPEN_OPERATIONS + 2; i++) {
      tracker.start(`operation-${i}`, undefined)
    }

    expect(await telemetry.getEvents()).toEqual([
      jasmine.objectContaining({
        type: 'log',
        status: 'debug',
        message: 'Open operations limit reached',
        limit: MAX_TRACKED_OPEN_OPERATIONS,
      }),
    ])
  })

  it('does not abandon anything once stopped', () => {
    tracker.start('foo', undefined)

    tracker.stop()
    terminatePage()

    expect(abandonOperationSpy).not.toHaveBeenCalled()
  })
})

describe('trackOpenOperations sessionStorage record', () => {
  let lifeCycle: LifeCycle
  let abandonOperationSpy: jasmine.Spy

  beforeEach(() => {
    clearStoredOperations()
    registerCleanupTask(clearStoredOperations)
    lifeCycle = new LifeCycle()
    abandonOperationSpy = jasmine.createSpy('abandonOperation')
  })

  function startTracker() {
    const tracker = trackOpenOperations(lifeCycle, abandonOperationSpy)
    registerCleanupTask(tracker.stop)
    return tracker
  }

  it('stores an open operation and removes it when it ends', () => {
    const tracker = startTracker()

    tracker.start('foo', 'key')
    expect(getStoredOperations()).toEqual([jasmine.objectContaining({ name: 'foo', operationKey: 'key' })])

    tracker.end('foo', 'key')
    expect(getStoredOperations()).toEqual([])
  })

  it('abandons the operations left by another page, with the time that page was last seen', () => {
    const previousPage = startTracker()
    previousPage.start('foo', 'key')
    window.dispatchEvent(createNewEvent('pagehide', { persisted: true }))
    const lastSeen = getStoredOperations()[0].lastSeen
    previousPage.stop()

    startTracker()

    expect(abandonOperationSpy).toHaveBeenCalledOnceWith('foo', 'key', {
      abandon_cause: 'page_left',
      left_at: lastSeen,
    })
    expect(getStoredOperations()).toEqual([])
  })

  it('does not abandon on the next page the operations already abandoned on page termination', () => {
    const previousPage = startTracker()
    previousPage.start('foo', undefined)
    lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.PAGE_TERMINATED)
    previousPage.stop()
    abandonOperationSpy.calls.reset()

    startTracker()

    expect(abandonOperationSpy).not.toHaveBeenCalled()
  })

  it('drops the operations left longer ago than the session expiration delay', () => {
    const leftAt = Date.now() - SESSION_EXPIRATION_DELAY - 1000
    window.sessionStorage.setItem(
      OPEN_OPERATIONS_STORAGE_KEY,
      JSON.stringify([{ pageId: 'other', name: 'foo', startTime: leftAt, lastSeen: leftAt }])
    )

    startTracker()

    expect(abandonOperationSpy).not.toHaveBeenCalled()
    expect(getStoredOperations()).toEqual([])
  })

  it('forgets its operations when restored from the back/forward cache after another page abandoned them', () => {
    const tracker = startTracker()
    tracker.start('foo', undefined)
    clearStoredOperations()

    window.dispatchEvent(createNewEvent('pageshow', { persisted: true }))
    lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.PAGE_TERMINATED)

    expect(abandonOperationSpy).not.toHaveBeenCalled()
  })

  it('keeps tracking operations when sessionStorage is unavailable', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('blocked')
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked')
    const tracker = startTracker()

    tracker.start('foo', undefined)
    lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.PAGE_TERMINATED)

    expect(abandonOperationSpy).toHaveBeenCalledOnceWith('foo', undefined)
  })
})

interface StoredOperationForTest {
  name: string
  operationKey?: string
  lastSeen?: number
}

describe('trackOpenOperations operations left by another page, with a user context', () => {
  let lifeCycle: LifeCycle
  let abandonOperationSpy: jasmine.Spy

  beforeEach(() => {
    clearStoredOperations()
    registerCleanupTask(clearStoredOperations)
    lifeCycle = new LifeCycle()
    abandonOperationSpy = jasmine.createSpy('abandonOperation')
    window.sessionStorage.setItem(
      OPEN_OPERATIONS_STORAGE_KEY,
      JSON.stringify([{ pageId: 'other', name: 'foo', startTime: Date.now(), lastSeen: Date.now() }])
    )
  })

  function startTracker(userContext: ReturnType<typeof createContextManager>) {
    const tracker = trackOpenOperations(lifeCycle, abandonOperationSpy, userContext)
    registerCleanupTask(tracker.stop)
    return tracker
  }

  it('reports them at once when the user is already set', () => {
    const userContext = createContextManager('user')
    userContext.setContextProperty('id', 'user-1')

    startTracker(userContext)

    expect(abandonOperationSpy).toHaveBeenCalledTimes(1)
  })

  it('waits for the user to be set', () => {
    const userContext = createContextManager('user')
    startTracker(userContext)
    expect(abandonOperationSpy).not.toHaveBeenCalled()
    expect(getStoredOperations()).toEqual([])

    userContext.setContextProperty('id', 'user-1')

    expect(abandonOperationSpy).toHaveBeenCalledTimes(1)
  })

  it('reports them after the maximum delay when no user is set', () => {
    const clock = mockClock()
    startTracker(createContextManager('user'))

    clock.tick(LEFT_OPERATIONS_MAX_DELAY - 1)
    expect(abandonOperationSpy).not.toHaveBeenCalled()
    clock.tick(1)

    expect(abandonOperationSpy).toHaveBeenCalledTimes(1)
  })

  it('reports them at the next page exit when no user is set yet', () => {
    startTracker(createContextManager('user'))

    lifeCycle.notify(LifeCycleEventType.PREPARE_URGENT_FLUSH, PageExitReason.HIDDEN)

    expect(abandonOperationSpy).toHaveBeenCalledTimes(1)
  })
})

function getStoredOperations(): StoredOperationForTest[] {
  return JSON.parse(window.sessionStorage.getItem(OPEN_OPERATIONS_STORAGE_KEY) || '[]') as StoredOperationForTest[]
}

function clearStoredOperations() {
  window.sessionStorage.removeItem(OPEN_OPERATIONS_STORAGE_KEY)
}
