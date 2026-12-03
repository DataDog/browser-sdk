import type { ComponentType, ExoticComponent } from 'react'
import { getStampId } from './componentPath'
import type { ReactContext } from './reactRuntime'
import { getCurrentReactContext, getErrorReactContext, popReactContext, pushReactContext } from './reactRuntime'
import { isReactAdapterEnabled } from './reactVersion'

/**
 * A component instrumented by the build plugins' `rum.react`: a function or class component, or
 * the result of `memo()` or `forwardRef()`.
 *
 * @category Attribution
 * @experimental
 */
export type TrackedComponent = ComponentType<any> | ExoticComponent<any>

/**
 * Binds a function to a component's context: requests and errors that start synchronously when the
 * bound function runs are attributed to that component.
 *
 * @category Attribution
 * @experimental
 */
export type WrapInComponentContext = <Args extends unknown[], Result>(
  fn: (...args: Args) => Result
) => (...args: Args) => Result

// Component IDs of the running `runInComponentContext` calls, innermost last.
const explicitIds: string[] = []
const explicitErrors = new WeakMap<object, string>()
const wrapsById = new Map<string, WrapInComponentContext>()

const passThroughWrap: WrapInComponentContext = (fn) => fn

/**
 * Runs `fn` in the context of `component`, for code the build plugins can't attribute: module-level
 * clients, WebSocket or SSE handlers, store subscriptions, uninstrumented libraries. Requests and
 * errors that start synchronously inside `fn` are attributed to `component` (method `explicit`), or
 * to a component whose own instrumented code `fn` runs.
 *
 * Only the synchronous part of `fn` is covered: after an `await`, the context is lost, unless the
 * build plugins' `asyncContext` is on, which carries it over as an `async` attribution.
 *
 * Without the build plugins' runtime, or on a React version the plugin doesn't support, it only
 * calls `fn`.
 *
 * @category Attribution
 * @experimental
 * @param component - A component instrumented by the build plugins' `rum.react`.
 * @param fn - The function to run.
 * @returns What `fn` returns.
 * @example
 * ```ts
 * import { runInComponentContext } from '@datadog/browser-rum-react'
 *
 * socket.addEventListener('message', (event) => {
 *   runInComponentContext(LivePage, () => store.handleMessage(event.data))
 * })
 * ```
 */
export function runInComponentContext<Result>(component: TrackedComponent, fn: () => Result): Result {
  const componentId = isReactAdapterEnabled() ? getStampId(component) : undefined
  return componentId ? runWithComponentId(componentId, fn) : fn()
}

/**
 * Returns `wrap(fn)`, which binds `fn` to the context of the calling component, as
 * {@link runInComponentContext} would. Call it while the component renders, directly or from a
 * custom hook. Use it to hand callbacks to code that runs them outside the component: module-level
 * clients, subscriptions, uninstrumented libraries.
 *
 * `wrap` is stable for a given component. It binds to the component, not to the instance: the
 * attribution path is the first mounted instance's. Called outside the render of an instrumented
 * component, without the build plugins' runtime, or on a React version the plugin doesn't
 * support, `wrap` returns `fn` unchanged.
 *
 * @category Attribution
 * @experimental
 * @returns A function that binds callbacks to the calling component's context.
 * @example
 * ```tsx
 * import { useComponentContext } from '@datadog/browser-rum-react'
 *
 * function LivePage() {
 *   const wrap = useComponentContext()
 *   useEffect(() => liveTicker.subscribe(setSnapshot, { wrap }), [wrap])
 *   // ...
 * }
 * ```
 */
export function useComponentContext(): WrapInComponentContext {
  // During a render, the runtime's innermost context is the rendering component's.
  const componentId = isReactAdapterEnabled() ? getCurrentReactContext()?.c : undefined
  if (!componentId) {
    return passThroughWrap
  }
  let wrap = wrapsById.get(componentId)
  if (!wrap) {
    wrap = (fn) =>
      function (this: unknown, ...args) {
        return runWithComponentId(componentId, () => fn.apply(this, args))
      }
    wrapsById.set(componentId, wrap)
  }
  return wrap
}

// The context is pushed on the runtime's stack too, where instrumented code called from `fn` reads
// it: inner contexts win, and `asyncContext` carries it across awaits.
function runWithComponentId<Result>(componentId: string, fn: () => Result): Result {
  const token = pushReactContext(componentId)
  if (token === undefined) {
    return fn()
  }
  const depth = explicitIds.push(componentId)
  try {
    return fn()
  } catch (error) {
    // Tagged only when no inner context did, instrumented code included.
    if (isWeakMapKey(error) && !explicitErrors.has(error) && !getErrorReactContext(error)) {
      explicitErrors.set(error, componentId)
    }
    throw error
  } finally {
    explicitIds.length = depth - 1
    popReactContext(token)
  }
}

// Whether the runtime's innermost context is the one the innermost `runInComponentContext` pushed.
// A function created in that component's hook reports its hook instead.
export function isExplicitContext(context: ReactContext) {
  return !context.hk && explicitIds.length > 0 && explicitIds[explicitIds.length - 1] === context.c
}

// The component of the innermost context an error propagated out of, when it was explicit.
export function getErrorExplicitComponentId(error: unknown): string | undefined {
  return isWeakMapKey(error) ? explicitErrors.get(error) : undefined
}

function isWeakMapKey(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function'
}

export function resetExplicitContext() {
  explicitIds.length = 0
  wrapsById.clear()
}
