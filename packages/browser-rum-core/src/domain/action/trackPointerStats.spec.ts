import { createNewEvent, registerCleanupTask } from '@datadog/browser-core/test'
import type { MouseEventOnElement } from './listenActionEvents'
import { POINTER_MOVE_SAMPLE_THRESHOLD, trackPointerStats } from './trackPointerStats'

describe('trackPointerStats', () => {
  let pointerStats: ReturnType<typeof trackPointerStats>
  let target: HTMLButtonElement

  beforeEach(() => {
    target = document.createElement('button')
    document.body.appendChild(target)
    pointerStats = trackPointerStats()
    registerCleanupTask(() => {
      pointerStats.stop()
      target.remove()
    })
  })

  function dispatchPointerMove(properties: {
    timeStamp: number
    clientX: number
    clientY: number
    [key: string]: unknown
  }) {
    document.body.dispatchEvent(
      createNewEvent('pointermove', {
        pointerType: 'mouse',
        isPrimary: true,
        ...properties,
      })
    )
  }

  function takeSnapshot(properties: { [key: string]: unknown } = {}) {
    const pointerDownEvent = createNewEvent('pointerdown', {
      target,
      pointerType: 'mouse',
      isPrimary: true,
      timeStamp: 1000,
      clientX: 10,
      clientY: 20,
      ...properties,
    }) as MouseEventOnElement
    return pointerStats.takeSnapshot(pointerDownEvent)
  }

  it('reports no moves when the pointer did not move', () => {
    expect(takeSnapshot()).toEqual({
      pointer_type: 'mouse',
      move_sample_count: 0,
    })
  })

  it('samples moves with a leading-edge throttle', () => {
    dispatchPointerMove({ timeStamp: 100, clientX: 0, clientY: 0 })
    dispatchPointerMove({ timeStamp: 110, clientX: 3, clientY: 4 })
    dispatchPointerMove({ timeStamp: 100 + POINTER_MOVE_SAMPLE_THRESHOLD, clientX: 6, clientY: 8 })

    const snapshot = takeSnapshot({ timeStamp: 400 })!

    expect(snapshot.move_sample_count).toBe(2)
    expect(snapshot.time_since_last_move_ms).toBe(400 - 100 - POINTER_MOVE_SAMPLE_THRESHOLD)
  })

  it('starts a new interval after each snapshot, but keeps the last move time', () => {
    dispatchPointerMove({ timeStamp: 100, clientX: 0, clientY: 0 })
    dispatchPointerMove({ timeStamp: 200, clientX: 0, clientY: 10 })
    takeSnapshot({ timeStamp: 300 })

    const snapshot = takeSnapshot({ timeStamp: 500 })!

    expect(snapshot.move_sample_count).toBe(0)
    expect(snapshot.time_since_last_move_ms).toBe(300)
    expect(snapshot.coalesced_max_count).toBeUndefined()
  })

  it('reports the largest coalesced events batch of the interval, clamped to 2', () => {
    dispatchPointerMove({ timeStamp: 100, clientX: 0, clientY: 0, getCoalescedEvents: () => [{}] })
    expect(takeSnapshot()!.coalesced_max_count).toBe(1)

    dispatchPointerMove({ timeStamp: 200, clientX: 0, clientY: 0, getCoalescedEvents: () => [{}, {}, {}] })
    dispatchPointerMove({ timeStamp: 300, clientX: 1, clientY: 0, getCoalescedEvents: () => [{}] })
    expect(takeSnapshot()!.coalesced_max_count).toBe(2)
    expect(takeSnapshot()!.coalesced_max_count).toBeUndefined()
  })

  it('only reads the coalesced events of sampled moves', () => {
    const getCoalescedEvents = jasmine.createSpy().and.returnValue([{}])
    dispatchPointerMove({ timeStamp: 100, clientX: 0, clientY: 0, getCoalescedEvents })
    dispatchPointerMove({ timeStamp: 110, clientX: 1, clientY: 0, getCoalescedEvents })

    expect(getCoalescedEvents).toHaveBeenCalledTimes(1)
  })

  it('reports the distance between the last pointer position and the pointerdown', () => {
    dispatchPointerMove({ timeStamp: 100, clientX: 13, clientY: 24 })
    takeSnapshot({ clientX: 10, clientY: 20 })

    expect(takeSnapshot({ clientX: 13 + 30, clientY: 24 + 40 })!.down_jump_px).toBe(50)
  })

  it('does not report a pointerdown jump before any move', () => {
    expect(takeSnapshot()!.down_jump_px).toBeUndefined()
  })

  it('ignores non-mouse and non-primary moves', () => {
    dispatchPointerMove({ timeStamp: 100, clientX: 0, clientY: 0, pointerType: 'touch' })
    dispatchPointerMove({ timeStamp: 200, clientX: 0, clientY: 0, isPrimary: false })

    expect(takeSnapshot()!.move_sample_count).toBe(0)
  })

  it('stops counting moves when stopped', () => {
    pointerStats.stop()
    dispatchPointerMove({ timeStamp: 100, clientX: 0, clientY: 0 })

    expect(takeSnapshot()).toEqual({ pointer_type: 'mouse', move_sample_count: 0 })
  })

  it('returns undefined for non-mouse pointerdowns', () => {
    expect(takeSnapshot({ pointerType: 'touch' })).toBeUndefined()
    expect(takeSnapshot({ pointerType: 'pen' })).toBeUndefined()
    expect(takeSnapshot({ pointerType: '' })).toBeUndefined()
  })

  it('does not reset accumulated mouse move samples on a non-mouse pointerdown', () => {
    dispatchPointerMove({ timeStamp: 100, clientX: 0, clientY: 0, getCoalescedEvents: () => [{}, {}] })
    dispatchPointerMove({
      timeStamp: 100 + POINTER_MOVE_SAMPLE_THRESHOLD,
      clientX: 3,
      clientY: 4,
      getCoalescedEvents: () => [{}],
    })

    expect(takeSnapshot({ pointerType: 'touch', timeStamp: 200 })).toBeUndefined()

    const snapshot = takeSnapshot({ pointerType: 'mouse', timeStamp: 300, clientX: 3, clientY: 4 })!
    expect(snapshot.move_sample_count).toBe(2)
    expect(snapshot.coalesced_max_count).toBe(2)
    expect(snapshot.time_since_last_move_ms).toBe(300 - 100 - POINTER_MOVE_SAMPLE_THRESHOLD)
    expect(snapshot.down_jump_px).toBe(0)
  })
})
