import { globalObject } from '@datadog/js-core/util'
import { relativeNow } from '@datadog/js-core/time'
import type { RelativeTime } from '@datadog/js-core/time'
import { getStamp, getStampId, isLibraryStamp } from './componentPath'
import { isSupportedReactVersion, reportUnsupportedReact } from './reactVersion'
import type { CommitTrigger } from './renderTriggers'
import type { ReactTargetDescription } from './describeReactElement'
import { getCommitTrigger, startTriggerTracking, stopTriggerTracking } from './renderTriggers'
import type { RunsAndMs } from './commitSignals'
import { addRuns, stopCommitSignals, takeCommitSignals, takePassiveEffects } from './commitSignals'

/**
 * Render signals from React commits (spec §3.3, tier T1), in sampled page loads only. The build
 * plugins' runtime subscribes to commits through the DevTools global hook; each commit walks the
 * updated subtrees and counts the renders of stamped components, with a reason for each.
 *
 * React internals used here: fiber `tag`, `type`, `child`, `sibling`, `return`, `alternate`,
 * `flags` (`PerformedWork`, `ChildDeletion`), `deletions`, `memoizedProps`, `memoizedState` (hook
 * list entries with a `queue`), `dependencies.firstContext`; in profiling builds, `actualDuration`
 * and the root's `memoizedUpdaters`. They are the same in React 18 and 19.
 *
 * Body and effect times come from the render prologues (`commitSignals.ts`), at `performance.now()`
 * resolution (0.1 ms in Chrome without cross-origin isolation): single values read mostly 0.
 */

interface Fiber {
  tag: number
  type: unknown
  flags: number
  child: Fiber | null
  sibling: Fiber | null
  alternate: Fiber | null
  return?: Fiber | null
  // Children removed in this commit, set on their parent with `ChildDeletion`. React detaches
  // their subtrees once the commit's passive effects ran, after `onCommitFiberRoot`.
  deletions?: Fiber[] | null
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

interface FiberRoot {
  current: Fiber
  // The fibers that scheduled the committed update (`enableUpdaterTracking`: profiling builds with
  // a DevTools hook). React clears it right after `onCommitFiberRoot`.
  memoizedUpdaters?: Set<Fiber>
}

interface DevtoolsRuntime {
  renderers: Array<{ id: number; version?: string }>
  onCommit: (listener: (root: FiberRoot, rendererId: number) => void) => void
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
  // Where the commit's update started: the components that scheduled it when React tracks
  // updaters (`originIsExact`), else the components whose own state changed.
  origin: Set<string>
  originIsExact: boolean
  trigger: CommitTrigger | undefined
  interactionTimeStamps: readonly number[] | undefined
  // The RUM click action created for the click that caused the commit, in the same task: the
  // click's ID and its rage-click clone's, one of which is emitted.
  actionIds: string[] | undefined
  // Instances of stamped components, library ones included: new fibers, fibers in deleted
  // subtrees, and both under the same parent component (remounts).
  mounted: Map<string, number>
  unmounted: Map<string, number>
  remounted: Map<string, number>
  // The most live instances during the commit, for the components it mounted or unmounted.
  peakInstances: Map<string, number>
  // Render prologue signals, when the runtime records them. Passive effects are added when the
  // next take sees them.
  signals: RecordedSignals | undefined
  // Render phase duration, profiling builds only.
  durationMs: number | undefined
  walkMs: number
  truncated: boolean
}

interface RecordedSignals {
  bodies: Map<string, RunsAndMs>
  passiveEffects: Map<string, RunsAndMs>
  layoutEffects: Map<string, RunsAndMs>
  renderMs: number | undefined
}

// Set on app tuples (`c`) and library entries (`l`), each key only when non-zero. App tuples carry
// remounts and passive effects in their own slots; library entries carry them here.
export interface ComponentExtras {
  // Unmounted instances.
  u?: number
  rm?: number
  // Passive (`useEffect`) and layout (`useLayoutEffect`, class lifecycles) effect runs and ms.
  e?: RunsAndMs
  le?: RunsAndMs
  // Body runs and ms from the render prologues (T1, approximate).
  b?: RunsAndMs
}

// Wire format (spec §5.1): `[renders, mounts, remounts, reasons, effectRuns, effectMs, selfMs,
// owned, extras]`, reasons in `REASONS` order. Effects are passive ones; `owned` holds the library
// renders under the component, by library component ID, `null` when extras follow without it.
export type ComponentRenderTuple = [
  number,
  number,
  number,
  number[],
  number,
  number,
  number | null,
  (Record<string, number> | null)?,
  ComponentExtras?,
]

// Effect runs and ms of a summary or a commit: passive runs, ms, layout runs, ms.
export type EffectTotals = [number, number, number, number]

export interface RenderSummary {
  // Commits, renders of stamped components.
  k: number
  n: number
  c: Record<string, ComponentRenderTuple>
  // Library components: renders, reasons, extras.
  l?: Record<string, [number, number[], ComponentExtras?]>
  // Renders caused by a context change, by context ID.
  ctx?: Record<string, number>
  // Unmounts and remounts of stamped components, library ones included.
  u?: number
  rm?: number
  // Set when the runtime records prologue signals: effect totals, and body runs and ms.
  e?: EffectTotals
  b?: RunsAndMs
  // Time spent walking commits: total, max (ms).
  w: [number, number]
}

// Wire format of one commit on a view's timeline.
export interface CommitEntry {
  i: number
  // When the commit was observed, in ms from the view start; render duration (profiling builds).
  t: number
  d?: number
  // Render duration from the first body start to the last body end (T1, approximate).
  ad?: number
  n: number
  // Top app components: renders, reasons in `REASONS` order, library renders under them.
  c: Record<string, [number, number[], Record<string, number>?]>
  // Top library components: renders.
  l?: Record<string, number>
  o?: string[]
  // Set when `o` holds the components that scheduled the update, which React tracks in profiling
  // builds; else `o` holds the components whose state changed.
  oq?: 'exact'
  // Contexts whose value changed or was recreated.
  ctx?: string[]
  // Unmounted instances, and the top remounted components.
  u?: number
  rm?: Record<string, number>
  e?: EffectTotals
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

// The commits of one interaction (`interactionTimeStamps`) with an exact trigger: the first
// commit's trigger type and target, commit IDs, renders.
export interface InteractionEntry {
  e: string
  t?: ReactTargetDescription
  k: number[]
  n: number
}

export interface InteractionGroups {
  interactions: InteractionEntry[]
  dropped: number
}

// Components mounted during a view, by ID: the most instances live at once during it.
export interface MountedComponents {
  components: Record<string, number>
  dropped: number
}

const COMPOSITE_TAGS = new Set([0, 1, 11, 14, 15])
const CLASS_COMPONENT_TAG = 1
const PERFORMED_WORK = 1
const CHILD_DELETION = 16
const MAX_FIBERS_PER_COMMIT = 5000
const MAX_DELETED_FIBERS_PER_COMMIT = 5000
const MAX_UPDATER_DEPTH = 100
const MAX_COMPONENTS_PER_SUMMARY = 30
// After the most rendered ones, the components with the most effect and body time.
const MAX_COSTLY_COMPONENTS_PER_SUMMARY = 10
const MAX_COMMITS_PER_VIEW = 50
const MAX_COMPONENTS_PER_COMMIT = 5
const MAX_LIBRARY_COMPONENTS_PER_SUMMARY = 15
const MAX_ORIGINS_PER_COMMIT = 5
const MAX_INTERACTIONS_PER_VIEW = 20
const MAX_MOUNTED_COMPONENTS_PER_VIEW = 200
const RECORD_RETENTION = 5 * 60 * 1000

let commits: CommitRecord[] = []
let isTracking = false
let commitSequence = 0
// The latest commit that rendered each component, by component ID.
const lastCommitIds = new Map<string, number>()
// Live instances of each stamped component: mounts minus unmounts since tracking started.
const liveInstances = new Map<string, number>()
// Stamped components seen with the library flag, for the signals, which carry only IDs.
const libraryIds = new Set<string>()
let findLatestClickActionIds: ((startTime: RelativeTime) => string[]) | undefined
const CLICK_TRIGGERS = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'touchstart',
  'touchend',
]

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
    recordCommit(root)
  })
  return true
}

export function stopRenderTracking() {
  isTracking = false
  commits = []
  commitSequence = 0
  lastCommitIds.clear()
  liveInstances.clear()
  libraryIds.clear()
  findLatestClickActionIds = undefined
  stopTriggerTracking()
  stopCommitSignals()
}

// Each walk entry carries the nearest stamped app component above the fiber.
type WalkEntry = [Fiber, string | undefined]

function recordCommit(root: FiberRoot) {
  const start = performance.now()
  const hostRoot = root.current
  const signals = takeCommitSignals()
  if (signals) {
    addPassiveEffects(signals.passiveEffects)
  }
  const time = relativeNow()
  const { trigger, interactionTimeStamps } = getCommitTrigger(time) ?? {}
  const updaters = getUpdaterIds(root)
  commitSequence += 1
  const record: CommitRecord = {
    id: commitSequence,
    time,
    components: new Map(),
    libraries: new Map(),
    owned: new Map(),
    contexts: new Map(),
    origin: updaters ?? new Set(),
    originIsExact: !!updaters,
    trigger,
    interactionTimeStamps,
    // RUM creates the click's action in its own listener, before React handles the click.
    actionIds:
      trigger?.q === 'exact' && CLICK_TRIGGERS.includes(trigger.e) ? findLatestClickActionIds?.(time) : undefined,
    mounted: new Map(),
    unmounted: new Map(),
    remounted: new Map(),
    peakInstances: new Map(),
    signals: signals && { passiveEffects: new Map(), ...signals.commit },
    durationMs: hostRoot.actualDuration,
    walkMs: 0,
    truncated: false,
  }
  // Instances by parent component and component, as `<parent ID>><component ID>`.
  const mountsByParent = new Map<string, number>()
  const unmountsByParent = new Map<string, number>()
  let deletedBudget = MAX_DELETED_FIBERS_PER_COMMIT

  // Only a fiber whose children were reconciled in this commit has its own deletions: a fiber that
  // bailed out keeps the ones of the commit that last rendered it.
  const recordDeletions = (fiber: Fiber, owner: string | undefined) => {
    // eslint-disable-next-line no-bitwise -- fiber flags are a bit field
    if ((fiber.flags & CHILD_DELETION) !== 0 && fiber.deletions && fiber.child !== fiber.alternate?.child) {
      for (const deleted of fiber.deletions) {
        deletedBudget = recordUnmounts(record, deleted, owner, unmountsByParent, deletedBudget)
      }
    }
  }

  recordDeletions(hostRoot, undefined)
  const stack: WalkEntry[] = hostRoot.child ? [[hostRoot.child, undefined]] : []
  let visited = 0
  while (stack.length && visited < MAX_FIBERS_PER_COMMIT) {
    const [fiber, owner] = stack.pop()!
    visited += 1
    if (fiber.sibling) {
      stack.push([fiber.sibling, owner])
    }
    const stamp = COMPOSITE_TAGS.has(fiber.tag) ? getStamp(fiber.type) : undefined
    const isLibrary = !!stamp && isLibraryStamp(stamp)
    if (stamp) {
      if (isLibrary) {
        libraryIds.add(stamp.id)
      }
      // eslint-disable-next-line no-bitwise -- fiber flags are a bit field
      if ((fiber.flags & PERFORMED_WORK) !== 0) {
        recordRender(record, stamp.id, fiber, isLibrary ? { owner } : undefined)
      }
      if (!fiber.alternate) {
        increment(record.mounted, stamp.id)
        increment(mountsByParent, `${owner ?? ''}>${stamp.id}`)
      }
    }
    const childOwner = stamp && !isLibrary ? stamp.id : owner
    recordDeletions(fiber, childOwner)
    // An unchanged child pointer means the whole subtree bailed out, as React DevTools assumes.
    if (fiber.child && fiber.child !== fiber.alternate?.child) {
      stack.push([fiber.child, childOwner])
    }
  }

  // An unmount and a mount of the same component under the same parent component: a key or an
  // element type changed above it.
  unmountsByParent.forEach((unmounts, key) => {
    const remounts = Math.min(unmounts, mountsByParent.get(key) ?? 0)
    if (remounts) {
      increment(record.remounted, key.slice(key.indexOf('>') + 1), remounts)
    }
  })
  updateLiveInstances(record)

  record.truncated = stack.length > 0 || deletedBudget < 0
  record.walkMs = performance.now() - start
  if (record.components.size || record.libraries.size || record.unmounted.size || record.signals?.bodies.size) {
    commits.push(record)
    const oldest = (record.time - RECORD_RETENTION) as RelativeTime
    while (commits.length && commits[0].time < oldest) {
      commits.shift()
    }
  }
}

// Counts the stamped components of a deleted subtree. Its root's `return` is already cut, and its
// `sibling` belongs to the live tree. Returns the remaining fiber budget, -1 once exhausted.
function recordUnmounts(
  record: CommitRecord,
  deleted: Fiber,
  owner: string | undefined,
  unmountsByParent: Map<string, number>,
  budget: number
) {
  const stack: WalkEntry[] = [[deleted, owner]]
  while (stack.length && budget > 0) {
    const [fiber, fiberOwner] = stack.pop()!
    budget -= 1
    if (fiber !== deleted && fiber.sibling) {
      stack.push([fiber.sibling, fiberOwner])
    }
    const stamp = COMPOSITE_TAGS.has(fiber.tag) ? getStamp(fiber.type) : undefined
    if (stamp) {
      increment(record.unmounted, stamp.id)
      increment(unmountsByParent, `${fiberOwner ?? ''}>${stamp.id}`)
    }
    if (fiber.child) {
      stack.push([fiber.child, stamp && !isLibraryStamp(stamp) ? stamp.id : fiberOwner])
    }
  }
  return stack.length ? -1 : budget
}

function updateLiveInstances(record: CommitRecord) {
  const update = (id: string) => {
    if (record.peakInstances.has(id)) {
      return
    }
    const before = liveInstances.get(id) ?? 0
    // Deletions commit before placements, so the count never exceeds both ends.
    const after = Math.max(0, before + (record.mounted.get(id) ?? 0) - (record.unmounted.get(id) ?? 0))
    liveInstances.set(id, after)
    record.peakInstances.set(id, Math.max(before, after))
  }
  record.mounted.forEach((_, id) => update(id))
  record.unmounted.forEach((_, id) => update(id))
}

// The stamped components that scheduled the commit's update, an unstamped one standing for its
// nearest stamped ancestor. Undefined when React doesn't track updaters.
function getUpdaterIds(root: FiberRoot) {
  const updaters = root.memoizedUpdaters
  if (!updaters || typeof updaters.forEach !== 'function' || updaters.size === 0) {
    return
  }
  const ids = new Set<string>()
  updaters.forEach((updater) => {
    let fiber: Fiber | null | undefined = updater
    for (let depth = 0; fiber && depth < MAX_UPDATER_DEPTH; depth += 1) {
      const stamp = COMPOSITE_TAGS.has(fiber.tag) ? getStamp(fiber.type) : undefined
      if (stamp) {
        ids.add(stamp.id)
        return
      }
      fiber = fiber.return
    }
  })
  return ids
}

// Passive effects run after the commit that scheduled them: the latest one when they're taken.
function addPassiveEffects(passiveEffects: Map<string, RunsAndMs>) {
  const latest = commits[commits.length - 1]
  if (!latest || passiveEffects.size === 0) {
    return
  }
  if (!latest.signals) {
    latest.signals = { bodies: new Map(), passiveEffects: new Map(), layoutEffects: new Map(), renderMs: undefined }
  }
  const totals = latest.signals.passiveEffects
  passiveEffects.forEach((runs, id) => addRuns(totals, id, runs))
}

// Assigns the passive effects run since the latest commit, before its signals are read.
function collectPassiveEffects() {
  const passiveEffects = isTracking ? takePassiveEffects() : undefined
  if (passiveEffects) {
    addPassiveEffects(passiveEffects)
  }
}

function recordRender(
  record: CommitRecord,
  id: string,
  fiber: Fiber,
  library: { owner: string | undefined } | undefined
) {
  const byId = library ? record.libraries : record.components
  const stats = byId.get(id) ?? { renders: 0, reasons: REASONS.map(() => 0), selfMs: undefined }
  stats.renders += 1
  const reason = getRenderReason(fiber, record)
  stats.reasons[REASONS.indexOf(reason)] += 1
  if (reason === 'state' && !record.originIsExact) {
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

function increment(counts: Map<string, number>, key: string, by = 1) {
  counts.set(key, (counts.get(key) ?? 0) + by)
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

interface ComponentTotals {
  stats: ComponentStats
  unmounts: number
  remounts: number
  passiveEffects: RunsAndMs
  layoutEffects: RunsAndMs
  bodies: RunsAndMs
}

// Renders of the commits in [start, end], most rendered components first, then the ones with the
// most effect and body time. Commits caused for sure by one of `excludedTriggers` are left out.
export function getRenderSummary(
  start: RelativeTime,
  end: RelativeTime,
  excludedTriggers: string[] = []
): RenderSummary | undefined {
  collectPassiveEffects()
  const inRange = getCommitsInRange(start, end).filter(
    ({ trigger }) => trigger?.q !== 'exact' || !excludedTriggers.includes(trigger.e)
  )
  if (inRange.length === 0) {
    return
  }
  const totals = new Map<string, ComponentTotals>()
  const ownedTotals = new Map<string, Map<string, number>>()
  const contexts = new Map<string, number>()
  let walkTotal = 0
  let walkMax = 0
  let hasSignals = false
  for (const commit of inRange) {
    walkTotal += commit.walkMs
    walkMax = Math.max(walkMax, commit.walkMs)
    commit.components.forEach((stats, id) => addStats(getTotals(totals, id).stats, stats))
    commit.libraries.forEach((stats, id) => addStats(getTotals(totals, id).stats, stats))
    commit.owned.forEach((owned, ownerId) => {
      const total = ownedTotals.get(ownerId) ?? new Map<string, number>()
      owned.forEach((count, id) => increment(total, id, count))
      ownedTotals.set(ownerId, total)
    })
    commit.contexts.forEach((count, id) => increment(contexts, id, count))
    commit.unmounted.forEach((count, id) => (getTotals(totals, id).unmounts += count))
    commit.remounted.forEach((count, id) => (getTotals(totals, id).remounts += count))
    if (commit.signals) {
      hasSignals = true
      commit.signals.bodies.forEach((runs, id) => addRunsTo(getTotals(totals, id).bodies, runs))
      commit.signals.passiveEffects.forEach((runs, id) => addRunsTo(getTotals(totals, id).passiveEffects, runs))
      commit.signals.layoutEffects.forEach((runs, id) => addRunsTo(getTotals(totals, id).layoutEffects, runs))
    }
  }

  const app: Array<[string, ComponentTotals]> = []
  const library: Array<[string, ComponentTotals]> = []
  let renders = 0
  let unmounts = 0
  let remounts = 0
  const effects: EffectTotals = [0, 0, 0, 0]
  const bodies: RunsAndMs = [0, 0]
  totals.forEach((total, id) => {
    ;(libraryIds.has(id) ? library : app).push([id, total])
    renders += total.stats.renders
    unmounts += total.unmounts
    remounts += total.remounts
    addEffectTotals(effects, total.passiveEffects, total.layoutEffects)
    addRunsTo(bodies, total.bodies)
  })
  app.sort(byRenders)
  library.sort(byRenders)
  const costly = app
    .slice(MAX_COMPONENTS_PER_SUMMARY)
    .filter((entry) => getCost(entry[1]) > 0)
    .sort((a, b) => getCost(b[1]) - getCost(a[1]))
    .slice(0, MAX_COSTLY_COMPONENTS_PER_SUMMARY)

  const summary: RenderSummary = {
    k: inRange.length,
    n: renders,
    c: Object.fromEntries(
      app
        .slice(0, MAX_COMPONENTS_PER_SUMMARY)
        .concat(costly)
        .map(([id, total]) => [id, toComponentTuple(total, ownedTotals.get(id))])
    ),
    w: [round(walkTotal), round(walkMax)],
  }
  if (library.length) {
    summary.l = Object.fromEntries(
      library.slice(0, MAX_LIBRARY_COMPONENTS_PER_SUMMARY).map(([id, total]) => {
        const extras = getExtras(total, true)
        return [
          id,
          extras ? [total.stats.renders, total.stats.reasons, extras] : [total.stats.renders, total.stats.reasons],
        ]
      })
    )
  }
  if (contexts.size) {
    summary.ctx = Object.fromEntries(contexts)
  }
  if (unmounts) {
    summary.u = unmounts
  }
  if (remounts) {
    summary.rm = remounts
  }
  if (hasSignals) {
    summary.e = roundEffects(effects)
    summary.b = roundRuns(bodies)
  }
  return summary
}

function getTotals(totals: Map<string, ComponentTotals>, id: string) {
  let total = totals.get(id)
  if (!total) {
    total = {
      stats: { renders: 0, reasons: REASONS.map(() => 0), selfMs: undefined },
      unmounts: 0,
      remounts: 0,
      passiveEffects: [0, 0],
      layoutEffects: [0, 0],
      bodies: [0, 0],
    }
    totals.set(id, total)
  }
  return total
}

function toComponentTuple(total: ComponentTotals, owned: Map<string, number> | undefined): ComponentRenderTuple {
  const { stats, remounts, passiveEffects } = total
  const tuple: ComponentRenderTuple = [
    stats.renders,
    stats.reasons[0],
    remounts,
    stats.reasons,
    passiveEffects[0],
    round(passiveEffects[1]),
    stats.selfMs === undefined ? null : round(stats.selfMs),
  ]
  const extras = getExtras(total, false)
  if (owned || extras) {
    tuple.push(owned ? Object.fromEntries(owned) : null)
  }
  if (extras) {
    tuple.push(extras)
  }
  return tuple
}

function getExtras(total: ComponentTotals, isLibrary: boolean): ComponentExtras | undefined {
  const extras: ComponentExtras = {}
  if (total.unmounts) {
    extras.u = total.unmounts
  }
  if (isLibrary && total.remounts) {
    extras.rm = total.remounts
  }
  if (isLibrary && total.passiveEffects[0]) {
    extras.e = roundRuns(total.passiveEffects)
  }
  if (total.layoutEffects[0]) {
    extras.le = roundRuns(total.layoutEffects)
  }
  if (total.bodies[0]) {
    extras.b = roundRuns(total.bodies)
  }
  return Object.keys(extras).length ? extras : undefined
}

function getCost({ stats, passiveEffects, layoutEffects, bodies }: ComponentTotals) {
  return passiveEffects[1] + layoutEffects[1] + bodies[1] + (stats.selfMs ?? 0)
}

function byRenders(a: [string, ComponentTotals], b: [string, ComponentTotals]) {
  return b[1].stats.renders - a[1].stats.renders
}

function addStats(total: ComponentStats, entry: ComponentStats) {
  total.renders += entry.renders
  entry.reasons.forEach((count, index) => (total.reasons[index] += count))
  if (entry.selfMs !== undefined) {
    total.selfMs = (total.selfMs ?? 0) + entry.selfMs
  }
}

function addRunsTo(total: RunsAndMs, [runs, ms]: RunsAndMs) {
  total[0] += runs
  total[1] += ms
}

function addEffectTotals(totals: EffectTotals, passiveEffects: RunsAndMs, layoutEffects: RunsAndMs) {
  totals[0] += passiveEffects[0]
  totals[1] += passiveEffects[1]
  totals[2] += layoutEffects[0]
  totals[3] += layoutEffects[1]
}

function getTop(stats: Map<string, ComponentStats>, count: number) {
  return Array.from(stats.entries())
    .sort((a, b) => b[1].renders - a[1].renders)
    .slice(0, count)
}

function round(ms: number) {
  return Math.round(ms * 100) / 100
}

function roundRuns([runs, ms]: RunsAndMs): RunsAndMs {
  return [runs, round(ms)]
}

function roundEffects([passiveRuns, passiveMs, layoutRuns, layoutMs]: EffectTotals): EffectTotals {
  return [passiveRuns, round(passiveMs), layoutRuns, round(layoutMs)]
}

// The commits in [start, end], oldest first, with times relative to `start`. Past the cap, the
// commits with the most renders are kept.
export function getCommitTimeline(start: RelativeTime, end: RelativeTime): CommitTimeline | undefined {
  collectPassiveEffects()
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

// The commits in [start, end] with an exact trigger, by interaction. Past the cap, the
// interactions with the most renders are kept, oldest first.
export function getCommitInteractions(start: RelativeTime, end: RelativeTime): InteractionGroups | undefined {
  const groups = new Map<readonly number[], CommitRecord[]>()
  for (const commit of getCommitsInRange(start, end)) {
    if (commit.trigger?.q === 'exact' && commit.interactionTimeStamps) {
      const group = groups.get(commit.interactionTimeStamps)
      if (group) {
        group.push(commit)
      } else {
        groups.set(commit.interactionTimeStamps, [commit])
      }
    }
  }
  if (groups.size === 0) {
    return
  }
  const entries = Array.from(groups.values()).map((group) => {
    const { e, t } = group[0].trigger!
    const entry: InteractionEntry = { e, k: group.map(({ id }) => id), n: 0 }
    if (t) {
      entry.t = copyTarget(t)
    }
    group.forEach((commit) => (entry.n += countRenders(commit)))
    return { time: group[0].time, entry }
  })
  const kept = entries
    .slice()
    .sort((a, b) => b.entry.n - a.entry.n)
    .slice(0, MAX_INTERACTIONS_PER_VIEW)
    .sort((a, b) => a.time - b.time)
  return { interactions: kept.map(({ entry }) => entry), dropped: entries.length - kept.length }
}

// The stamped components that mounted in [start, end], with the most instances live at once
// in that range. Past the cap, app components come first, then the most instances.
export function getMountedComponents(start: RelativeTime, end: RelativeTime): MountedComponents | undefined {
  const inRange = getCommitsInRange(start, end)
  const mounted = new Set<string>()
  const peaks = new Map<string, number>()
  for (const commit of inRange) {
    commit.mounted.forEach((_, id) => mounted.add(id))
    commit.peakInstances.forEach((peak, id) => peaks.set(id, Math.max(peaks.get(id) ?? 0, peak)))
  }
  if (mounted.size === 0) {
    return
  }
  const entries = Array.from(mounted, (id): [string, number] => [id, peaks.get(id) ?? 1]).sort(
    (a, b) => Number(libraryIds.has(a[0])) - Number(libraryIds.has(b[0])) || b[1] - a[1]
  )
  return {
    components: Object.fromEntries(entries.slice(0, MAX_MOUNTED_COMPONENTS_PER_VIEW)),
    dropped: Math.max(0, entries.length - MAX_MOUNTED_COMPONENTS_PER_VIEW),
  }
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
  if (commit.signals?.renderMs !== undefined) {
    entry.ad = round(commit.signals.renderMs)
  }
  if (commit.origin.size) {
    entry.o = Array.from(commit.origin).slice(0, MAX_ORIGINS_PER_COMMIT)
  }
  if (commit.originIsExact) {
    entry.oq = 'exact'
  }
  if (commit.contexts.size) {
    entry.ctx = Array.from(commit.contexts.keys())
  }
  if (commit.unmounted.size) {
    let unmounts = 0
    commit.unmounted.forEach((count) => (unmounts += count))
    entry.u = unmounts
  }
  if (commit.remounted.size) {
    entry.rm = Object.fromEntries(
      Array.from(commit.remounted.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_COMPONENTS_PER_COMMIT)
    )
  }
  if (commit.signals) {
    const effects: EffectTotals = [0, 0, 0, 0]
    commit.signals.passiveEffects.forEach((runs) => addEffectTotals(effects, runs, [0, 0]))
    commit.signals.layoutEffects.forEach((runs) => addEffectTotals(effects, [0, 0], runs))
    if (effects[0] || effects[2]) {
      entry.e = roundEffects(effects)
    }
  }
  if (commit.trigger) {
    entry.g = commit.trigger.t ? { ...commit.trigger, t: copyTarget(commit.trigger.t) } : commit.trigger
  }
  if (commit.actionIds?.length) {
    entry.a = commit.actionIds
  }
  if (commit.truncated) {
    entry.x = 1
  }
  return entry
}

// RUM's assembly drops an object it already merged elsewhere in the event, and the commits of one
// event share its target.
function copyTarget(target: ReactTargetDescription): ReactTargetDescription {
  return { ...target, c: target.c.slice() }
}
