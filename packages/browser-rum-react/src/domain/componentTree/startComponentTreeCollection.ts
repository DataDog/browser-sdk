import { clocksNow, relativeNow, toServerDuration } from '@datadog/js-core/time'
import type { Duration, RelativeTime, ServerDuration } from '@datadog/js-core/time'
import { installReactDevtoolsHook } from './installReactDevtoolsHook'
import type { ComponentTreeRenderReason, RenderReasonsLevel } from './renderReasons'
import { analyzeRenderReason, DEFAULT_RENDER_REASONS_BUDGET_MS, normalizeRenderReasonsLevel } from './renderReasons'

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
  /** Inclusive render duration for this component and its rendered subtree in this commit. */
  duration: ServerDuration
  /**
   * Self render duration: `duration` minus the inclusive `duration` of this render's nearest
   * separately recorded descendant components in the same commit. Native host element work stays
   * attributed to the parent, and skipped/memoized children are not subtracted.
   */
  selfDuration: ServerDuration
  baseDuration: ServerDuration
  reason?: ComponentTreeRenderReason
}

export interface ComponentTreeCommit {
  timestamp: string
  startTime: RelativeTime
  endTime: RelativeTime
  commitTime: RelativeTime
  duration: ServerDuration
  reasonsTruncated?: true
  renders: ComponentTreeRender[]
}

export interface ComponentTreeCollectionOptions {
  renderReasons?: RenderReasonsLevel
  reasonBudgetMs?: number
  now?: () => number
}

interface Fiber {
  tag: number
  type: unknown
  flags: number
  child: Fiber | null
  sibling: Fiber | null
  alternate: Fiber | null
  memoizedProps?: unknown
  memoizedState?: unknown
  dependencies?: unknown
  actualDuration?: number
  actualStartTime?: number
  selfBaseDuration?: number
}

interface CommitWalkContext {
  renders: ComponentTreeRender[]
  renderReasonsLevel: RenderReasonsLevel
  reasonBudgetDeadline: number
  reasonsTruncated: boolean
  now: () => number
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
 * Wrap the existing `__REACT_DEVTOOLS_GLOBAL_HOOK__` (React DevTools, react-refresh, ...) or install
 * a minimal compatible hook, and report the components rendered by each commit. React only registers
 * with a hook present when `react-dom` evaluates, so a hook installed here is used only if `react-dom`
 * loads later (or if `installReactDevtoolsHook` / `@datadog/browser-rum-react/devtools-hook` ran first).
 */
export function startComponentTreeCollection(
  onCommit: (commit: ComponentTreeCommit) => void,
  options: ComponentTreeCollectionOptions = {}
): () => void {
  const hook = installReactDevtoolsHook()
  if (!hook) {
    return () => undefined
  }

  const renderReasonsLevel = normalizeRenderReasonsLevel(options.renderReasons)
  const reasonBudgetMs = options.reasonBudgetMs ?? DEFAULT_RENDER_REASONS_BUDGET_MS
  const now = options.now ?? relativeNow
  const originalOnCommitFiberRoot = hook.onCommitFiberRoot
  let isStopped = false

  function wrappedOnCommitFiberRoot(this: unknown, rendererId: number, root: { current: Fiber }, ...rest: unknown[]) {
    if (!isStopped) {
      try {
        const commit = collectCommit(root.current, renderReasonsLevel, reasonBudgetMs, now)
        if (commit) {
          onCommit(commit)
        }
      } catch {
        // never break the app or the original hook
      }
    }
    return originalOnCommitFiberRoot?.call(this, rendererId, root, ...rest)
  }
  hook.onCommitFiberRoot = wrappedOnCommitFiberRoot

  return () => {
    isStopped = true
    if (hook.onCommitFiberRoot === wrappedOnCommitFiberRoot) {
      hook.onCommitFiberRoot = originalOnCommitFiberRoot
    }
  }
}

function collectCommit(
  current: Fiber,
  renderReasonsLevel: RenderReasonsLevel,
  reasonBudgetMs: number,
  now: () => number
): ComponentTreeCommit | undefined {
  if (current.actualDuration === undefined) {
    return // production build: no timings
  }
  const commitClocks = clocksNow()
  const context: CommitWalkContext = {
    renders: [],
    renderReasonsLevel,
    reasonBudgetDeadline: renderReasonsLevel === 'off' ? 0 : now() + reasonBudgetMs,
    reasonsTruncated: false,
    now,
  }
  const previous = current.alternate
  const previousRootState = previous?.memoizedState as { element?: unknown } | null | undefined
  if (!previousRootState?.element) {
    walkMount(current, -1, false, context)
  } else {
    walkUpdate(current, previous!, -1, false, context)
  }
  if (context.renders.length === 0) {
    return
  }

  computeSelfDurations(context.renders)

  const startTime = resolveCommitStartTime(current, context.renders, commitClocks.relative)

  return {
    timestamp: new Date(commitClocks.timeStamp).toISOString(),
    startTime,
    endTime: commitClocks.relative,
    commitTime: commitClocks.relative,
    duration: toNs(current.actualDuration),
    ...(context.reasonsTruncated && { reasonsTruncated: true }),
    renders: context.renders,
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
    if (
      render.startTime !== undefined &&
      (earliestRenderStart === undefined || render.startTime < earliestRenderStart)
    ) {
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

function walkMount(fiber: Fiber, parentId: number, parentRendered: boolean, context: CommitWalkContext) {
  const { nextParentId, nextParentRendered } = record(fiber, 'mount', parentId, parentRendered, context)
  for (let child = fiber.child; child; child = child.sibling) {
    walkMount(child, nextParentId, nextParentRendered, context)
  }
}

// Same pruning as React DevTools: a subtree whose child pointer did not change was not rendered.
function walkUpdate(
  fiber: Fiber,
  previous: Fiber,
  parentId: number,
  parentRendered: boolean,
  context: CommitWalkContext
) {
  const { nextParentId, nextParentRendered } = record(fiber, 'update', parentId, parentRendered, context)
  if (fiber.child === previous.child) {
    return
  }
  for (let child = fiber.child; child; child = child.sibling) {
    if (child.alternate) {
      walkUpdate(child, child.alternate, nextParentId, nextParentRendered, context)
    } else {
      walkMount(child, nextParentId, nextParentRendered, context)
    }
  }
}

function record(
  fiber: Fiber,
  phase: ComponentTreeRender['phase'],
  parentId: number,
  parentRendered: boolean,
  context: CommitWalkContext
): { nextParentId: number; nextParentRendered: boolean } {
  const tag = COMPONENT_TAGS[fiber.tag]
  if (!tag) {
    return { nextParentId: parentId, nextParentRendered: parentRendered }
  }
  // eslint-disable-next-line no-bitwise
  if (phase === 'update' && (fiber.flags & PERFORMED_WORK_FLAG) === 0) {
    if (context.renderReasonsLevel !== 'off' && SDK_WRAPPER_COMPONENTS.has(getComponentName(fiber.type))) {
      return { nextParentId: parentId, nextParentRendered: parentRendered }
    }
    return { nextParentId: parentId, nextParentRendered: false }
  }
  const component = getComponentName(fiber.type)
  if (SDK_WRAPPER_COMPONENTS.has(component)) {
    return { nextParentId: parentId, nextParentRendered: parentRendered }
  }
  const duration = toNs(fiber.actualDuration ?? 0)
  const id = context.renders.length
  const startTime = isValidStartTime(fiber.actualStartTime) ? (fiber.actualStartTime as RelativeTime) : undefined

  let reason: ComponentTreeRenderReason | undefined
  if (context.renderReasonsLevel !== 'off' && !context.reasonsTruncated) {
    if (context.now() >= context.reasonBudgetDeadline) {
      context.reasonsTruncated = true
    } else {
      reason = analyzeRenderReason(fiber, phase, parentRendered, context.renderReasonsLevel)
    }
  }

  context.renders.push({
    id,
    parentId,
    component,
    tag,
    phase,
    ...(startTime !== undefined && { startTime }),
    duration,
    selfDuration: duration,
    baseDuration: toNs(fiber.selfBaseDuration ?? 0),
    ...(reason !== undefined && { reason }),
  })

  return { nextParentId: id, nextParentRendered: true }
}

/**
 * Attribute each recorded render's `selfDuration` by subtracting only the inclusive `duration` of
 * its direct recorded children (`child.parentId === render.id`) in the same commit. Because
 * `parentId` skips non-recorded fibers (host elements, fragments, providers, SDK wrappers, and
 * skipped/memoized components), host work stays with its parent, stale children are never
 * subtracted, and each recorded descendant is subtracted exactly once from its nearest recorded
 * ancestor.
 */
function computeSelfDurations(renders: ComponentTreeRender[]) {
  const childrenDurations = new Array<number>(renders.length).fill(0)
  for (const render of renders) {
    if (render.parentId >= 0) {
      childrenDurations[render.parentId] += render.duration
    }
  }
  for (let i = 0; i < renders.length; i++) {
    renders[i].selfDuration = Math.max(0, renders[i].duration - childrenDurations[i]) as ServerDuration
  }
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
