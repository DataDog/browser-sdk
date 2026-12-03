import { globalObject } from '@datadog/js-core/util'
import type { Fiber } from './componentPath'
import { getFiberComponentPath, getStampId } from './componentPath'
import { isReactAdapterEnabled } from './reactVersion'

/**
 * Paths of mounted component instances, for attributions that only know the component whose code
 * was running. The trees committed last are indexed by component ID, at most once per commit and
 * only when an attribution needs it.
 *
 * React internals used here: the root's `current` fiber, and fiber `tag`, `type`, `child`,
 * `sibling` and `return`.
 */

interface TreeFiber extends Fiber {
  child: TreeFiber | null
  sibling: TreeFiber | null
  return: TreeFiber | null
}

interface FiberRoot {
  current: TreeFiber
}

interface DevtoolsRuntime {
  onCommit: (listener: (root: FiberRoot) => void) => void
}

// A component mounted in several places: its first instances, to tell whether their paths differ.
const MAX_INSTANCES_PER_COMPONENT = 10
const MAX_FIBERS_PER_SCAN = 20_000

const roots = new Set<FiberRoot>()
let commitCount = 0
let indexedCommitCount = -1
let instances = new Map<string, TreeFiber[]>()
let isTracking = false

export interface InstancePath {
  ids: string[]
  truncated: boolean
  // Instances of the component sit under different paths: `ids` is the first one's.
  ambiguous: boolean
}

export function startInstanceTracking() {
  const devtools = (globalObject as { $dd_rc?: { devtools?: DevtoolsRuntime } }).$dd_rc?.devtools
  if (isTracking || !devtools) {
    return
  }
  isTracking = true
  devtools.onCommit((root) => {
    roots.add(root)
    commitCount += 1
  })
}

export function getInstancePath(componentId: string): InstancePath | undefined {
  if (!isTracking || !isReactAdapterEnabled()) {
    return
  }
  if (indexedCommitCount !== commitCount) {
    indexInstances()
  }
  const fibers = instances.get(componentId)
  if (!fibers) {
    return
  }
  const paths = fibers.map(getFiberComponentPath)
  const first = paths[0]
  if (!first) {
    return
  }
  const key = first.ids.join()
  return { ...first, ambiguous: paths.some((path) => path?.ids.join() !== key) }
}

function indexInstances() {
  indexedCommitCount = commitCount
  instances = new Map()
  let visited = 0
  roots.forEach((root) => {
    // An unmounted root keeps a host root fiber without children.
    if (!root.current.child) {
      roots.delete(root)
      return
    }
    const stack: TreeFiber[] = [root.current.child]
    while (stack.length && visited < MAX_FIBERS_PER_SCAN) {
      const fiber = stack.pop()!
      visited += 1
      const id = getStampId(fiber.type)
      if (id) {
        const list = instances.get(id) ?? []
        if (list.length < MAX_INSTANCES_PER_COMPONENT) {
          list.push(fiber)
          instances.set(id, list)
        }
      }
      if (fiber.sibling) {
        stack.push(fiber.sibling)
      }
      if (fiber.child) {
        stack.push(fiber.child)
      }
    }
  })
}
