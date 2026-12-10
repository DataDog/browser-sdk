import { describe, expect, it } from 'vitest'
import { mockClock } from './mockClock'

describe('mockClock', () => {
  it('keeps the sub-millisecond part of the ticked duration', () => {
    const clock = mockClock()
    const start = performance.now()

    clock.tick(1.5)

    expect(performance.now() - start).toBe(1.5)
  })

  it('lets timers read the time they were due at during a tick', () => {
    const clock = mockClock()
    const start = performance.now()
    let elapsedInTimer: number | undefined
    setTimeout(() => {
      elapsedInTimer = performance.now() - start
    }, 1)

    clock.tick(1.5)

    expect(elapsedInTimer).toBe(1)
    expect(performance.now() - start).toBe(1.5)
  })
})
