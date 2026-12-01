import React, { act, useState } from 'react'
import { registerCleanupTask } from '@datadog/browser-core/test'
import { appendComponent } from '../../../test/appendComponent'
import type { ComponentTreeCommit } from './startComponentTreeCollection'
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

// React registered with no hook when the tests loaded, so commits are replayed into the hook by hand
function commitToHook(container: HTMLElement) {
  const key = Object.keys(container).find((k) => k.startsWith('__reactContainer$'))!
  const root = (container as any)[key].stateNode
  ;(window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__!.onCommitFiberRoot!(1, root)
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

  function start() {
    const stop = startComponentTreeCollection((commit) => commits.push(commit))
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
})
