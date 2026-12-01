import { globalObject } from '@datadog/js-core/util'
import { relativeNow } from '@datadog/js-core/time'
import type { RelativeTime } from '@datadog/js-core/time'
import { getStampId } from './componentPath'
import { isSupportedReactVersion, reportUnsupportedReact } from './reactVersion'
import type { CommitTrigger } from './renderTriggers'
import { getCommitTrigger, startTriggerTracking, stopTriggerTracking } from './renderTriggers'

/**
 * Render signals from React commits (spec §3.3, tier T1), in sampled page loads only. The build
 * plugins' runtime subscribes to commits through the DevTools global hook; each commit walks the
 * updated subtrees and counts the renders of stamped components, with a reason for each.
 *
 * React internals used here: fiber `tag`, `type`, `child`, `sibling`, `alternate`, `flags`
 * (`PerformedWork`), `memoizedProps`, `memoizedState` (hook list entries with a `queue`),
 * `dependencies.firstContext`, and `actualDuration` in profiling builds. They are the same in
 * React 18 and 19.
 */

interface Fiber {
  tag: number
  type: unknown
  flags: number
  child: Fiber | null
  sibling: Fiber | null
  alternate: Fiber | null
  memoizedProps: unknown
  memoizedState: unknown
  dependencies?: { firstContext?: ContextDependency | null } | null
  actualDuration?: number
}

interface ContextDependency {
  context: unknown
  memoizedValue: unknown
  next: ContextDependency | null
}

interface HookState {
  memoizedState: unknown
  queue: unknown
  next: HookState | null
}

interface DevtoolsRuntime {
  renderers: Array<{ id: number; version?: string }>
  onCommit: (listener: (root: { current: Fiber }, rendererId: number) => void) => void
}

export const REASONS = ['mount', 'props', 'state', 'context', 'parent', 'unstable'] as const
export type RenderReason = (typeof REASONS)[number]

interface ComponentStats {
  renders: number
  reasons: number[]
  selfMs: number | undefined
}

interface CommitRecord {
  time: RelativeTime
  components: Map<string, ComponentStats>
  contexts: Map<string, number>
  // Components whose own state changed: where the commit's update started.
  origin: Set<string>
  trigger: CommitTrigger | undefined
  // Render phase duration, profiling builds only.
  durationMs: number | undefined
  walkMs: number
  truncated: boolean
}

// Wire format (spec §5.1): `[renders, mounts, remounts, reasons, effectRuns, effectMs, selfMs]`,
// with reasons counted in `REASONS` order. Effects and remounts aren't tracked yet.
export type ComponentRenderTuple = [number, number, number, number[], number, number, number | null]

export interface RenderSummary {
  // Commits, renders of stamped components.
  k: number
  n: number
  c: Record<string, ComponentRenderTuple>
  // Renders caused by a context change, by context ID.
  ctx?: Record<string, number>
  // Time spent walking commits: total, max (ms).
  w: [number, number]
}

// Wire format of one commit on a view's timeline.
export interface CommitEntry {
  // When the commit was observed, in ms from the view start; render duration (profiling builds).
  t: number
  d?: number
  n: number
  // Top components: renders, reasons in `REASONS` order.
  c: Record<string, [number, number[]]>
  o?: string[]
  // Contexts whose value changed or was recreated.
  ctx?: string[]
  g?: CommitTrigger
  w: number
  x?: 1
}

export interface CommitTimeline {
  commits: CommitEntry[]
  dropped: number
}

const COMPOSITE_TAGS = new Set([0, 1, 11, 14, 15])
const CLASS_COMPONENT_TAG = 1
const PERFORMED_WORK = 1
const MAX_FIBERS_PER_COMMIT = 5000
const MAX_COMPONENTS_PER_SUMMARY = 30
const MAX_COMMITS_PER_VIEW = 50
const MAX_COMPONENTS_PER_COMMIT = 5
const MAX_ORIGINS_PER_COMMIT = 5
const RECORD_RETENTION = 5 * 60 * 1000

let commits: CommitRecord[] = []
let isTracking = false

export function startRenderTracking(sampleRate: number) {
  const devtools = (globalObject as { $dd_rc?: { v: number; devtools?: DevtoolsRuntime } }).$dd_rc?.devtools
  if (isTracking || !devtools || Math.random() * 100 >= sampleRate) {
    return
  }
  isTracking = true
  startTriggerTracking()
  devtools.onCommit((root, rendererId) => {
    const renderer = devtools.renderers.find((candidate) => candidate.id === rendererId)
    // Fail closed on React versions the walk wasn't checked against.
    if (!isSupportedReactVersion(renderer?.version)) {
      reportUnsupportedReact([renderer?.version])
      return
    }
    recordCommit(root.current)
  })
}

export function stopRenderTracking() {
  isTracking = false
  commits = []
  stopTriggerTracking()
}

function recordCommit(hostRoot: Fiber) {
  const start = performance.now()
  const time = relativeNow()
  const record: CommitRecord = {
    time,
    components: new Map(),
    contexts: new Map(),
    origin: new Set(),
    trigger: getCommitTrigger(time),
    durationMs: hostRoot.actualDuration,
    walkMs: 0,
    truncated: false,
  }

  const stack: Fiber[] = hostRoot.child ? [hostRoot.child] : []
  let visited = 0
  while (stack.length && visited < MAX_FIBERS_PER_COMMIT) {
    const fiber = stack.pop()!
    visited += 1
    if (fiber.sibling) {
      stack.push(fiber.sibling)
    }
    // eslint-disable-next-line no-bitwise -- fiber flags are a bit field
    if (COMPOSITE_TAGS.has(fiber.tag) && (fiber.flags & PERFORMED_WORK) !== 0) {
      const id = getStampId(fiber.type)
      if (id) {
        recordRender(record, id, fiber)
      }
    }
    // An unchanged child pointer means the whole subtree bailed out, as React DevTools assumes.
    if (fiber.child && fiber.child !== fiber.alternate?.child) {
      stack.push(fiber.child)
    }
  }

  record.truncated = stack.length > 0
  record.walkMs = performance.now() - start
  if (record.components.size > 0) {
    commits.push(record)
    const oldest = (record.time - RECORD_RETENTION) as RelativeTime
    while (commits.length && commits[0].time < oldest) {
      commits.shift()
    }
  }
}

function recordRender(record: CommitRecord, id: string, fiber: Fiber) {
  const stats = record.components.get(id) ?? { renders: 0, reasons: REASONS.map(() => 0), selfMs: undefined }
  stats.renders += 1
  const reason = getRenderReason(fiber, record)
  stats.reasons[REASONS.indexOf(reason)] += 1
  if (reason === 'state') {
    record.origin.add(id)
  }
  if (typeof fiber.actualDuration === 'number') {
    stats.selfMs = (stats.selfMs ?? 0) + getSelfDuration(fiber)
  }
  record.components.set(id, stats)
}

function getRenderReason(fiber: Fiber, record: CommitRecord): RenderReason {
  const previous = fiber.alternate
  if (!previous) {
    return 'mount'
  }
  if (
    fiber.tag === CLASS_COMPONENT_TAG
      ? fiber.memoizedState !== previous.memoizedState
      : hasStateChanged(fiber, previous)
  ) {
    return 'state'
  }
  const contexts = getChangedContexts(fiber, previous)
  for (const contextId of contexts.changed.concat(contexts.recreated)) {
    record.contexts.set(contextId, (record.contexts.get(contextId) ?? 0) + 1)
  }
  if (contexts.changed.length) {
    return 'context'
  }
  const propsReason =
    fiber.memoizedProps !== previous.memoizedProps
      ? getPropsReason(fiber.memoizedProps, previous.memoizedProps)
      : undefined
  if (propsReason === 'props') {
    return 'props'
  }
  // A context value or props recreated with the same contents: the render was avoidable.
  if (contexts.recreated.length || propsReason === 'unstable') {
    return 'unstable'
  }
  return 'parent'
}

// useState, useReducer and useSyncExternalStore entries have a `queue`; effects and memos don't.
function hasStateChanged(fiber: Fiber, previous: Fiber) {
  let next = fiber.memoizedState as HookState | null
  let prev = previous.memoizedState as HookState | null
  while (next && prev) {
    if (next.queue && !Object.is(next.memoizedState, prev.memoizedState)) {
      return true
    }
    next = next.next
    prev = prev.next
  }
  return false
}

// Contexts whose value changed, and contexts whose value is a new object with the same entries.
function getChangedContexts(fiber: Fiber, previous: Fiber) {
  const changed: string[] = []
  const recreated: string[] = []
  let next = fiber.dependencies?.firstContext
  let prev = previous.dependencies?.firstContext
  while (next && prev) {
    if (!Object.is(next.memoizedValue, prev.memoizedValue)) {
      const contextId = getStampId(next.context) ?? '?'
      const isSameShape =
        isRecord(next.memoizedValue) &&
        isRecord(prev.memoizedValue) &&
        isShallowEqual(next.memoizedValue, prev.memoizedValue)
      ;(isSameShape ? recreated : changed).push(contextId)
    }
    next = next.next
    prev = prev.next
  }
  return { changed, recreated }
}

// `unstable`: some props changed, each one a new function, or a new object or array with the
// same entries. A memoized child re-renders for nothing. No changed prop at all is `parent`.
function getPropsReason(nextProps: unknown, prevProps: unknown): RenderReason {
  if (!isRecord(nextProps) || !isRecord(prevProps)) {
    return 'props'
  }
  let reason: RenderReason = 'parent'
  for (const key of new Set(Object.keys(nextProps).concat(Object.keys(prevProps)))) {
    const next = nextProps[key]
    const prev = prevProps[key]
    if (Object.is(next, prev)) {
      continue
    }
    const isSameFunction = typeof next === 'function' && typeof prev === 'function'
    const isSameShape = isRecord(next) && isRecord(prev) && key !== 'children' && isShallowEqual(next, prev)
    if (!isSameFunction && !isSameShape) {
      return 'props'
    }
    reason = 'unstable'
  }
  return reason
}

function getSelfDuration(fiber: Fiber) {
  let self = fiber.actualDuration ?? 0
  for (let child = fiber.child; child; child = child.sibling) {
    self -= child.actualDuration ?? 0
  }
  return Math.max(self, 0)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isShallowEqual(a: Record<string, unknown>, b: Record<string, unknown>) {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]))
}

// Renders of the commits in [start, end], most rendered components first. Commits caused for
// sure by one of `excludedTriggers` are left out.
export function getRenderSummary(
  start: RelativeTime,
  end: RelativeTime,
  excludedTriggers: string[] = []
): RenderSummary | undefined {
  const inRange = getCommitsInRange(start, end).filter(
    ({ trigger }) => trigger?.q !== 'exact' || !excludedTriggers.includes(trigger.e)
  )
  if (inRange.length === 0) {
    return
  }
  const totals = new Map<string, ComponentStats>()
  const contexts = new Map<string, number>()
  let walkTotal = 0
  let walkMax = 0
  for (const commit of inRange) {
    walkTotal += commit.walkMs
    walkMax = Math.max(walkMax, commit.walkMs)
    commit.components.forEach((stats, id) => {
      const total = totals.get(id) ?? { renders: 0, reasons: REASONS.map(() => 0), selfMs: undefined }
      total.renders += stats.renders
      stats.reasons.forEach((count, index) => (total.reasons[index] += count))
      if (stats.selfMs !== undefined) {
        total.selfMs = (total.selfMs ?? 0) + stats.selfMs
      }
      totals.set(id, total)
    })
    commit.contexts.forEach((count, id) => contexts.set(id, (contexts.get(id) ?? 0) + count))
  }

  let renders = 0
  totals.forEach((stats) => (renders += stats.renders))
  const top = Array.from(totals.entries())
    .sort((a, b) => b[1].renders - a[1].renders)
    .slice(0, MAX_COMPONENTS_PER_SUMMARY)
  const summary: RenderSummary = {
    k: inRange.length,
    n: renders,
    c: Object.fromEntries(
      top.map(([id, stats]) => [
        id,
        [
          stats.renders,
          stats.reasons[0],
          0,
          stats.reasons,
          0,
          0,
          stats.selfMs === undefined ? null : round(stats.selfMs),
        ] as ComponentRenderTuple,
      ])
    ),
    w: [round(walkTotal), round(walkMax)],
  }
  if (contexts.size) {
    summary.ctx = Object.fromEntries(contexts)
  }
  return summary
}

function round(ms: number) {
  return Math.round(ms * 100) / 100
}

// The commits in [start, end], oldest first, with times relative to `start`. Past the cap, the
// commits with the most renders are kept.
export function getCommitTimeline(start: RelativeTime, end: RelativeTime): CommitTimeline | undefined {
  const inRange = getCommitsInRange(start, end)
  if (inRange.length === 0) {
    return
  }
  const kept =
    inRange.length > MAX_COMMITS_PER_VIEW
      ? inRange
          .slice()
          .sort((a, b) => countRenders(b) - countRenders(a))
          .slice(0, MAX_COMMITS_PER_VIEW)
          .sort((a, b) => a.time - b.time)
      : inRange
  return { commits: kept.map((commit) => toCommitEntry(commit, start)), dropped: inRange.length - kept.length }
}

function getCommitsInRange(start: RelativeTime, end: RelativeTime) {
  return commits.filter((commit) => commit.time >= start && commit.time <= end)
}

function countRenders(commit: CommitRecord) {
  let renders = 0
  commit.components.forEach((stats) => (renders += stats.renders))
  return renders
}

function toCommitEntry(commit: CommitRecord, start: RelativeTime): CommitEntry {
  const top = Array.from(commit.components.entries())
    .sort((a, b) => b[1].renders - a[1].renders)
    .slice(0, MAX_COMPONENTS_PER_COMMIT)
  const entry: CommitEntry = {
    t: Math.round((commit.time - start) * 10) / 10,
    n: countRenders(commit),
    c: Object.fromEntries(top.map(([id, stats]) => [id, [stats.renders, stats.reasons]])),
    w: round(commit.walkMs),
  }
  if (commit.durationMs !== undefined) {
    entry.d = round(commit.durationMs)
  }
  if (commit.origin.size) {
    entry.o = Array.from(commit.origin).slice(0, MAX_ORIGINS_PER_COMMIT)
  }
  if (commit.contexts.size) {
    entry.ctx = Array.from(commit.contexts.keys())
  }
  if (commit.trigger) {
    entry.g = commit.trigger
  }
  if (commit.truncated) {
    entry.x = 1
  }
  return entry
}
