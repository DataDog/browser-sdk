/**
 * Component paths from React fibers. The build plugins stamp each component function or class
 * with `$dd = { id }`. From a DOM element, the path is the stamped components on the fiber's
 * `return` chain, root first.
 *
 * React internals used here, stable from React 17 to 19: the `__reactFiber$<random>` key on host
 * nodes, and the fiber `tag`, `type` and `return` fields. Paths are only read on supported majors.
 */

import { isReactAdapterEnabled, reportFiberFound } from './reactVersion'

export interface Stamp {
  id: string
  f: number
}

export interface Fiber {
  tag: number
  type: unknown
  return: Fiber | null
}

export interface ComponentPath {
  // Component IDs, root first.
  ids: string[]
  // Host elements between the target and its nearest stamped component, e.g. `DIV > IMG`.
  host: string | undefined
  truncated: boolean
}

export const MAX_PATH_LENGTH = 12
const MAX_FIBER_DEPTH = 1000

// FunctionComponent, ClassComponent, ForwardRef, MemoComponent, SimpleMemoComponent.
const COMPOSITE_TAGS = new Set([0, 1, 11, 14, 15])
// HostComponent, HostHoistable, HostSingleton.
const HOST_TAGS = new Set([5, 26, 27])
const MAX_HOST_SUFFIX_LENGTH = 3
const FIBER_KEY_PREFIX = '__reactFiber$'

// The key suffix is random per react-dom instance, so it's found once and reused.
let fiberKey: string | undefined

function getFiber(element: Element): Fiber | undefined {
  const node = element as unknown as Record<string, Fiber | undefined>
  if (fiberKey && node[fiberKey]) {
    return node[fiberKey]
  }
  for (const key of Object.keys(element)) {
    if (key.startsWith(FIBER_KEY_PREFIX)) {
      fiberKey = key
      return node[key]
    }
  }
}

// Stamp flag set by the build plugins on components from another package (a design system).
const STAMP_FLAG_LIBRARY = 2

// memo() and forwardRef() return objects wrapping the stamped function.
export function getStamp(type: unknown): Stamp | undefined {
  if (!type || (typeof type !== 'function' && typeof type !== 'object')) {
    return
  }
  const candidate = type as { $dd?: Stamp; render?: { $dd?: Stamp }; type?: { $dd?: Stamp } }
  return candidate.$dd ?? candidate.render?.$dd ?? candidate.type?.$dd
}

export function getStampId(type: unknown): string | undefined {
  return getStamp(type)?.id
}

export function isLibraryStamp(stamp: Stamp) {
  // eslint-disable-next-line no-bitwise -- stamp flags are a bit field
  return (stamp.f & STAMP_FLAG_LIBRARY) !== 0
}

export function getComponentPath(element: Element): ComponentPath | undefined {
  if (!isReactAdapterEnabled()) {
    return
  }
  const fiber = getFiber(element)
  if (fiber) {
    reportFiberFound()
  }
  const host: string[] = []
  const path = collectComponentIds(fiber, host)
  if (!path) {
    return
  }
  host.reverse()
  return { ...path, host: host.length ? host.join(' > ') : undefined }
}

// Path of a mounted component instance, ending with the fiber's own component.
export function getFiberComponentPath(fiber: Fiber): Omit<ComponentPath, 'host'> | undefined {
  return collectComponentIds(fiber)
}

// Stamped components on the `return` chain, root first; host elements below the first one go to
// `host` when given.
function collectComponentIds(start: Fiber | null | undefined, host?: string[]) {
  const ids: string[] = []
  for (let depth = 0, fiber = start; fiber && depth < MAX_FIBER_DEPTH; depth += 1, fiber = fiber.return) {
    if (COMPOSITE_TAGS.has(fiber.tag)) {
      const id = getStampId(fiber.type)
      // Consecutive duplicates come from HOCs that copy the inner component's statics.
      if (id && ids[ids.length - 1] !== id) {
        ids.push(id)
      }
    } else if (host && ids.length === 0 && HOST_TAGS.has(fiber.tag) && host.length < MAX_HOST_SUFFIX_LENGTH) {
      host.push(String(fiber.type).toUpperCase())
    }
  }
  if (ids.length === 0) {
    return
  }
  ids.reverse()
  return { ids: ids.slice(-MAX_PATH_LENGTH), truncated: ids.length > MAX_PATH_LENGTH }
}

export function resetComponentPath() {
  fiberKey = undefined
}
