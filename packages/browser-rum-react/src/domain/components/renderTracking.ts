import { globalObject } from '@datadog/js-core/util'
import { relativeNow } from '@datadog/js-core/time'
import type { RelativeTime } from '@datadog/js-core/time'
import { getStamp, getStampId, isLibraryStamp } from './componentPath'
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
  // Page-wide sequence number, referenced by resources and errors (`_dd.react.a.k`).
  id: number
  time: RelativeTime
  // App components, and design system components (stamped as library) apart.
  components: Map<string, ComponentStats>
  libraries: Map<string, ComponentStats>
  // Library renders by the nearest app component above them, then by library component.
  owned: Map<string, Map<string, number>>
  contexts: Map<string, number>
  // Components whose own state changed: where the commit's update started.
  origin: Set<string>
  trigger: CommitTrigger | undefined
  interactionTimeStamps: readonly number[] | undefined
  // The RUM click action created for the click that caused the commit, in the same task: the
  // click's ID and its rage-click clone's, one of which is emitted.
  actionIds: string[] | undefined
  // Render phase duration, profiling builds only.
  durationMs: number | undefined
  walkMs: number
  truncated: boolean
}

// Wire format (spec §5.1): `[renders, mounts, remounts, reasons, effectRuns, effectMs, selfMs,
// owned]`, with reasons counted in `REASONS` order and `owned` the library renders under the
// component, by library component ID. Effects and remounts aren't tracked yet.
export type ComponentRenderTuple = [
  number,
  number,
  number,
  number[],
  number,
  number,
  number | null,
  Record<string, number>?,
]

export interface RenderSummary {
  // Commits, renders of stamped components.
  k: number
  n: number
  c: Record<string, ComponentRenderTuple>
  // Library components: renders, reasons.
  l?: Record<string, [number, number[]]>
  // Renders caused by a context change, by context ID.
  ctx?: Record<string, number>
  // Time spent walking commits: total, max (ms).
  w: [number, number]
}

// Wire format of one commit on a view's timeline.
export interface CommitEntry {
  i: number
  // When the commit was observed, in ms from the view start; render duration (profiling builds).
  t: number
  d?: number
  n: number
  // Top app components: renders, reasons in `REASONS` order, library renders under them.
  c: Record<string, [number, number[], Record<string, number>?]>
  // Top library components: renders.
  l?: Record<string, number>
  o?: string[]
  // Contexts whose value changed or was recreated.
  ctx?: string[]
  g?: CommitTrigger
  // RUM action IDs of the click that caused the commit.
  a?: string[]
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
const MAX_LIBRARY_COMPONENTS_PER_SUMMARY = 15
const MAX_ORIGINS_PER_COMMIT = 5
const RECORD_RETENTION = 5 * 60 * 1000

let commits: CommitRecord[] = []
let isTracking = false
let commitSequence = 0
// The latest commit that rendered each component, by component ID.
const lastCommitIds = new Map<string, number>()
let findLatestClickActionIds: ((startTime: RelativeTime) => string[]) | undefined
const CLICK_TRIGGERS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend']

export function setActionLookup(lookup: (startTime: RelativeTime) => string[]) {
  findLatestClickActionIds = lookup
}

// The commit whose render the component's running code comes from: its latest committed render.
// Closures kept from older renders (timers, subscriptions) get a later commit than their own.
export function getLastCommitId(componentId: string) {
  return lastCommitIds.get(componentId)
}

// Returns whether this page load is sampled for render tracking.
export function startRenderTracking(sampleRate: number): boolean {
  const devtools = (globalObject as { $dd_rc?: { v: number; devtools?: DevtoolsRuntime } }).$dd_rc?.devtools
  if (isTracking) {
    return true
  }
  if (!devtools || Math.random() * 100 >= sampleRate) {
    return false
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
  return true
}

export function stopRenderTracking() {
  isTracking = false
  commits = []
  commitSequence = 0
  lastCommitIds.clear()
  findLatestClickActionIds = undefined
  stopTriggerTracking()
}

function recordCommit(hostRoot: Fiber) {
  const start = performance.now()
  const time = relativeNow()
  const { trigger, interactionTimeStamps } = getCommitTrigger(time) ?? {}
  commitSequence += 1
  const record: CommitRecord = {
    id: commitSequence,
    time,
    components: new Map(),
    libraries: new Map(),
    owned: new Map(),
    contexts: new Map(),
    origin: new Set(),
    trigger,
    interactionTimeStamps,
    // RUM creates the click's action in its own listener, before React handles the click.
    actionIds:
      trigger?.q === 'exact' && CLICK_TRIGGERS.includes(trigger.e) ? findLatestClickActionIds?.(time) : undefined,
    durationMs: hostRoot.actualDuration,
    walkMs: 0,
    truncated: false,
  }

  // Each entry carries the nearest stamped app component above the fiber.
  const stack: Array<[Fiber, string | undefined]> = hostRoot.child ? [[hostRoot.child, undefined]] : []
  let visited = 0
  while (stack.length && visited < MAX_FIBERS_PER_COMMIT) {
    const [fiber, owner] = stack.pop()!
    visited += 1
    if (fiber.sibling) {
      stack.push([fiber.sibling, owner])
    }
    const stamp = COMPOSITE_TAGS.has(fiber.tag) ? getStamp(fiber.type) : undefined
    const isLibrary = !!stamp && isLibraryStamp(stamp)
    // eslint-disable-next-line no-bitwise -- fiber flags are a bit field
    if (stamp && (fiber.flags & PERFORMED_WORK) !== 0) {
      recordRender(record, stamp.id, fiber, isLibrary ? { owner } : undefined)
    }
    // An unchanged child pointer means the whole subtree bailed out, as React DevTools assumes.
    if (fiber.child && fiber.child !== fiber.alternate?.child) {
      stack.push([fiber.child, stamp && !isLibrary ? stamp.id : owner])
    }
  }

  record.truncated = stack.length > 0
  record.walkMs = performance.now() - start
  if (record.components.size > 0 || record.libraries.size > 0) {
    commits.push(record)
    const oldest = (record.time - RECORD_RETENTION) as RelativeTime
    while (commits.length && commits[0].time < oldest) {
      commits.shift()
    }
  }
}

function recordRender(record: CommitRecord, id: string, fiber: Fiber, library: { owner: string | undefined } | undefined) {
  const byId = library ? record.libraries : record.components
  const stats = byId.get(id) ?? { renders: 0, reasons: REASONS.map(() => 0), selfMs: undefined }
  stats.renders += 1
  const reason = getRenderReason(fiber, record)
  stats.reasons[REASONS.indexOf(reason)] += 1
  if (reason === 'state') {
    record.origin.add(id)
  }
  if (typeof fiber.actualDuration === 'number') {
    stats.selfMs = (stats.selfMs ?? 0) + getSelfDuration(fiber)
  }
  byId.set(id, stats)
  lastCommitIds.set(id, record.id)
  if (library?.owner) {
    const owned = record.owned.get(library.owner) ?? new Map<string, number>()
    owned.set(id, (owned.get(id) ?? 0) + 1)
    record.owned.set(library.owner, owned)
  }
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
  const libraryTotals = new Map<string, ComponentStats>()
  const ownedTotals = new Map<string, Map<string, number>>()
  const contexts = new Map<string, number>()
  let walkTotal = 0
  let walkMax = 0
  for (const commit of inRange) {
    walkTotal += commit.walkMs
    walkMax = Math.max(walkMax, commit.walkMs)
    addStats(totals, commit.components)
    addStats(libraryTotals, commit.libraries)
    commit.owned.forEach((owned, ownerId) => {
      const total = ownedTotals.get(ownerId) ?? new Map<string, number>()
      owned.forEach((count, id) => total.set(id, (total.get(id) ?? 0) + count))
      ownedTotals.set(ownerId, total)
    })
    commit.contexts.forEach((count, id) => contexts.set(id, (contexts.get(id) ?? 0) + count))
  }

  let renders = 0
  totals.forEach((stats) => (renders += stats.renders))
  libraryTotals.forEach((stats) => (renders += stats.renders))
  const summary: RenderSummary = {
    k: inRange.length,
    n: renders,
    c: Object.fromEntries(
      getTop(totals, MAX_COMPONENTS_PER_SUMMARY).map(([id, stats]) => {
        const tuple: ComponentRenderTuple = [
          stats.renders,
          stats.reasons[0],
          0,
          stats.reasons,
          0,
          0,
          stats.selfMs === undefined ? null : round(stats.selfMs),
        ]
        const owned = ownedTotals.get(id)
        if (owned) {
          tuple.push(Object.fromEntries(owned))
        }
        return [id, tuple]
      })
    ),
    w: [round(walkTotal), round(walkMax)],
  }
  if (libraryTotals.size) {
    summary.l = Object.fromEntries(
      getTop(libraryTotals, MAX_LIBRARY_COMPONENTS_PER_SUMMARY).map(([id, stats]) => [id, [stats.renders, stats.reasons]])
    )
  }
  if (contexts.size) {
    summary.ctx = Object.fromEntries(contexts)
  }
  return summary
}

function addStats(totals: Map<string, ComponentStats>, stats: Map<string, ComponentStats>) {
  stats.forEach((entry, id) => {
    const total = totals.get(id) ?? { renders: 0, reasons: REASONS.map(() => 0), selfMs: undefined }
    total.renders += entry.renders
    entry.reasons.forEach((count, index) => (total.reasons[index] += count))
    if (entry.selfMs !== undefined) {
      total.selfMs = (total.selfMs ?? 0) + entry.selfMs
    }
    totals.set(id, total)
  })
}

function getTop(stats: Map<string, ComponentStats>, count: number) {
  return Array.from(stats.entries())
    .sort((a, b) => b[1].renders - a[1].renders)
    .slice(0, count)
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

// The commits caused by the interaction whose events include one dispatched at `eventTimeStamp`:
// those in its event tasks, and later ones up to `paintTime`. A navigation's are in the next view.
export function getInteractionCommitIds(eventTimeStamp: RelativeTime, paintTime: RelativeTime): number[] | undefined {
  if (!isTracking) {
    return
  }
  return commits
    .filter(
      ({ trigger, time, interactionTimeStamps }) =>
        interactionTimeStamps?.includes(eventTimeStamp) && (trigger?.q === 'exact' || time <= paintTime)
    )
    .map(({ id }) => id)
}

function getCommitsInRange(start: RelativeTime, end: RelativeTime) {
  return commits.filter((commit) => commit.time >= start && commit.time <= end)
}

function countRenders(commit: CommitRecord) {
  let renders = 0
  commit.components.forEach((stats) => (renders += stats.renders))
  commit.libraries.forEach((stats) => (renders += stats.renders))
  return renders
}

function toCommitEntry(commit: CommitRecord, start: RelativeTime): CommitEntry {
  const entry: CommitEntry = {
    i: commit.id,
    t: Math.round((commit.time - start) * 10) / 10,
    n: countRenders(commit),
    c: Object.fromEntries(
      getTop(commit.components, MAX_COMPONENTS_PER_COMMIT).map(([id, stats]) => {
        const owned = commit.owned.get(id)
        return [id, owned ? [stats.renders, stats.reasons, Object.fromEntries(owned)] : [stats.renders, stats.reasons]]
      })
    ),
    w: round(commit.walkMs),
  }
  if (commit.libraries.size) {
    entry.l = Object.fromEntries(
      getTop(commit.libraries, MAX_COMPONENTS_PER_COMMIT).map(([id, stats]) => [id, stats.renders])
    )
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
  if (commit.actionIds?.length) {
    entry.a = commit.actionIds
  }
  if (commit.truncated) {
    entry.x = 1
  }
  return entry
}
