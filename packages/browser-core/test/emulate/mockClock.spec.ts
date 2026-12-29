import { describe, expect, it, vi } from 'vitest'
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

  it('lets timers read the time they were due at when it is reached over several ticks', () => {
    const clock = mockClock()
    const start = performance.now()
    let elapsedInTimer: number | undefined
    setTimeout(() => {
      elapsedInTimer = performance.now() - start
    }, 1)

    clock.tick(0.75)
    clock.tick(1.25)

    expect(elapsedInTimer).toBe(1)
    expect(performance.now() - start).toBe(2)
  })

  it('keeps the time monotonic for timers due before the clock moves', () => {
    const clock = mockClock()
    const start = performance.now()
    clock.tick(0.9)
    let elapsedInTimer: number | undefined
    setTimeout(() => {
      elapsedInTimer = performance.now() - start
    })

    clock.tick(0.2)

    expect(elapsedInTimer).toBeCloseTo(0.9)
    expect(performance.now() - start).toBeCloseTo(1.1)
  })

  it('runs timers once decimal ticks add up to their delay', () => {
    const clock = mockClock()
    const callback = vi.fn()
    setTimeout(callback, 2)

    clock.tick(1)
    clock.tick(0.3)
    clock.tick(0.6)
    clock.tick(0.1)

    expect(callback).toHaveBeenCalledTimes(1)
  })
})
