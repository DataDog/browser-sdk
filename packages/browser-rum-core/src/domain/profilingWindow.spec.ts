import { acquireProfileWindowId, releaseProfileWindowId, resetProfileWindowId } from './profilingWindow'

describe('profilingWindow', () => {
  afterEach(() => {
    resetProfileWindowId()
  })

  it('shares the same window id across two profilers starting on the same window', () => {
    const firstId = acquireProfileWindowId()
    const secondId = acquireProfileWindowId()

    expect(firstId).toEqual(jasmine.any(String))
    expect(secondId).toBe(firstId)
  })

  it('rotates once and lets the sibling profiler adopt the rotated window id', () => {
    const window1 = acquireProfileWindowId()
    expect(acquireProfileWindowId()).toBe(window1)

    const window2FromFirst = acquireProfileWindowId(window1)
    expect(window2FromFirst).not.toBe(window1)

    const window2FromSecond = acquireProfileWindowId(window1)
    expect(window2FromSecond).toBe(window2FromFirst)
  })

  it('starts a fresh window after releasing the current window on pause or stop', () => {
    const window1 = acquireProfileWindowId()
    releaseProfileWindowId(window1)

    const window2 = acquireProfileWindowId()
    expect(window2).not.toBe(window1)
  })

  it('does not clear a newer window id when releasing a stale window id', () => {
    const window1 = acquireProfileWindowId()
    const window2 = acquireProfileWindowId(window1)

    releaseProfileWindowId(window1)

    expect(acquireProfileWindowId()).toBe(window2)
  })
})
