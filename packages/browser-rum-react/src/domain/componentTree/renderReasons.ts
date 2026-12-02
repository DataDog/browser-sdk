export type RenderReasonsLevel = 'off' | 'basic' | 'props' | 'hooks' | 'full'

export interface ComponentTreeRenderReason {
  firstMount?: true
  parentRendered?: boolean
  propsSame?: boolean
  contextChanged?: boolean
  changedProps?: string[]
  changedHooks?: number[]
  changedState?: string[]
}

export interface RenderReasonFiber {
  tag: number
  alternate: RenderReasonFiber | null
  memoizedProps?: unknown
  memoizedState?: unknown
  dependencies?: unknown
}

export const DEFAULT_RENDER_REASONS_BUDGET_MS = 4
export const MAX_RENDER_REASON_ITEMS = 20

const MAX_LINKED_LIST_STEPS = 1000
const FUNCTION_COMPONENT_TAG = 0
const CLASS_COMPONENT_TAG = 1
const FORWARD_REF_TAG = 11
const MEMO_COMPONENT_TAG = 14
const SIMPLE_MEMO_COMPONENT_TAG = 15

const enum RenderReasonsRank {
  Off = 0,
  Basic = 1,
  Props = 2,
  Hooks = 3,
}

interface ContextDependencyNode {
  context?: unknown
  memoizedValue: unknown
  next: unknown
}

interface HookNode {
  memoizedState: unknown
  queue: unknown
  next: unknown
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key)
}

function isNullish(value: unknown): value is null | undefined {
  return value === null || value === undefined
}

export function normalizeRenderReasonsLevel(level: unknown): RenderReasonsLevel {
  if (level === 'basic' || level === 'props' || level === 'hooks' || level === 'full') {
    return level
  }
  return 'off'
}

export function analyzeRenderReason(
  fiber: RenderReasonFiber,
  phase: 'mount' | 'update',
  parentRendered: boolean,
  level: RenderReasonsLevel
): ComponentTreeRenderReason | undefined {
  const rank = getRenderReasonsRank(level)
  if (rank === RenderReasonsRank.Off) {
    return undefined
  }

  const reason: ComponentTreeRenderReason = {
    parentRendered,
  }

  if (phase === 'mount') {
    reason.firstMount = true
    return reason
  }

  const alternate = fiber.alternate
  if (!alternate) {
    return reason
  }

  let propsSame: boolean | undefined
  let nextProps: unknown
  let prevProps: unknown
  try {
    nextProps = fiber.memoizedProps
    prevProps = alternate.memoizedProps
    propsSame = nextProps === prevProps
    reason.propsSame = propsSame
  } catch {
    // omit propsSame on unexpected getter failure
  }

  try {
    const contextChanged = analyzeContextChanged(fiber.dependencies, alternate.dependencies)
    if (contextChanged !== undefined) {
      reason.contextChanged = contextChanged
    }
  } catch {
    // omit contextChanged on unexpected shape or getter failure
  }

  if (rank >= RenderReasonsRank.Props && propsSame === false) {
    try {
      const changedProps = diffObjectKeys(prevProps, nextProps)
      if (changedProps !== undefined) {
        reason.changedProps = changedProps
      }
    } catch {
      // omit changedProps on unexpected shape or getter failure
    }
  }

  if (rank >= RenderReasonsRank.Hooks) {
    if (fiber.tag === CLASS_COMPONENT_TAG) {
      try {
        const changedState = analyzeClassState(alternate.memoizedState, fiber.memoizedState)
        if (changedState !== undefined) {
          reason.changedState = changedState
        }
      } catch {
        // omit changedState on unexpected shape or getter failure
      }
    } else if (
      fiber.tag === FUNCTION_COMPONENT_TAG ||
      fiber.tag === FORWARD_REF_TAG ||
      fiber.tag === MEMO_COMPONENT_TAG ||
      fiber.tag === SIMPLE_MEMO_COMPONENT_TAG
    ) {
      try {
        const changedHooks = analyzeHookChanges(alternate.memoizedState, fiber.memoizedState)
        if (changedHooks !== undefined) {
          reason.changedHooks = changedHooks
        }
      } catch {
        // omit changedHooks on unexpected shape or getter failure
      }
    }
  }

  return reason
}

function getRenderReasonsRank(level: RenderReasonsLevel): RenderReasonsRank {
  switch (level) {
    case 'basic':
      return RenderReasonsRank.Basic
    case 'props':
      return RenderReasonsRank.Props
    case 'hooks':
    case 'full':
      return RenderReasonsRank.Hooks
    default:
      return RenderReasonsRank.Off
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isContextDependencyNode(node: unknown): node is ContextDependencyNode {
  return isObject(node) && 'memoizedValue' in node && 'next' in node
}

function isHookNode(node: unknown): node is HookNode {
  return isObject(node) && 'memoizedState' in node && 'queue' in node && 'next' in node
}

function analyzeContextChanged(nextDeps: unknown, prevDeps: unknown): boolean | undefined {
  if (isNullish(nextDeps) && isNullish(prevDeps)) {
    return undefined
  }
  if ((!isNullish(nextDeps) && !isObject(nextDeps)) || (!isNullish(prevDeps) && !isObject(prevDeps))) {
    return undefined
  }
  if (
    (!isNullish(nextDeps) && !('firstContext' in nextDeps)) ||
    (!isNullish(prevDeps) && !('firstContext' in prevDeps))
  ) {
    return undefined
  }

  const nextFirst = !isNullish(nextDeps) ? nextDeps.firstContext : null
  const prevFirst = !isNullish(prevDeps) ? prevDeps.firstContext : null

  if (isNullish(nextFirst) && isNullish(prevFirst)) {
    return undefined
  }
  if (isNullish(nextFirst) || isNullish(prevFirst)) {
    return isContextDependencyNode(nextFirst ?? prevFirst) ? true : undefined
  }

  if (nextFirst === prevFirst) {
    return isContextDependencyNode(nextFirst) ? false : undefined
  }

  let nextNode: unknown = nextFirst
  let prevNode: unknown = prevFirst
  let steps = 0

  while (!isNullish(nextNode) && !isNullish(prevNode)) {
    if (++steps > MAX_LINKED_LIST_STEPS) {
      return undefined
    }
    if (!isContextDependencyNode(nextNode) || !isContextDependencyNode(prevNode)) {
      return undefined
    }
    if (nextNode.context !== prevNode.context) {
      return compareUnorderedContextDependencies(nextFirst, prevFirst)
    }
    if (!Object.is(nextNode.memoizedValue, prevNode.memoizedValue)) {
      return true
    }
    nextNode = nextNode.next
    prevNode = prevNode.next
  }

  if (!isNullish(nextNode) || !isNullish(prevNode)) {
    return isContextDependencyNode(nextNode ?? prevNode) ? true : undefined
  }

  return false
}

function compareUnorderedContextDependencies(nextFirst: unknown, prevFirst: unknown): boolean | undefined {
  const prevValues = new Map<unknown, unknown>()
  let node: unknown = prevFirst
  let steps = 0

  while (!isNullish(node)) {
    if (++steps > MAX_LINKED_LIST_STEPS || !isContextDependencyNode(node)) {
      return undefined
    }
    prevValues.set(node.context, node.memoizedValue)
    node = node.next
  }

  node = nextFirst
  steps = 0
  let matchedCount = 0

  while (!isNullish(node)) {
    if (++steps > MAX_LINKED_LIST_STEPS || !isContextDependencyNode(node)) {
      return undefined
    }
    if (!prevValues.has(node.context)) {
      return true
    }
    if (!Object.is(node.memoizedValue, prevValues.get(node.context))) {
      return true
    }
    matchedCount++
    node = node.next
  }

  return matchedCount !== prevValues.size
}

function diffObjectKeys(prevObj: unknown, nextObj: unknown): string[] | undefined {
  if (!isRecord(prevObj) || !isRecord(nextObj)) {
    return undefined
  }

  const changed: string[] = []

  for (const key in nextObj) {
    if (hasOwn(nextObj, key)) {
      if (!hasOwn(prevObj, key) || !Object.is(nextObj[key], prevObj[key])) {
        changed.push(key)
      }
    }
  }

  for (const key in prevObj) {
    if (hasOwn(prevObj, key) && !hasOwn(nextObj, key)) {
      changed.push(key)
    }
  }

  if (changed.length > 1) {
    changed.sort()
  }
  if (changed.length > MAX_RENDER_REASON_ITEMS) {
    changed.length = MAX_RENDER_REASON_ITEMS
  }

  return changed
}

function getSortedKeys(obj: Record<string, unknown>): string[] {
  const keys = Object.keys(obj)
  if (keys.length > 1) {
    keys.sort()
  }
  if (keys.length > MAX_RENDER_REASON_ITEMS) {
    keys.length = MAX_RENDER_REASON_ITEMS
  }
  return keys
}

function analyzeClassState(prevState: unknown, nextState: unknown): string[] | undefined {
  if (prevState === nextState) {
    return isNullish(nextState) || isRecord(nextState) ? [] : undefined
  }
  if (isNullish(prevState) && isRecord(nextState)) {
    return getSortedKeys(nextState)
  }
  if (isRecord(prevState) && isNullish(nextState)) {
    return getSortedKeys(prevState)
  }
  return diffObjectKeys(prevState, nextState)
}

function analyzeHookChanges(prevHead: unknown, nextHead: unknown): number[] | undefined {
  if (isNullish(prevHead) && isNullish(nextHead)) {
    return []
  }
  if (isNullish(prevHead) || isNullish(nextHead)) {
    return undefined
  }

  const changed: number[] = []
  let prevHook: unknown = prevHead
  let nextHook: unknown = nextHead
  let index = 0

  while (!isNullish(prevHook) && !isNullish(nextHook)) {
    if (index >= MAX_LINKED_LIST_STEPS) {
      return undefined
    }
    if (!isHookNode(prevHook) || !isHookNode(nextHook)) {
      return undefined
    }
    if (!isNullish(nextHook.queue) || !isNullish(prevHook.queue)) {
      if (!Object.is(nextHook.memoizedState, prevHook.memoizedState) && changed.length < MAX_RENDER_REASON_ITEMS) {
        changed.push(index)
      }
    }
    prevHook = prevHook.next
    nextHook = nextHook.next
    index++
  }

  if (!isNullish(prevHook) || !isNullish(nextHook)) {
    return undefined
  }

  return changed
}
