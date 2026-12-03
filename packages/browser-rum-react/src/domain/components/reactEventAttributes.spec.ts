import type { Duration, RelativeTime } from '@datadog/js-core/time'
import { relativeNow } from '@datadog/js-core/time'
import { globalObject } from '@datadog/js-core/util'
import type { RumViewEventDomainContext } from '@datadog/browser-rum-core'
import type { Clock } from '@datadog/browser-core/test'
import { createNewEvent, mockClock, registerCleanupTask } from '@datadog/browser-core/test'
import { getReactEventAttributes } from './reactEventAttributes'
import { startRenderTracking, stopRenderTracking } from './renderTracking'

// What the build plugins' `$dd_rc.s` does.
const StampedComponent = Object.defineProperty(() => null, '$dd', { value: { id: 'stamped1', f: 0 } })
const INP_TARGET = { react: { c: ['sortbt01'], h: 'BUTTON' } }

type GlobalWithRuntime = typeof globalObject & { $dd_rc?: unknown }

// A DevTools runtime whose commits mount one stamped component.
function startFakeRenderTracking() {
  let onCommit: ((root: unknown, rendererId: number) => void) | undefined
  ;(globalObject as GlobalWithRuntime).$dd_rc = {
    v: 4,
    devtools: {
      renderers: [{ id: 1, version: '19.1.0' }],
      onCommit: (listener: typeof onCommit) => (onCommit = listener),
    },
  }
  startRenderTracking(100)
  registerCleanupTask(() => {
    stopRenderTracking()
    delete (globalObject as GlobalWithRuntime).$dd_rc
  })
  return () => {
    const component = { tag: 0, type: StampedComponent, flags: 1, child: null, sibling: null, alternate: null }
    onCommit!({ current: { tag: 3, type: null, flags: 0, child: component, sibling: null, alternate: null } }, 1)
  }
}

function dispatch(type: string, properties: Record<string, unknown> = {}) {
  const timeStamp = relativeNow()
  window.dispatchEvent(createNewEvent(type, { timeStamp, ...properties }))
  return timeStamp
}

function getInp(inp?: { startTime: RelativeTime; duration: number }, viewEnd = relativeNow()) {
  const domainContext: RumViewEventDomainContext = {
    location: { pathname: '/feed' } as Location,
    targetDescriptions: { inp: INP_TARGET },
    ...(inp && { interactionToNextPaint: { startTime: inp.startTime, duration: inp.duration as Duration } }),
  }
  return getReactEventAttributes('view', domainContext, 0 as RelativeTime, viewEnd, undefined)?.inp
}

describe('view INP commits', () => {
  let clock: Clock
  let commit: () => void

  beforeEach(() => {
    clock = mockClock()
    commit = startFakeRenderTracking()
  })

  it('lists the commits of the INP interaction, whichever of its events the INP entry measures', () => {
    const pointerDown = dispatch('pointerdown')
    clock.tick(80)
    const pointerUp = dispatch('pointerup')
    const click = dispatch('click')
    commit()
    clock.tick(500)
    dispatch('pointerdown')
    dispatch('click')
    commit()

    for (const startTime of [pointerDown, pointerUp, click]) {
      expect(getInp({ startTime, duration: 200 })).toEqual({ ...INP_TARGET.react, k: [1] })
    }
  })

  it("matches a keystroke's keyup to its own keydown", () => {
    dispatch('keydown', { code: 'KeyA' })
    dispatch('input')
    commit()
    clock.tick(30)
    dispatch('keydown', { code: 'KeyB' })
    dispatch('input')
    commit()
    clock.tick(30)
    const keyUpA = dispatch('keyup', { code: 'KeyA' })

    expect(getInp({ startTime: keyUpA, duration: 48 })?.k).toEqual([1])
  })

  it('keeps later commits of the interaction only until its next paint', () => {
    const click = dispatch('click')
    commit()
    clock.tick(20)
    commit()
    clock.tick(100)
    commit()

    expect(getInp({ startTime: click, duration: 48 })?.k).toEqual([1, 2])
  })

  it("includes the commits of a navigation's click, which belong to the next view", () => {
    const click = dispatch('click')
    const viewEnd = relativeNow()
    clock.tick(5)
    commit()

    expect(getInp({ startTime: click, duration: 48 }, viewEnd)?.k).toEqual([1])
  })

  it('sends no commits when the INP interaction caused none', () => {
    dispatch('click')
    commit()
    clock.tick(500)
    const keyDown = dispatch('keydown', { code: 'KeyA' })

    expect(getInp({ startTime: keyDown, duration: 48 })).toEqual({ ...INP_TARGET.react, k: [] })
  })

  it('sends only the target without an INP entry', () => {
    dispatch('click')
    commit()

    expect(getInp()).toEqual(INP_TARGET.react)
  })
})

describe('view INP commits, render tracking off', () => {
  it('sends only the target', () => {
    mockClock()
    const click = dispatch('click')

    expect(getInp({ startTime: click, duration: 48 })).toEqual(INP_TARGET.react)
  })
})

describe('view commit interactions and mounted components', () => {
  let clock: Clock
  let commit: () => void

  beforeEach(() => {
    clock = mockClock()
    commit = startFakeRenderTracking()
  })

  function getView(isViewActive: boolean) {
    const domainContext = { location: { pathname: '/feed' } as Location } as RumViewEventDomainContext
    return getReactEventAttributes(
      'view',
      domainContext,
      0 as RelativeTime,
      relativeNow(),
      undefined,
      '/feed',
      isViewActive
    )
  }

  it('groups the commits of each interaction', () => {
    dispatch('pointerdown')
    dispatch('click')
    commit()
    commit()
    clock.tick(2000)

    expect(getView(true)?.ix).toEqual([{ e: 'click', k: [1, 2], n: 2 }])
  })

  it("sends the components mounted during the view on the view's final update only", () => {
    commit()
    commit()

    expect(getView(true)?.seen).toBeUndefined()
    expect(getView(false)?.seen).toEqual({ stamped1: 2 })
  })
})
