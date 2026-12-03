import type { RelativeTime } from '@datadog/js-core/time'
import { relativeNow } from '@datadog/js-core/time'
import { globalObject } from '@datadog/js-core/util'
import type { Clock } from '@datadog/browser-core/test'
import { createNewEvent, mockClock, registerCleanupTask } from '@datadog/browser-core/test'
import type { PrologueSignals } from './prologueSignals'
import { enablePrologueSignals } from './prologueSignals'
import { startCommitSignals } from './commitSignals'
import {
  getCommitInteractions,
  getCommitTimeline,
  getMountedComponents,
  getRenderSummary,
  startRenderTracking,
  stopRenderTracking,
} from './renderTracking'

type GlobalWithRuntime = typeof globalObject & { $dd_rc?: unknown }

const FUNCTION_COMPONENT = 0
const HOST_ROOT = 3
const HOST_COMPONENT = 5
const PERFORMED_WORK = 1
const CHILD_DELETION = 16
const LIBRARY_FLAG = 2

interface TestFiber {
  tag: number
  type: unknown
  flags: number
  child: TestFiber | null
  sibling: TestFiber | null
  return: TestFiber | null
  alternate: TestFiber | null
  deletions: TestFiber[] | null
  memoizedProps: unknown
  memoizedState: unknown
}

// What the build plugins' `$dd_rc.s` does.
function component(id: string, { library = false } = {}) {
  return Object.defineProperty(() => null, '$dd', { value: { id, f: library ? LIBRARY_FLAG : 0 } })
}

const Page = component('page0001')
const Item = component('item0001')
const Label = component('label001')
const Other = component('other001')
const Card = component('card0001', { library: true })

function fiber(type: unknown, children: TestFiber[] = [], options: Partial<TestFiber> = {}): TestFiber {
  const node: TestFiber = {
    tag: typeof type === 'string' ? HOST_COMPONENT : FUNCTION_COMPONENT,
    type,
    flags: typeof type === 'string' ? 0 : PERFORMED_WORK,
    child: null,
    sibling: null,
    return: null,
    alternate: null,
    deletions: null,
    memoizedProps: {},
    memoizedState: null,
    ...options,
  }
  children.forEach((child, index) => {
    child.return = node
    if (index === 0) {
      node.child = child
    } else {
      children[index - 1].sibling = child
    }
  })
  return node
}

// The next version of a fiber: rendered again with `children`, or bailed out with its old ones.
function update(previous: TestFiber, children?: TestFiber[], options: Partial<TestFiber> = {}): TestFiber {
  const next = fiber(previous.type, children, {
    tag: previous.tag,
    alternate: previous,
    flags: children && typeof previous.type !== 'string' ? PERFORMED_WORK : 0,
    ...options,
  })
  if (!children) {
    next.child = previous.child
  }
  return next
}

function deleting(deletions: TestFiber[]): Partial<TestFiber> {
  // eslint-disable-next-line no-bitwise -- fiber flags are a bit field
  return { flags: PERFORMED_WORK | CHILD_DELETION, deletions }
}

interface FakeRuntime {
  commit: (child: TestFiber, options?: { updaters?: TestFiber[]; deletions?: TestFiber[] }) => void
  // What the render prologues record until the next take.
  record: (signals: Partial<PrologueSignals>) => void
}

// The build plugins' runtime: the DevTools hook's commits and the prologue signals (v5).
function startFakeRenderTracking({ signals = true }: { signals?: boolean } = {}): FakeRuntime {
  let onCommit: ((root: unknown, rendererId: number) => void) | undefined
  let recorded: PrologueSignals = { bodies: {}, effects: {} }
  let previousRoot: TestFiber | null = null
  ;(globalObject as GlobalWithRuntime).$dd_rc = {
    v: 5,
    devtools: {
      renderers: [{ id: 1, version: '19.1.0' }],
      onCommit: (listener: typeof onCommit) => (onCommit = listener),
    },
    signals: {
      enable: () => signals,
      take: () => {
        const taken = recorded
        recorded = { bodies: {}, effects: {} }
        return taken
      },
    },
  }
  startRenderTracking(100)
  startCommitSignals(enablePrologueSignals())
  registerCleanupTask(() => {
    stopRenderTracking()
    delete (globalObject as GlobalWithRuntime).$dd_rc
  })
  return {
    commit: (child, { updaters, deletions } = {}) => {
      const hostRoot = fiber(null, [child], {
        tag: HOST_ROOT,
        alternate: previousRoot,
        ...(deletions && deleting(deletions)),
      })
      previousRoot = hostRoot
      onCommit!({ current: hostRoot, ...(updaters && { memoizedUpdaters: new Set(updaters) }) }, 1)
    },
    record: (signals) => {
      recorded = {
        bodies: { ...recorded.bodies, ...signals.bodies },
        effects: { ...recorded.effects, ...signals.effects },
      }
      if (signals.window) {
        recorded.window = signals.window
      }
    },
  }
}

const ALL_TIME = [0 as RelativeTime, Infinity as RelativeTime] as const

function getSummary() {
  return getRenderSummary(...ALL_TIME)
}

function getCommits() {
  return getCommitTimeline(...ALL_TIME)?.commits
}

describe('unmounts and remounts', () => {
  let runtime: FakeRuntime

  beforeEach(() => {
    mockClock()
    runtime = startFakeRenderTracking({ signals: false })
  })

  it('counts the stamped components of deleted subtrees, nested ones included', () => {
    const first = fiber(Page, [
      fiber('div', [fiber(Item, [fiber(Label)]), fiber(Item, [fiber('span', [fiber(Label)])])]),
    ])
    runtime.commit(first)
    const div = first.child!
    const [kept, removed] = [div.child!, div.child!.sibling!]
    runtime.commit(update(first, [update(div, [update(kept)], deleting([removed]))]))

    const summary = getSummary()!
    expect(summary.c.item0001).toEqual([2, 2, 0, [2, 0, 0, 0, 0, 0], 0, 0, null, null, { u: 1 }])
    expect(summary.c.label001[8]).toEqual({ u: 1 })
    expect(summary.u).toBe(2)
    expect(getCommits()!.map((commit) => commit.u)).toEqual([undefined, 2])
  })

  it('counts an unmount and a mount of a component under the same parent component as a remount', () => {
    const first = fiber(Page, [fiber('ul', [fiber(Item, [fiber(Label), fiber(Card)])])])
    runtime.commit(first)
    const list = first.child!
    // The item's key changed: its old fiber is deleted and a new one mounted.
    runtime.commit(update(first, [update(list, [fiber(Item, [fiber(Label), fiber(Card)])], deleting([list.child!]))]))

    const summary = getSummary()!
    expect(summary.c.item0001.slice(0, 3)).toEqual([2, 2, 1])
    expect(summary.c.label001.slice(0, 3)).toEqual([2, 2, 1])
    expect(summary.l?.card0001).toEqual([2, [2, 0, 0, 0, 0, 0], { u: 1, rm: 1 }])
    expect(summary.rm).toBe(3)
    expect(getCommits()![1].rm).toEqual({ item0001: 1, label001: 1, card0001: 1 })
  })

  it("doesn't count a remount when the new instance is under another parent component", () => {
    const first = fiber(Page, [fiber(Item), fiber(Other)])
    runtime.commit(first)
    const other = first.child!.sibling!
    runtime.commit(update(first, [update(other, [fiber(Item)])], deleting([first.child!])))

    expect(getSummary()!.c.item0001.slice(0, 3)).toEqual([2, 2, 0])
    expect(getCommits()![1].rm).toBeUndefined()
  })

  it("doesn't count an unmount and a mount in different commits as a remount", () => {
    const first = fiber(Page, [fiber(Item)])
    runtime.commit(first)
    const second = update(first, [], deleting([first.child!]))
    runtime.commit(second)
    runtime.commit(update(second, [fiber(Item)]))

    expect(getSummary()!.c.item0001).toEqual([2, 2, 0, [2, 0, 0, 0, 0, 0], 0, 0, null, null, { u: 1 }])
  })

  it('counts the deletions of the host root', () => {
    const first = fiber(Page, [fiber(Item)])
    runtime.commit(first)
    runtime.commit(fiber(Other), { deletions: [first] })

    expect(getSummary()!.u).toBe(2)
  })

  it('ignores the deletions a bailed-out fiber kept from the commit that last rendered it', () => {
    const first = fiber(Page, [fiber('div', [fiber(Item)])])
    runtime.commit(first)
    const div = first.child!
    const second = update(first, [update(div, [], deleting([div.child!]))])
    runtime.commit(second)
    // The div bails out: same child pointer as its alternate, stale deletions.
    const staleDiv = update(second.child!, undefined, deleting(second.child!.deletions!))
    runtime.commit(update(second, [staleDiv]))

    expect(getSummary()!.u).toBe(1)
  })

  it('marks the commit truncated past the deleted fiber cap', () => {
    let deep = fiber(Item)
    for (let index = 0; index < 5000; index += 1) {
      deep = fiber('div', [deep])
    }
    const first = fiber(Page, [deep])
    runtime.commit(first)
    runtime.commit(update(first, [], deleting([deep])))

    expect(getCommits()![1].x).toBe(1)
    expect(getSummary()!.u).toBeUndefined()
  })
})

describe('mounted components', () => {
  let clock: Clock
  let runtime: FakeRuntime

  beforeEach(() => {
    clock = mockClock()
    runtime = startFakeRenderTracking({ signals: false })
  })

  it('lists the components mounted in the range, with the most instances live at once', () => {
    const first = fiber(Page, [fiber(Item), fiber(Item), fiber(Item, [fiber(Card)])])
    runtime.commit(first)
    clock.tick(10)
    const viewStart = relativeNow()
    const second = update(
      first,
      [update(first.child!), update(first.child!.sibling!)],
      deleting([first.child!.sibling!.sibling!])
    )
    runtime.commit(second)
    clock.tick(10)
    runtime.commit(update(second, [update(second.child!), update(second.child!.sibling!), fiber(Item), fiber(Label)]))

    expect(getMountedComponents(...ALL_TIME)).toEqual({
      components: { item0001: 3, page0001: 1, label001: 1, card0001: 1 },
      dropped: 0,
    })
    // Three items were live when the view started; one was unmounted, then one mounted.
    expect(getMountedComponents(viewStart, relativeNow())).toEqual({
      components: { item0001: 3, label001: 1 },
      dropped: 0,
    })
  })

  it('keeps app components first past the cap', () => {
    const library = Array.from({ length: 210 }, (_, index) => fiber(component(`lib${index}`, { library: true })))
    runtime.commit(fiber(Page, library))

    const mounted = getMountedComponents(...ALL_TIME)!
    expect(Object.keys(mounted.components)[0]).toBe('page0001')
    expect(Object.keys(mounted.components).length).toBe(200)
    expect(mounted.dropped).toBe(11)
  })

  it('sends nothing when no component mounted in the range', () => {
    runtime.commit(fiber(Page))
    clock.tick(10)

    expect(getMountedComponents(relativeNow(), relativeNow())).toBeUndefined()
  })
})

describe('commit origin', () => {
  let runtime: FakeRuntime

  beforeEach(() => {
    mockClock()
    runtime = startFakeRenderTracking({ signals: false })
  })

  function renderWithStateChange() {
    const hook = { memoizedState: 1, queue: {}, next: null }
    const first = fiber(Page, [fiber(Item, [], { memoizedState: hook })])
    runtime.commit(first)
    const item = update(first.child!, [], { memoizedState: { ...hook, memoizedState: 2 } })
    return { first, item, next: update(first, [item]) }
  }

  it("is the components whose state changed, inferred, without React's updater tracking", () => {
    const { next } = renderWithStateChange()
    runtime.commit(next)

    expect(getCommits()![1]).toEqual(jasmine.objectContaining({ o: ['item0001'] }))
    expect(getCommits()![1].oq).toBeUndefined()
  })

  it('is the components that scheduled the update, exact, with updater tracking', () => {
    const { first, next } = renderWithStateChange()
    // An unstamped component inside the page scheduled it.
    const unstamped = fiber(function Unstamped() {
      return null
    })
    unstamped.return = first
    runtime.commit(next, { updaters: [unstamped] })

    expect(getCommits()![1]).toEqual(jasmine.objectContaining({ o: ['page0001'], oq: 'exact' }))
  })

  it('is exact and empty when only unstamped fibers scheduled the update', () => {
    const { next } = renderWithStateChange()
    runtime.commit(next, { updaters: [fiber(null, [], { tag: HOST_ROOT })] })

    expect(getCommits()![1].o).toBeUndefined()
    expect(getCommits()![1].oq).toBe('exact')
  })
})

describe('prologue signals', () => {
  let runtime: FakeRuntime

  beforeEach(() => {
    mockClock()
    runtime = startFakeRenderTracking()
  })

  it('assigns bodies and layout effects to the commit they precede, passive effects to the commit before', () => {
    runtime.record({
      bodies: { page0001: [1, 0.4], item0001: [2, 0.6] },
      effects: { item0001: [0, 0, 1, 30.25] },
      window: [100, 101.5],
    })
    const first = fiber(Page, [fiber(Item), fiber(Item)])
    runtime.commit(first)
    // The first commit's passive effects, then the second commit's render.
    runtime.record({ effects: { page0001: [2, 0.3, 0, 0] }, bodies: { page0001: [1, 0.2] }, window: [200, 200.3] })
    runtime.commit(update(first, [update(first.child!), update(first.child!.sibling!)]))

    const [firstCommit, secondCommit] = getCommits()!
    expect(firstCommit).toEqual(jasmine.objectContaining({ ad: 1.5, e: [2, 0.3, 1, 30.25] }))
    expect(secondCommit.ad).toBe(0.3)
    expect(secondCommit.e).toBeUndefined()

    const summary = getSummary()!
    expect(summary.c.page0001).toEqual([2, 1, 0, [1, 0, 0, 0, 1, 0], 2, 0.3, null, null, { b: [2, 0.6] }])
    expect(summary.c.item0001).toEqual([2, 2, 0, [2, 0, 0, 0, 0, 0], 0, 0, null, null, { le: [1, 30.25], b: [2, 0.6] }])
    expect(summary.e).toEqual([2, 0.3, 1, 30.25])
    expect(summary.b).toEqual([4, 1.2])
  })

  it('assigns the passive effects run since the latest commit when the event is assembled', () => {
    runtime.commit(fiber(Page))
    runtime.record({ effects: { page0001: [1, 2.5, 0, 0] } })

    expect(getSummary()!.c.page0001.slice(4, 6)).toEqual([1, 2.5])
  })

  it('keeps the bodies of a render in progress for its commit', () => {
    runtime.commit(fiber(Page))
    runtime.record({ bodies: { item0001: [1, 0.5] }, window: [300, 300.5] })
    getSummary()
    runtime.record({ bodies: { item0001: [1, 0.25] }, window: [310, 310.25] })
    runtime.commit(fiber(Item))

    expect(getCommits()![1].ad).toBe(10.25)
    expect(getSummary()!.c.item0001[8]).toEqual({ b: [2, 0.75] })
  })

  it('ranks the components with the most effect and body time after the most rendered ones', () => {
    const components = Array.from({ length: 32 }, (_, index) => fiber(component(`comp${index}`)))
    // The last two render once, the others twice, and one of the last two has a slow effect.
    runtime.commit(fiber(Page, components))
    runtime.record({ effects: { comp31: [0, 0, 1, 12] } })
    runtime.commit(
      fiber(
        Page,
        components.slice(0, 30).map((previous) => update(previous, []))
      )
    )

    const ids = Object.keys(getSummary()!.c)
    expect(ids.length).toBe(31)
    expect(ids).toContain('comp31')
    expect(ids).not.toContain('comp30')
  })

  it('sends no signal totals when the runtime does not record', () => {
    stopRenderTracking()
    runtime = startFakeRenderTracking({ signals: false })
    runtime.record({ bodies: { page0001: [1, 0.4] }, window: [100, 100.4] })
    runtime.commit(fiber(Page))

    expect(getSummary()!.b).toBeUndefined()
    expect(getSummary()!.e).toBeUndefined()
    expect(getCommits()![0].ad).toBeUndefined()
  })
})

describe('commit interactions', () => {
  let clock: Clock
  let runtime: FakeRuntime

  function dispatch(type: string, properties: Record<string, unknown> = {}) {
    window.dispatchEvent(createNewEvent(type, { timeStamp: relativeNow(), ...properties }))
  }

  beforeEach(() => {
    clock = mockClock()
    runtime = startFakeRenderTracking({ signals: false })
  })

  it('groups the commits with an exact trigger by interaction', () => {
    dispatch('pointerdown')
    dispatch('click')
    runtime.commit(fiber(Page, [fiber(Item)]))
    runtime.commit(fiber(Item))
    clock.tick(100)
    // A debounced commit, probable, isn't grouped.
    runtime.commit(fiber(Item))
    clock.tick(2000)
    dispatch('keydown', { code: 'KeyA' })
    dispatch('input')
    runtime.commit(fiber(Item))

    expect(getCommitInteractions(...ALL_TIME)).toEqual({
      interactions: [
        { e: 'click', k: [1, 2], n: 3 },
        { e: 'input', k: [4], n: 1 },
      ],
      dropped: 0,
    })
  })

  it("gives each interaction and commit its own copy of the trigger's target", () => {
    const button = document.createElement('button')
    ;(button as unknown as Record<string, unknown>).__reactFiber$test = fiber('button', [], { return: fiber(Item) })
    document.body.appendChild(button)
    registerCleanupTask(() => button.remove())
    button.dispatchEvent(createNewEvent('pointerdown', { bubbles: true }))
    button.dispatchEvent(createNewEvent('click', { bubbles: true }))
    runtime.commit(fiber(Item))
    runtime.commit(fiber(Item))

    const [first, second] = getCommits()!
    const [interaction] = getCommitInteractions(...ALL_TIME)!.interactions
    expect(first.g?.t).toEqual({ c: ['item0001'], h: 'BUTTON' })
    expect(interaction.t).toEqual(first.g?.t)
    expect(interaction.t).not.toBe(first.g?.t)
    expect(second.g?.t).not.toBe(first.g?.t)
    expect(second.g?.t?.c).not.toBe(first.g?.t?.c)
  })

  it('keeps the interactions with the most renders past the cap', () => {
    for (let index = 0; index < 21; index += 1) {
      dispatch('pointerdown')
      dispatch('click')
      runtime.commit(index === 0 ? fiber(Item) : fiber(Page, [fiber(Item)]))
      clock.tick(2000)
    }

    const groups = getCommitInteractions(...ALL_TIME)!
    expect(groups.interactions.length).toBe(20)
    expect(groups.interactions[0].k).toEqual([2])
    expect(groups.dropped).toBe(1)
  })
})
