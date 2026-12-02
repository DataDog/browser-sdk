import type { RelativeTime } from '@datadog/js-core/time'
import { createNewEvent, registerCleanupTask } from '@datadog/browser-core/test'
import { getCommitTrigger, startTriggerTracking, stopTriggerTracking } from './renderTriggers'

function dispatch(type: string, timeStamp: number, properties: Record<string, unknown> = {}) {
  window.dispatchEvent(createNewEvent(type, { timeStamp, ...properties }))
}

describe('getCommitTrigger', () => {
  beforeEach(() => {
    startTriggerTracking()
    registerCleanupTask(stopTriggerTracking)
  })

  it('records the time stamps of every event of a click, including the ones after the commit', () => {
    dispatch('pointerdown', 10)
    const record = getCommitTrigger(0 as RelativeTime)
    dispatch('mousedown', 10)
    dispatch('pointerup', 90)
    dispatch('mouseup', 90)
    dispatch('click', 91)

    expect(record?.trigger).toEqual({ e: 'pointerdown', q: 'exact' })
    expect(record?.interactionTimeStamps).toEqual([10, 10, 90, 90, 91])
    expect(getCommitTrigger(0 as RelativeTime)?.trigger.e).toBe('click')
  })

  it('starts a new interaction on each pointerdown', () => {
    dispatch('pointerdown', 10)
    dispatch('click', 20)
    const first = getCommitTrigger(0 as RelativeTime)
    dispatch('pointerdown', 30)
    dispatch('click', 40)

    expect(first?.interactionTimeStamps).toEqual([10, 20])
    expect(getCommitTrigger(0 as RelativeTime)?.interactionTimeStamps).toEqual([30, 40])
  })

  it("adds a keyup to its keydown's interaction, after another key went down", () => {
    dispatch('keydown', 10, { code: 'KeyA' })
    dispatch('input', 10)
    const first = getCommitTrigger(0 as RelativeTime)
    dispatch('keydown', 30, { code: 'KeyB' })
    dispatch('input', 30)
    const second = getCommitTrigger(0 as RelativeTime)
    dispatch('keyup', 40, { code: 'KeyA' })
    dispatch('keyup', 50, { code: 'KeyB' })

    expect(first?.interactionTimeStamps).toEqual([10, 10, 40])
    expect(second?.interactionTimeStamps).toEqual([30, 30, 50])
  })

  it('never makes a keyup the trigger', () => {
    dispatch('keydown', 10, { code: 'KeyA' })
    dispatch('keyup', 20, { code: 'KeyA' })

    expect(getCommitTrigger(0 as RelativeTime)?.trigger.e).toBe('keydown')
  })
})
