import React, {
  act,
  Component,
  createContext,
  forwardRef,
  memo,
  useContext,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { ServerDuration } from '@datadog/js-core/time'
import { registerCleanupTask } from '@datadog/browser-core/test'
import { appendComponent } from '../../../test/appendComponent'
import type { ComponentTreeCollectionOptions, ComponentTreeCommit } from './startComponentTreeCollection'
import { startComponentTreeCollection } from './startComponentTreeCollection'

interface GlobalWithHook {
  __REACT_DEVTOOLS_GLOBAL_HOOK__?: { onCommitFiberRoot?: (...args: any[]) => unknown }
}

let setChildCount: (count: number) => void

function Child() {
  const [count, setCount] = useState(0)
  setChildCount = setCount
  return <span>{count}</span>
}

function Parent() {
  return <Child />
}

interface TestFiber {
  tag: number
  type: unknown
  flags: number
  child: TestFiber | null
  sibling: TestFiber | null
  alternate: TestFiber | null
  actualDuration?: number
}

interface TestFiberRoot {
  current: TestFiber
}

function getFiberRoot(container: HTMLElement): TestFiberRoot {
  const key = Object.keys(container).find((k) => k.startsWith('__reactContainer$'))!
  return (container as unknown as Record<string, { stateNode: TestFiberRoot }>)[key].stateNode
}

// React registered with no hook when the tests loaded, so commits are replayed into the hook by hand
function commitToHook(container: HTMLElement) {
  const root = getFiberRoot(container)
  ;(window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__!.onCommitFiberRoot!(1, root)
}

function findFiber(fiber: TestFiber | null, predicate: (node: TestFiber) => boolean): TestFiber | undefined {
  if (!fiber) {
    return undefined
  }
  if (predicate(fiber)) {
    return fiber
  }
  return findFiber(fiber.child, predicate) ?? findFiber(fiber.sibling, predicate)
}

describe('startComponentTreeCollection', () => {
  let commits: ComponentTreeCommit[]
  let originalHook: GlobalWithHook['__REACT_DEVTOOLS_GLOBAL_HOOK__']

  beforeEach(() => {
    commits = []
    originalHook = (window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__
    delete (window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__
    registerCleanupTask(() => {
      ;(window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__ = originalHook
    })
  })

  function start(options?: ComponentTreeCollectionOptions) {
    const stop = startComponentTreeCollection((commit) => commits.push(commit), options)
    registerCleanupTask(stop)
    return stop
  }

  it('reports every mounted component with parent-child ids and timings on the relative clock', () => {
    start()
    const container = appendComponent(<Parent />)
    commitToHook(container)

    expect(commits.length).toBe(1)
    const commit = commits[0]
    expect(commit.startTime).toEqual(jasmine.any(Number))
    expect(commit.endTime).toEqual(jasmine.any(Number))
    expect(commit.commitTime).toBe(commit.endTime)
    expect(commit.startTime).toBeLessThanOrEqual(commit.endTime)
    expect(commit.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(commit.renders.map(({ id, parentId, component, phase }) => [id, parentId, component, phase])).toEqual([
      [0, -1, 'Parent', 'mount'],
      [1, 0, 'Child', 'mount'],
    ])
    expect(commit.renders[0]).toEqual(
      jasmine.objectContaining({
        id: 0,
        parentId: -1,
        tag: 'FunctionComponent',
        startTime: jasmine.any(Number),
        duration: jasmine.any(Number),
        selfDuration: jasmine.any(Number),
        baseDuration: jasmine.any(Number),
      })
    )
  })

  it('reports only the components rendered by an update with root parentId -1', () => {
    start()
    const container = appendComponent(<Parent />)
    act(() => setChildCount(1))
    commitToHook(container)

    expect(commits[0].renders.map(({ id, parentId, component, phase }) => [id, parentId, component, phase])).toEqual([
      [0, -1, 'Child', 'update'],
    ])
  })

  it('chains an existing hook (preserving context, args, return value, and other properties) and restores it on stop', () => {
    const existingInject = jasmine.createSpy('inject').and.returnValue(7)
    const onCommitFiberRoot = jasmine.createSpy('onCommitFiberRoot').and.returnValue('original-return')
    const hook = {
      isDisabled: false,
      supportsFiber: true,
      renderers: new Map(),
      inject: existingInject,
      onCommitFiberRoot,
      customFlag: true,
    }
    ;(window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook
    const stop = start()
    const container = appendComponent(<Parent />)
    const key = Object.keys(container).find((k) => k.startsWith('__reactContainer$'))!
    const root = (container as any)[key].stateNode

    const result = hook.onCommitFiberRoot(7, root, 3, false)

    expect(result).toBe('original-return')
    expect(onCommitFiberRoot.calls.mostRecent().object).toBe(hook)
    expect(onCommitFiberRoot).toHaveBeenCalledOnceWith(7, root, 3, false)
    expect(hook.inject).toBe(existingInject)
    expect(hook.customFlag).toBe(true)
    expect(commits.length).toBe(1)

    stop()
    expect(hook.onCommitFiberRoot).toBe(onCommitFiberRoot)

    // Subsequent commits invoke only the original hook, not the stopped collector
    hook.onCommitFiberRoot(7, root, 3, false)
    expect(onCommitFiberRoot).toHaveBeenCalledTimes(2)
    expect(commits.length).toBe(1)
  })

  it('still calls the chained hook when the commit callback throws', () => {
    const onCommitFiberRoot = jasmine.createSpy('onCommitFiberRoot')
    const hook = { onCommitFiberRoot }
    ;(window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook
    const stop = startComponentTreeCollection(() => {
      throw new Error('callback failure')
    })
    registerCleanupTask(stop)

    const container = appendComponent(<Parent />)
    expect(() => commitToHook(container)).not.toThrow()
    expect(onCommitFiberRoot).toHaveBeenCalledTimes(1)
  })

  it('does not clobber a later wrapper on stop and stops collecting', () => {
    const originalOnCommit = jasmine.createSpy('original')
    const hook: { onCommitFiberRoot?: (...args: any[]) => unknown } = { onCommitFiberRoot: originalOnCommit }
    ;(window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook

    const stop = start()
    const sdkWrapper = hook.onCommitFiberRoot!
    const outerWrapper = jasmine.createSpy('outer').and.callFake((...args: any[]) => sdkWrapper.apply(hook, args))
    hook.onCommitFiberRoot = outerWrapper

    stop()
    expect(hook.onCommitFiberRoot).toBe(outerWrapper)

    const container = appendComponent(<Parent />)
    commitToHook(container)
    expect(outerWrapper).toHaveBeenCalledTimes(1)
    expect(originalOnCommit).toHaveBeenCalledTimes(1)
    expect(commits.length).toBe(0)
  })

  describe('renderReasons', () => {
    it('keeps output identical to default when renderReasons is off', () => {
      const defaultCommits: ComponentTreeCommit[] = []
      const offCommits: ComponentTreeCommit[] = []
      const container = appendComponent(<Parent />)

      const stopDefault = startComponentTreeCollection((commit) => defaultCommits.push(commit))
      commitToHook(container)
      stopDefault()

      const stopOff = startComponentTreeCollection((commit) => offCommits.push(commit), { renderReasons: 'off' })
      commitToHook(container)
      stopOff()

      const normalize = (c: ComponentTreeCommit) => ({
        ...c,
        timestamp: 'T',
        startTime: 0,
        endTime: 0,
        commitTime: 0,
      })
      expect(JSON.stringify(normalize(offCommits[0]))).toBe(JSON.stringify(normalize(defaultCommits[0])))
      expect('reason' in offCommits[0].renders[0]).toBe(false)
      expect('reasonsTruncated' in offCommits[0]).toBe(false)
    })

    it('records first_mount and parent_rendered on mount, and basic/props/hooks/full fields across updates', () => {
      let setParentVal!: (v: number) => void
      let setMemoLocal!: (v: number) => void
      let setForwardLocal!: (v: number) => void

      const SimpleMemoChild = memo(function SimpleMemoChild({ label }: { label: string }) {
        const [local, setLocal] = useState(0)
        setMemoLocal = setLocal
        return (
          <span>
            {label}-{local}
          </span>
        )
      })

      const CustomMemoChild = memo(
        function CustomMemoInner({ count }: { count: number }) {
          return <span>{count}</span>
        },
        (prev, next) => prev.count === next.count
      )

      const ForwardedChild = forwardRef<HTMLSpanElement, { value: number }>(function ForwardedChild({ value }, ref) {
        const refHook = useRef(0)
        const [local, setLocal] = useState(0)
        setForwardLocal = setLocal
        return (
          <span ref={ref}>
            {value}-{local}-{refHook.current}
          </span>
        )
      })

      function App() {
        const [val, setVal] = useState(0)
        setParentVal = setVal
        return (
          <div>
            <SimpleMemoChild label="fixed" />
            <CustomMemoChild count={val} />
            <ForwardedChild value={val} />
          </div>
        )
      }

      start({ renderReasons: 'full' })
      const container = appendComponent(<App />)
      commitToHook(container)

      // Mount commit
      const mountCommit = commits[0]
      expect(mountCommit.renders.find((r) => r.component === 'App')?.reason).toEqual({
        firstMount: true,
        parentRendered: false,
      })
      expect(mountCommit.renders.find((r) => r.component === 'SimpleMemoChild')?.reason).toEqual({
        firstMount: true,
        parentRendered: true,
      })

      // Parent state update -> App, CustomMemoChild (MemoComponent tag 14 + inner), ForwardedChild (tag 11) render;
      // SimpleMemoChild bails out because label is unchanged.
      commits = []
      act(() => setParentVal(1))
      commitToHook(container)

      const parentUpdate = commits[0]
      expect(parentUpdate.renders.find((r) => r.component === 'App')?.reason).toEqual({
        parentRendered: false,
        propsSame: true,
        changedHooks: [0],
      })
      const memoOuter = parentUpdate.renders.find((r) => r.tag === 'MemoComponent')
      expect(memoOuter?.reason).toEqual({
        parentRendered: true,
        propsSame: false,
        changedProps: ['count'],
        changedHooks: [],
      })
      const memoInner = parentUpdate.renders.find(
        (r) => r.component === 'CustomMemoInner' && r.tag === 'FunctionComponent'
      )
      expect(memoInner?.reason).toEqual({
        parentRendered: true,
        propsSame: false,
        changedProps: ['count'],
        changedHooks: [],
      })
      const forwarded = parentUpdate.renders.find((r) => r.tag === 'ForwardRef')
      expect(forwarded?.reason).toEqual({
        parentRendered: true,
        propsSame: false,
        changedProps: ['value'],
        changedHooks: [],
      })

      // SimpleMemoChild local state update -> propsSame is true (no changedProps), parentRendered is false, hook 0 changed
      commits = []
      act(() => setMemoLocal(5))
      commitToHook(container)

      const memoSelf = commits[0].renders.find((r) => r.tag === 'SimpleMemoComponent')
      expect(memoSelf?.reason).toEqual({
        parentRendered: false,
        propsSame: true,
        changedHooks: [0],
      })

      // ForwardedChild local state update -> hook 0 is useRef, hook 1 is useState -> changedHooks: [1]
      commits = []
      act(() => setForwardLocal(2))
      commitToHook(container)

      const forwardSelf = commits[0].renders.find((r) => r.tag === 'ForwardRef')
      expect(forwardSelf?.reason).toEqual({
        parentRendered: false,
        propsSame: true,
        changedHooks: [1],
      })
    })

    it('detects context_changed with parent_rendered: false through a memoized parent, and detects useReducer/useSyncExternalStore and class setState', () => {
      const ThemeContext = createContext('light')
      let setTheme!: (t: string) => void
      let dispatchCount!: (n: number) => void
      let externalValue = 'a'
      const listeners = new Set<() => void>()
      const subscribe = (cb: () => void) => {
        listeners.add(cb)
        return () => listeners.delete(cb)
      }
      const getSnapshot = () => externalValue
      let setClassCount!: (count: number) => void

      class CounterClass extends Component<{ title: string }, { count: number; untouched: string }> {
        state = { count: 0, untouched: 'stay' }
        render() {
          setClassCount = (count: number) => this.setState({ count })
          return (
            <span>
              {this.props.title}:{this.state.count}
            </span>
          )
        }
      }

      function ConsumerLeaf() {
        const theme = useContext(ThemeContext)
        const [reduced, dispatch] = useReducer((s: number, a: number) => s + a, 0)
        const external = useSyncExternalStore(subscribe, getSnapshot)
        dispatchCount = dispatch
        return (
          <span>
            {theme}-{reduced}-{external}
          </span>
        )
      }

      const MemoBarrier = memo(function MemoBarrier() {
        return <ConsumerLeaf />
      })

      function ContextRoot() {
        const [theme, setT] = useState('light')
        setTheme = setT
        return (
          <ThemeContext.Provider value={theme}>
            <MemoBarrier />
            <CounterClass title="cls" />
          </ThemeContext.Provider>
        )
      }

      start({ renderReasons: 'hooks' })
      const container = appendComponent(<ContextRoot />)
      commitToHook(container)

      // Context change: MemoBarrier bails out, so ConsumerLeaf has parentRendered: false, contextChanged: true
      commits = []
      act(() => setTheme('dark'))
      commitToHook(container)

      const leafOnContext = commits[0].renders.find((r) => r.component === 'ConsumerLeaf')
      expect(leafOnContext?.reason).toEqual({
        parentRendered: false,
        propsSame: true,
        contextChanged: true,
        changedHooks: [],
      })

      // useReducer update on ConsumerLeaf: hook 0 is useReducer -> changedHooks: [0], contextChanged: false
      commits = []
      act(() => dispatchCount(3))
      commitToHook(container)

      const leafOnReducer = commits[0].renders.find((r) => r.component === 'ConsumerLeaf')
      expect(leafOnReducer?.reason).toEqual({
        parentRendered: false,
        propsSame: true,
        contextChanged: false,
        changedHooks: [0],
      })

      // useSyncExternalStore update: hook 0 is useReducer, hook 1 is useSyncExternalStore -> changedHooks: [1]
      commits = []
      act(() => {
        externalValue = 'b'
        listeners.forEach((cb) => cb())
      })
      commitToHook(container)

      const leafOnStore = commits[0].renders.find((r) => r.component === 'ConsumerLeaf')
      expect(leafOnStore?.reason).toEqual({
        parentRendered: false,
        propsSame: true,
        contextChanged: false,
        changedHooks: [1],
      })

      // Class component setState -> changedState: ['count']
      commits = []
      act(() => setClassCount(42))
      commitToHook(container)

      const classRender = commits[0].renders.find((r) => r.component === 'CounterClass')
      expect(classRender?.reason).toEqual({
        parentRendered: false,
        propsSame: true,
        changedState: ['count'],
      })
    })

    it('omits higher-level fields at basic and props levels on real React updates', () => {
      let setCount!: (n: number) => void
      function Leaf({ count }: { count: number }) {
        return <span>{count}</span>
      }
      function Root() {
        const [count, setC] = useState(0)
        setCount = setC
        return <Leaf count={count} />
      }

      // Test basic level
      const stopBasic = start({ renderReasons: 'basic' })
      const container = appendComponent(<Root />)
      act(() => setCount(1))
      commitToHook(container)

      const basicLeaf = commits[0].renders.find((r) => r.component === 'Leaf')
      expect(basicLeaf?.reason).toEqual({ parentRendered: true, propsSame: false })
      expect(basicLeaf?.reason?.changedProps).toBeUndefined()
      expect(basicLeaf?.reason?.changedHooks).toBeUndefined()
      stopBasic()

      // Test props level
      commits = []
      start({ renderReasons: 'props' })
      act(() => setCount(2))
      commitToHook(container)

      const propsRoot = commits[0].renders.find((r) => r.component === 'Root')
      expect(propsRoot?.reason).toEqual({ parentRendered: false, propsSame: true })
      expect(propsRoot?.reason?.changedHooks).toBeUndefined()

      const propsLeaf = commits[0].renders.find((r) => r.component === 'Leaf')
      expect(propsLeaf?.reason).toEqual({ parentRendered: true, propsSame: false, changedProps: ['count'] })
      expect(propsLeaf?.reason?.changedHooks).toBeUndefined()
    })

    it('truncates reason analysis and sets reasonsTruncated: true when the per-commit time budget is exceeded', () => {
      let fakeNow = 0
      // First call sets deadline = 0 + 4 = 4.
      // First render (Parent): now() -> 1 (< 4) -> gets reason.
      // Second render (Child): now() -> 5 (>= 4) -> truncated, no reason!
      const ticks = [0, 1, 5, 6]
      let tickIndex = 0

      start({
        renderReasons: 'basic',
        reasonBudgetMs: 4,
        now: () => {
          fakeNow = ticks[Math.min(tickIndex++, ticks.length - 1)]
          return fakeNow
        },
      })

      const container = appendComponent(<Parent />)
      commitToHook(container)

      expect(commits.length).toBe(1)
      expect(commits[0].reasonsTruncated).toBe(true)
      expect(commits[0].renders.length).toBe(2)
      expect(commits[0].renders[0].reason).toEqual({ firstMount: true, parentRendered: false })
      expect(commits[0].renders[1].reason).toBeUndefined()
    })
  })

  describe('selfDuration', () => {
    it('keeps native host subtree duration in selfDuration when a component has no recorded child components', () => {
      function VoucherForm() {
        return (
          <form>
            <input type="text" defaultValue="SAVE10" />
            <button type="submit">Apply</button>
          </form>
        )
      }

      start()
      const container = appendComponent(<VoucherForm />)
      const rootFiber = getFiberRoot(container).current
      const formComponentFiber = findFiber(rootFiber, (f) => f.type === VoucherForm)!
      const formHostFiber = findFiber(formComponentFiber, (f) => f.type === 'form')!
      const inputHostFiber = findFiber(formHostFiber, (f) => f.type === 'input')!
      const buttonHostFiber = findFiber(formHostFiber, (f) => f.type === 'button')!

      formComponentFiber.actualDuration = 200
      formHostFiber.actualDuration = 100
      inputHostFiber.actualDuration = 40
      buttonHostFiber.actualDuration = 60

      commitToHook(container)

      expect(commits.length).toBe(1)
      expect(commits[0].renders.map((r) => r.component)).toEqual(['VoucherForm'])
      expect(commits[0].renders[0].duration).toBe(200_000_000 as ServerDuration)
      expect(commits[0].renders[0].selfDuration).toBe(200_000_000 as ServerDuration)
    })

    it('subtracts nearest recorded descendants once through host elements, fragments, and context providers without double subtraction', () => {
      const SampleContext = createContext('value')

      function Grandchild() {
        return <em>leaf</em>
      }

      function MiddleChild() {
        return (
          <section>
            <span>label</span>
            <Grandchild />
          </section>
        )
      }

      function OuterParent() {
        return (
          <div>
            <SampleContext.Provider value="active">
              <>
                <MiddleChild />
              </>
            </SampleContext.Provider>
          </div>
        )
      }

      start()
      const container = appendComponent(<OuterParent />)
      const rootFiber = getFiberRoot(container).current
      const outerFiber = findFiber(rootFiber, (f) => f.type === OuterParent)!
      const divFiber = findFiber(outerFiber, (f) => f.type === 'div')!
      const providerFiber = divFiber.child!
      const fragmentFiber = providerFiber.child!
      const middleFiber = findFiber(outerFiber, (f) => f.type === MiddleChild)!
      const sectionFiber = findFiber(middleFiber, (f) => f.type === 'section')!
      const spanFiber = findFiber(sectionFiber, (f) => f.type === 'span')!
      const grandchildFiber = findFiber(sectionFiber, (f) => f.type === Grandchild)!
      const emFiber = findFiber(grandchildFiber, (f) => f.type === 'em')!

      emFiber.actualDuration = 10
      grandchildFiber.actualDuration = 30
      spanFiber.actualDuration = 5
      sectionFiber.actualDuration = 45
      middleFiber.actualDuration = 65
      fragmentFiber.actualDuration = 65
      providerFiber.actualDuration = 65
      divFiber.actualDuration = 85
      outerFiber.actualDuration = 100

      commitToHook(container)

      expect(commits.length).toBe(1)
      const outer = commits[0].renders.find((r) => r.component === 'OuterParent')!
      const middle = commits[0].renders.find((r) => r.component === 'MiddleChild')!
      const grandchild = commits[0].renders.find((r) => r.component === 'Grandchild')!

      expect(outer.duration).toBe(100_000_000 as ServerDuration)
      expect(outer.selfDuration).toBe(35_000_000 as ServerDuration)
      expect(middle.duration).toBe(65_000_000 as ServerDuration)
      expect(middle.selfDuration).toBe(35_000_000 as ServerDuration)
      expect(grandchild.duration).toBe(30_000_000 as ServerDuration)
      expect(grandchild.selfDuration).toBe(30_000_000 as ServerDuration)
    })

    it('does not subtract skipped or memoized children with stale actualDuration on updates', () => {
      let setParentCount!: (count: number) => void

      function MemoGrandchild() {
        return <b>inner</b>
      }

      const MemoChild = memo(function MemoChild({ label }: { label: string }) {
        return (
          <>
            <span>{label}</span>
            <MemoGrandchild />
          </>
        )
      })

      function RecordedChild({ count }: { count: number }) {
        return <span>{count}</span>
      }

      function UpdateParent() {
        const [count, setCount] = useState(0)
        setParentCount = setCount
        return (
          <>
            <MemoChild label="unchanged" />
            <div>
              <RecordedChild count={count} />
            </div>
          </>
        )
      }

      start()
      const container = appendComponent(<UpdateParent />)
      act(() => setParentCount(1))

      const rootFiber = getFiberRoot(container).current
      const parentFiber = findFiber(rootFiber, (f) => f.type === UpdateParent)!
      const memoFiber = findFiber(parentFiber, (f) => f.tag === 15)!
      const memoGrandchildFiber = findFiber(memoFiber, (f) => f.type === MemoGrandchild)!
      const divFiber = findFiber(parentFiber, (f) => f.type === 'div')!
      const recordedChildFiber = findFiber(divFiber, (f) => f.type === RecordedChild)!
      const recordedSpanFiber = findFiber(recordedChildFiber, (f) => f.type === 'span')!

      // MemoChild bailed out on update and kept its uncloned child subtree
      // eslint-disable-next-line no-bitwise
      expect(memoFiber.flags & 0b1).toBe(0)
      expect(memoFiber.child).toBe(memoFiber.alternate!.child)

      // Simulate stale actualDuration remaining on the skipped/memoized child and its uncloned descendant
      memoFiber.actualDuration = 40
      memoGrandchildFiber.actualDuration = 35
      recordedSpanFiber.actualDuration = 4
      recordedChildFiber.actualDuration = 12
      divFiber.actualDuration = 18
      parentFiber.actualDuration = 50

      commitToHook(container)

      expect(commits.length).toBe(1)
      expect(commits[0].renders.map((r) => r.component)).toEqual(['UpdateParent', 'RecordedChild'])
      const parentRender = commits[0].renders[0]
      const childRender = commits[0].renders[1]

      expect(parentRender.duration).toBe(50_000_000 as ServerDuration)
      expect(parentRender.selfDuration).toBe(38_000_000 as ServerDuration)
      expect(childRender.duration).toBe(12_000_000 as ServerDuration)
      expect(childRender.selfDuration).toBe(12_000_000 as ServerDuration)
    })

    it('subtracts a descendant that updated via context through a bailed-out memo barrier', () => {
      const ThemeContext = createContext('light')
      let setTheme!: (theme: string) => void

      function ConsumerLeaf() {
        const theme = useContext(ThemeContext)
        return <span>{theme}</span>
      }

      const MemoBarrier = memo(function MemoBarrier() {
        return <ConsumerLeaf />
      })

      function ContextRoot() {
        const [theme, setT] = useState('light')
        setTheme = setT
        return (
          <ThemeContext.Provider value={theme}>
            <MemoBarrier />
          </ThemeContext.Provider>
        )
      }

      start()
      const container = appendComponent(<ContextRoot />)
      act(() => setTheme('dark'))

      const rootFiber = getFiberRoot(container).current
      const contextRootFiber = findFiber(rootFiber, (f) => f.type === ContextRoot)!
      const providerFiber = contextRootFiber.child!
      const memoBarrierFiber = findFiber(contextRootFiber, (f) => f.tag === 15)!
      const consumerFiber = findFiber(memoBarrierFiber, (f) => f.type === ConsumerLeaf)!
      const spanFiber = findFiber(consumerFiber, (f) => f.type === 'span')!

      spanFiber.actualDuration = 5
      consumerFiber.actualDuration = 20
      memoBarrierFiber.actualDuration = 25
      providerFiber.actualDuration = 28
      contextRootFiber.actualDuration = 40

      commitToHook(container)

      expect(commits.length).toBe(1)
      expect(commits[0].renders.map(({ id, parentId, component }) => [id, parentId, component])).toEqual([
        [0, -1, 'ContextRoot'],
        [1, 0, 'ConsumerLeaf'],
      ])
      expect(commits[0].renders[0].duration).toBe(40_000_000 as ServerDuration)
      expect(commits[0].renders[0].selfDuration).toBe(20_000_000 as ServerDuration)
      expect(commits[0].renders[1].duration).toBe(20_000_000 as ServerDuration)
      expect(commits[0].renders[1].selfDuration).toBe(20_000_000 as ServerDuration)
    })
  })
})
