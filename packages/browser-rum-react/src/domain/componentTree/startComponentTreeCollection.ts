import { clocksNow, toServerDuration } from '@datadog/js-core/time'
import type { Duration, RelativeTime, ServerDuration } from '@datadog/js-core/time'

/**
 * EXPERIMENTAL: component-level render data collected from `__REACT_DEVTOOLS_GLOBAL_HOOK__`.
 *
 * Timings are only filled by development and `react-dom/profiling` builds of React; commits from
 * production builds are skipped.
 */
export interface ComponentTreeRender {
  id: number
  parentId: number
  component: string
  tag: string
  phase: 'mount' | 'update'
  startTime?: RelativeTime
  duration: ServerDuration
  selfDuration: ServerDuration
  baseDuration: ServerDuration
}

export interface ComponentTreeCommit {
  timestamp: string
  startTime: RelativeTime
  endTime: RelativeTime
  commitTime: RelativeTime
  duration: ServerDuration
  renders: ComponentTreeRender[]
}

interface Fiber {
  tag: number
  type: unknown
  flags: number
  child: Fiber | null
  sibling: Fiber | null
  alternate: Fiber | null
  memoizedState: { element?: unknown } | null
  actualDuration?: number
  actualStartTime?: number
  selfBaseDuration?: number
}

interface DevToolsHook {
  onCommitFiberRoot?: (this: unknown, rendererId: number, root: { current: Fiber }, ...rest: unknown[]) => unknown
  [key: string]: unknown
}

const COMPONENT_TAGS: Record<number, string> = {
  0: 'FunctionComponent',
  1: 'ClassComponent',
  11: 'ForwardRef',
  14: 'MemoComponent',
  15: 'SimpleMemoComponent',
}
// Fibers rendered by <ReactProfiler> itself (matched by name, like React DevTools displays them)
const SDK_WRAPPER_COMPONENTS = new Set(['ReactProfiler', 'Profiler', 'StandardProfiler', 'LifeCycle'])
const PERFORMED_WORK_FLAG = 0b1

/**
 * Wrap the existing `__REACT_DEVTOOLS_GLOBAL_HOOK__` (React DevTools, react-refresh, ...) or create a
 * minimal one, and report the components rendered by each commit. React only registers with a hook
 * present when `react-dom` loads, so a hook created here is used only if `react-dom` loads later.
 */
export function startComponentTreeCollection(onCommit: (commit: ComponentTreeCommit) => void): () => void {
  const globalObject = window as unknown as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: DevToolsHook }
  if (!globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__) {
    let nextRendererId = 1
    globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      renderers: new Map(),
      inject(this: { renderers: Map<number, unknown> }, renderer: unknown) {
        const id = nextRendererId++
        this.renderers.set(id, renderer)
        return id
      },
      onCommitFiberUnmount: () => undefined,
      onPostCommitFiberRoot: () => undefined,
      checkDCE: () => undefined,
    }
  }
  const hook = globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__
  const originalOnCommitFiberRoot = hook.onCommitFiberRoot

  function wrappedOnCommitFiberRoot(this: unknown, rendererId: number, root: { current: Fiber }, ...rest: unknown[]) {
    try {
      const commit = collectCommit(root.current)
      if (commit) {
        onCommit(commit)
      }
    } catch {
      // never break the app or the original hook
    }
    return originalOnCommitFiberRoot?.call(this, rendererId, root, ...rest)
  }
  hook.onCommitFiberRoot = wrappedOnCommitFiberRoot

  return () => {
    if (hook.onCommitFiberRoot === wrappedOnCommitFiberRoot) {
      hook.onCommitFiberRoot = originalOnCommitFiberRoot
    }
  }
}

function collectCommit(current: Fiber): ComponentTreeCommit | undefined {
  if (current.actualDuration === undefined) {
    return // production build: no timings
  }
  const commitClocks = clocksNow()
  const renders: ComponentTreeRender[] = []
  const previous = current.alternate
  if (!previous?.memoizedState?.element) {
    walkMount(current, -1, renders)
  } else {
    walkUpdate(current, previous, -1, renders)
  }
  if (renders.length === 0) {
    return
  }

  const startTime = resolveCommitStartTime(current, renders, commitClocks.relative)

  return {
    timestamp: new Date(commitClocks.timeStamp).toISOString(),
    startTime,
    endTime: commitClocks.relative,
    commitTime: commitClocks.relative,
    duration: toNs(current.actualDuration),
    renders,
  }
}

function resolveCommitStartTime(
  rootFiber: Fiber,
  renders: ComponentTreeRender[],
  commitTime: RelativeTime
): RelativeTime {
  if (isValidStartTime(rootFiber.actualStartTime)) {
    return rootFiber.actualStartTime as RelativeTime
  }

  let earliestRenderStart: RelativeTime | undefined
  for (const render of renders) {
    if (render.startTime !== undefined && (earliestRenderStart === undefined || render.startTime < earliestRenderStart)) {
      earliestRenderStart = render.startTime
    }
  }

  if (earliestRenderStart !== undefined) {
    return earliestRenderStart
  }

  return Math.max(0, commitTime - (rootFiber.actualDuration ?? 0)) as RelativeTime
}

function isValidStartTime(value: number | undefined): value is number {
  return typeof value === 'number' && value >= 0
}

function walkMount(fiber: Fiber, parentId: number, renders: ComponentTreeRender[]) {
  const nextParentId = record(fiber, 'mount', parentId, renders)
  for (let child = fiber.child; child; child = child.sibling) {
    walkMount(child, nextParentId, renders)
  }
}

// Same pruning as React DevTools: a subtree whose child pointer did not change was not rendered.
function walkUpdate(fiber: Fiber, previous: Fiber, parentId: number, renders: ComponentTreeRender[]) {
  const nextParentId = record(fiber, 'update', parentId, renders)
  if (fiber.child === previous.child) {
    return
  }
  for (let child = fiber.child; child; child = child.sibling) {
    if (child.alternate) {
      walkUpdate(child, child.alternate, nextParentId, renders)
    } else {
      walkMount(child, nextParentId, renders)
    }
  }
}

function record(fiber: Fiber, phase: ComponentTreeRender['phase'], parentId: number, renders: ComponentTreeRender[]): number {
  const tag = COMPONENT_TAGS[fiber.tag]
  // eslint-disable-next-line no-bitwise
  if (!tag || (phase === 'update' && (fiber.flags & PERFORMED_WORK_FLAG) === 0)) {
    return parentId
  }
  const component = getComponentName(fiber.type)
  if (SDK_WRAPPER_COMPONENTS.has(component)) {
    return parentId
  }
  let childrenDuration = 0
  for (let child = fiber.child; child; child = child.sibling) {
    childrenDuration += child.actualDuration ?? 0
  }
  const duration = fiber.actualDuration ?? 0
  const id = renders.length
  const startTime = isValidStartTime(fiber.actualStartTime) ? (fiber.actualStartTime as RelativeTime) : undefined

  renders.push({
    id,
    parentId,
    component,
    tag,
    phase,
    ...(startTime !== undefined && { startTime }),
    duration: toNs(duration),
    selfDuration: toNs(Math.max(0, duration - childrenDuration)),
    baseDuration: toNs(fiber.selfBaseDuration ?? 0),
  })

  return id
}

function getComponentName(type: unknown): string {
  if (typeof type === 'function') {
    const { displayName, name } = type as { displayName?: string; name: string }
    return displayName || name || 'Anonymous'
  }
  if (type && typeof type === 'object') {
    const { displayName, render, type: innerType } = type as { displayName?: string; render?: unknown; type?: unknown }
    return displayName || getComponentName(render ?? innerType)
  }
  return 'Anonymous'
}

function toNs(durationMs: number) {
  return toServerDuration(durationMs as Duration)
}
