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

  it('wraps an existing hook and restores it on stop', () => {
    const onCommitFiberRoot = jasmine.createSpy()
    const hook = { onCommitFiberRoot }
    ;(window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook
    const stop = start()
    const container = appendComponent(<Parent />)
    commitToHook(container)

    expect(onCommitFiberRoot).toHaveBeenCalledTimes(1)
    expect(commits.length).toBe(1)

    stop()
    expect(hook.onCommitFiberRoot).toBe(onCommitFiberRoot)
  })
})
