import type { RenderReasonFiber } from './renderReasons'
import { analyzeRenderReason, MAX_RENDER_REASON_ITEMS, normalizeRenderReasonsLevel } from './renderReasons'

function makeHookList(nodes: Array<{ memoizedState: unknown; hasQueue: boolean }>) {
  let head: Record<string, unknown> | null = null
  for (let i = nodes.length - 1; i >= 0; i--) {
    head = {
      memoizedState: nodes[i].memoizedState,
      baseState: nodes[i].memoizedState,
      baseQueue: null,
      queue: nodes[i].hasQueue ? { pending: null } : null,
      next: head,
    }
  }
  return head
}

function makeDeps(entries: Array<{ context: unknown; value: unknown }>, react19 = false) {
  let head: Record<string, unknown> | null = null
  for (let i = entries.length - 1; i >= 0; i--) {
    head = {
      context: entries[i].context,
      memoizedValue: entries[i].value,
      next: head,
    }
  }
  return react19 ? { lanes: 0, firstContext: head, _debugThenableState: null } : { lanes: 0, firstContext: head }
}

describe('renderReasons', () => {
  describe('normalizeRenderReasonsLevel', () => {
    it('normalizes valid levels and defaults unknown values to off', () => {
      expect(normalizeRenderReasonsLevel(undefined)).toBe('off')
      expect(normalizeRenderReasonsLevel('off')).toBe('off')
      expect(normalizeRenderReasonsLevel('basic')).toBe('basic')
      expect(normalizeRenderReasonsLevel('props')).toBe('props')
      expect(normalizeRenderReasonsLevel('hooks')).toBe('hooks')
      expect(normalizeRenderReasonsLevel('full')).toBe('full')
      expect(normalizeRenderReasonsLevel('invalid')).toBe('off')
    })
  })

  describe('level isolation (lower levels never execute higher-level work)', () => {
    it('does not access fiber props, dependencies, or state when level is off', () => {
      const propsSpy = jasmine.createSpy('memoizedProps')
      const depsSpy = jasmine.createSpy('dependencies')
      const stateSpy = jasmine.createSpy('memoizedState')

      const fiber: RenderReasonFiber = {
        tag: 0,
        alternate: { tag: 0, alternate: null },
        get memoizedProps() {
          propsSpy()
          return {}
        },
        get dependencies() {
          depsSpy()
          return null
        },
        get memoizedState() {
          stateSpy()
          return null
        },
      }

      expect(analyzeRenderReason(fiber, 'update', true, 'off')).toBeUndefined()
      expect(propsSpy).not.toHaveBeenCalled()
      expect(depsSpy).not.toHaveBeenCalled()
      expect(stateSpy).not.toHaveBeenCalled()
    })

    it('does not enumerate prop keys or access memoizedState at basic level', () => {
      const propKeySpy = jasmine.createSpy('propKey')
      const stateSpy = jasmine.createSpy('memoizedState')
      const prevProps = {}
      const nextProps = {}
      Object.defineProperty(nextProps, 'secret', {
        enumerable: true,
        get() {
          propKeySpy()
          return 1
        },
      })

      const fiber: RenderReasonFiber = {
        tag: 0,
        alternate: { tag: 0, alternate: null, memoizedProps: prevProps, memoizedState: null, dependencies: null },
        memoizedProps: nextProps,
        dependencies: null,
        get memoizedState() {
          stateSpy()
          return null
        },
      }

      const reason = analyzeRenderReason(fiber, 'update', false, 'basic')
      expect(reason).toEqual({ parentRendered: false, propsSame: false })
      expect(propKeySpy).not.toHaveBeenCalled()
      expect(stateSpy).not.toHaveBeenCalled()
    })

    it('does not access memoizedState at props level, and does not enumerate prop keys when propsSame is true', () => {
      const stateSpy = jasmine.createSpy('memoizedState')
      const propKeySpy = jasmine.createSpy('propKey')
      const sharedProps = {}
      Object.defineProperty(sharedProps, 'x', {
        enumerable: true,
        get() {
          propKeySpy()
          return 1
        },
      })

      const fiber: RenderReasonFiber = {
        tag: 0,
        alternate: { tag: 0, alternate: null, memoizedProps: sharedProps, dependencies: null },
        memoizedProps: sharedProps,
        dependencies: null,
        get memoizedState() {
          stateSpy()
          return null
        },
      }

      const reason = analyzeRenderReason(fiber, 'update', true, 'props')
      expect(reason).toEqual({ parentRendered: true, propsSame: true })
      expect(propKeySpy).not.toHaveBeenCalled()
      expect(stateSpy).not.toHaveBeenCalled()
    })

    it('never reads properties inside context dependency values', () => {
      const Ctx = { _currentValue: null }
      const valueAccessSpy = jasmine.createSpy('contextValueProp')
      const ctxValue = new Proxy(
        { token: 'secret' },
        {
          get(target, prop) {
            valueAccessSpy(prop)
            return (target as Record<PropertyKey, unknown>)[prop]
          },
          ownKeys() {
            valueAccessSpy('ownKeys')
            return ['token']
          },
        }
      )

      const fiber: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        memoizedState: null,
        dependencies: makeDeps([{ context: Ctx, value: ctxValue }], true),
        alternate: {
          tag: 0,
          alternate: null,
          memoizedProps: {},
          memoizedState: null,
          dependencies: makeDeps([{ context: Ctx, value: { token: 'old' } }], true),
        },
      }

      const reason = analyzeRenderReason(fiber, 'update', false, 'full')
      expect(reason?.contextChanged).toBe(true)
      expect(valueAccessSpy).not.toHaveBeenCalled()
    })
  })

  describe('first mount', () => {
    it('emits only firstMount and parentRendered on mount regardless of level', () => {
      const propsSpy = jasmine.createSpy('memoizedProps')
      const fiber: RenderReasonFiber = {
        tag: 0,
        alternate: null,
        get memoizedProps() {
          propsSpy()
          return { a: 1 }
        },
      }

      expect(analyzeRenderReason(fiber, 'mount', false, 'full')).toEqual({
        firstMount: true,
        parentRendered: false,
      })
      expect(analyzeRenderReason(fiber, 'mount', true, 'basic')).toEqual({
        firstMount: true,
        parentRendered: true,
      })
      expect(propsSpy).not.toHaveBeenCalled()
    })
  })

  describe('context_changed (React 18 and React 19 fiber shapes)', () => {
    const CtxA = { name: 'A' }
    const CtxB = { name: 'B' }

    it('detects changed and unchanged context values on React 18 dependencies shape', () => {
      const sharedVal = { theme: 'dark' }
      const sameFiber: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        dependencies: makeDeps([{ context: CtxA, value: sharedVal }], false),
        alternate: {
          tag: 0,
          alternate: null,
          memoizedProps: {},
          dependencies: makeDeps([{ context: CtxA, value: sharedVal }], false),
        },
      }
      expect(analyzeRenderReason(sameFiber, 'update', false, 'basic')?.contextChanged).toBe(false)

      const changedFiber: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        dependencies: makeDeps(
          [
            { context: CtxA, value: sharedVal },
            { context: CtxB, value: 2 },
          ],
          false
        ),
        alternate: {
          tag: 0,
          alternate: null,
          memoizedProps: {},
          dependencies: makeDeps(
            [
              { context: CtxA, value: sharedVal },
              { context: CtxB, value: 1 },
            ],
            false
          ),
        },
      }
      expect(analyzeRenderReason(changedFiber, 'update', false, 'basic')?.contextChanged).toBe(true)
    })

    it('detects context changes on React 19 dependencies shape (including reordered conditional use(Context))', () => {
      const fiber: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        dependencies: makeDeps(
          [
            { context: CtxB, value: 10 },
            { context: CtxA, value: 'same' },
          ],
          true
        ),
        alternate: {
          tag: 0,
          alternate: null,
          memoizedProps: {},
          dependencies: makeDeps(
            [
              { context: CtxA, value: 'same' },
              { context: CtxB, value: 10 },
            ],
            true
          ),
        },
      }
      expect(analyzeRenderReason(fiber, 'update', false, 'basic')?.contextChanged).toBe(false)
    })

    it('omits contextChanged when no context deps exist or when shape is unknown', () => {
      const noDeps: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        dependencies: { lanes: 0, firstContext: null },
        alternate: { tag: 0, alternate: null, memoizedProps: {}, dependencies: null },
      }
      expect(analyzeRenderReason(noDeps, 'update', false, 'basic')?.contextChanged).toBeUndefined()

      const badShape: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        dependencies: { unexpected: true },
        alternate: { tag: 0, alternate: null, memoizedProps: {}, dependencies: { lanes: 0, firstContext: null } },
      }
      expect(analyzeRenderReason(badShape, 'update', false, 'basic')?.contextChanged).toBeUndefined()

      const badNode: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        dependencies: { lanes: 0, firstContext: { wrongField: 1 } },
        alternate: {
          tag: 0,
          alternate: null,
          memoizedProps: {},
          dependencies: { lanes: 0, firstContext: { wrongField: 2 } },
        },
      }
      expect(analyzeRenderReason(badNode, 'update', false, 'basic')?.contextChanged).toBeUndefined()
    })
  })

  describe('changed_props', () => {
    it('detects changed, added, and removed keys using Object.is, sorted and capped at 20', () => {
      const prevProps: Record<string, unknown> = { same: 1, nanProp: NaN, removed: 'old', b: 1 }
      const nextProps: Record<string, unknown> = { same: 1, nanProp: NaN, added: undefined, b: 2, a: 'new' }
      const fiber: RenderReasonFiber = {
        tag: 0,
        memoizedProps: nextProps,
        alternate: { tag: 0, alternate: null, memoizedProps: prevProps },
      }

      const reason = analyzeRenderReason(fiber, 'update', true, 'props')
      expect(reason).toEqual({
        parentRendered: true,
        propsSame: false,
        changedProps: ['a', 'added', 'b', 'removed'],
      })
    })

    it('returns empty array when props object changed reference but all values are Object.is-equal', () => {
      const fiber: RenderReasonFiber = {
        tag: 0,
        memoizedProps: { a: 1, b: 'x' },
        alternate: { tag: 0, alternate: null, memoizedProps: { a: 1, b: 'x' } },
      }

      const reason = analyzeRenderReason(fiber, 'update', true, 'props')
      expect(reason?.changedProps).toEqual([])
    })

    it('caps changedProps at 20 sorted keys', () => {
      const prevProps: Record<string, unknown> = {}
      const nextProps: Record<string, unknown> = {}
      for (let i = 25; i >= 1; i--) {
        const key = `k${String(i).padStart(2, '0')}`
        prevProps[key] = 0
        nextProps[key] = 1
      }
      const fiber: RenderReasonFiber = {
        tag: 0,
        memoizedProps: nextProps,
        alternate: { tag: 0, alternate: null, memoizedProps: prevProps },
      }

      const reason = analyzeRenderReason(fiber, 'update', false, 'props')
      expect(reason?.changedProps?.length).toBe(MAX_RENDER_REASON_ITEMS)
      expect(reason?.changedProps?.[0]).toBe('k01')
      expect(reason?.changedProps?.[19]).toBe('k20')
    })

    it('omits changedProps when props shape is unexpected or getter throws', () => {
      const badProps: RenderReasonFiber = {
        tag: 0,
        memoizedProps: 'not-an-object',
        alternate: { tag: 0, alternate: null, memoizedProps: {} },
      }
      expect(analyzeRenderReason(badProps, 'update', false, 'props')?.changedProps).toBeUndefined()

      const throwingProps = {}
      Object.defineProperty(throwingProps, 'boom', {
        enumerable: true,
        get() {
          throw new Error('prop getter failure')
        },
      })
      const throwingFiber: RenderReasonFiber = {
        tag: 0,
        memoizedProps: throwingProps,
        alternate: { tag: 0, alternate: null, memoizedProps: { boom: 1 } },
      }
      const reason = analyzeRenderReason(throwingFiber, 'update', false, 'props')
      expect(reason?.propsSame).toBe(false)
      expect(reason?.changedProps).toBeUndefined()
    })
  })

  describe('changed_hooks and changed_state', () => {
    it('tracks 0-based indices of changed stateful hooks across FunctionComponent, ForwardRef, MemoComponent, and SimpleMemoComponent', () => {
      const prevHooks = makeHookList([
        { memoizedState: { current: 'ref' }, hasQueue: false }, // 0: useRef (no queue)
        { memoizedState: 0, hasQueue: true }, // 1: useState (changed)
        { memoizedState: ['dep'], hasQueue: false }, // 2: useMemo (no queue, changed value ignored)
        { memoizedState: NaN, hasQueue: true }, // 3: useReducer (NaN === NaN via Object.is)
        { memoizedState: 'snap-1', hasQueue: true }, // 4: useSyncExternalStore (changed)
      ])
      const nextHooks = makeHookList([
        { memoizedState: { current: 'ref-2' }, hasQueue: false },
        { memoizedState: 1, hasQueue: true },
        { memoizedState: ['dep-2'], hasQueue: false },
        { memoizedState: NaN, hasQueue: true },
        { memoizedState: 'snap-2', hasQueue: true },
      ])

      for (const tag of [0, 11, 14, 15]) {
        const fiber: RenderReasonFiber = {
          tag,
          memoizedProps: {},
          memoizedState: nextHooks,
          alternate: { tag, alternate: null, memoizedProps: {}, memoizedState: prevHooks },
        }
        const reason = analyzeRenderReason(fiber, 'update', false, 'hooks')
        expect(reason?.changedHooks).toEqual([1, 4])
        expect(reason?.changedState).toBeUndefined()
      }
    })

    it('caps changedHooks at 20 sorted indices and handles full level identically to hooks', () => {
      const prevNodes = Array.from({ length: 25 }, (_, i) => ({ memoizedState: i, hasQueue: true }))
      const nextNodes = Array.from({ length: 25 }, (_, i) => ({ memoizedState: i + 100, hasQueue: true }))
      const fiber: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        memoizedState: makeHookList(nextNodes),
        alternate: { tag: 0, alternate: null, memoizedProps: {}, memoizedState: makeHookList(prevNodes) },
      }

      const hooksReason = analyzeRenderReason(fiber, 'update', false, 'hooks')
      const fullReason = analyzeRenderReason(fiber, 'update', false, 'full')
      expect(hooksReason).toEqual(fullReason)
      expect(hooksReason?.changedHooks?.length).toBe(MAX_RENDER_REASON_ITEMS)
      expect(hooksReason?.changedHooks).toEqual(Array.from({ length: 20 }, (_, i) => i))
    })

    it('omits changedHooks on malformed or mismatched hook lists', () => {
      const malformed: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        memoizedState: { notAHook: true },
        alternate: { tag: 0, alternate: null, memoizedProps: {}, memoizedState: { notAHook: false } },
      }
      expect(analyzeRenderReason(malformed, 'update', false, 'hooks')?.changedHooks).toBeUndefined()

      const mismatched: RenderReasonFiber = {
        tag: 0,
        memoizedProps: {},
        memoizedState: makeHookList([{ memoizedState: 1, hasQueue: true }]),
        alternate: {
          tag: 0,
          alternate: null,
          memoizedProps: {},
          memoizedState: makeHookList([
            { memoizedState: 1, hasQueue: true },
            { memoizedState: 2, hasQueue: true },
          ]),
        },
      }
      expect(analyzeRenderReason(mismatched, 'update', false, 'hooks')?.changedHooks).toBeUndefined()
    })

    it('tracks changed_state for ClassComponent (sorted, capped at 20, empty array when unchanged)', () => {
      const unchanged: RenderReasonFiber = {
        tag: 1,
        memoizedProps: {},
        memoizedState: { count: 1 },
        alternate: { tag: 1, alternate: null, memoizedProps: {}, memoizedState: { count: 1 } },
      }
      expect(analyzeRenderReason(unchanged, 'update', false, 'hooks')?.changedState).toEqual([])
      expect(analyzeRenderReason(unchanged, 'update', false, 'hooks')?.changedHooks).toBeUndefined()

      const prevState: Record<string, unknown> = { z: 1, removed: true }
      const nextState: Record<string, unknown> = { z: 2, added: 'yes' }
      for (let i = 1; i <= 22; i++) {
        const key = `s${String(i).padStart(2, '0')}`
        prevState[key] = 0
        nextState[key] = 1
      }
      const changed: RenderReasonFiber = {
        tag: 1,
        memoizedProps: {},
        memoizedState: nextState,
        alternate: { tag: 1, alternate: null, memoizedProps: {}, memoizedState: prevState },
      }
      const reason = analyzeRenderReason(changed, 'update', false, 'hooks')
      expect(reason?.changedState?.length).toBe(MAX_RENDER_REASON_ITEMS)
      expect(reason?.changedState?.[0]).toBe('added')
      expect(reason?.changedState?.[1]).toBe('removed')
      expect(reason?.changedState?.[2]).toBe('s01')
    })
  })
})
