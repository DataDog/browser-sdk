import { globalObject } from '@datadog/js-core/util'

/**
 * Component context recorded by the build plugins' instrumentation: `c` is the component ID,
 * `hk` the custom hook the running function was created in, if any.
 */
export interface ReactContext {
  c: string
  hk?: string
  // Set when an async function outside components inherited the context (`asyncContext`).
  a?: number
}

// The runtime injected at the top of every chunk by the build plugins (`rum.react`), version 2+.
interface ReactRuntime {
  v: number
  current: () => ReactContext | undefined
  tag: (error: unknown) => ReactContext | undefined
  // Pushes a context and returns its token; `o(token)` pops back to below it.
  i: (id: string) => number
  o: (token: number) => void
}

function getReactRuntime(): ReactRuntime | undefined {
  const runtime = (globalObject as { $dd_rc?: ReactRuntime }).$dd_rc
  return runtime && runtime.v >= 2 ? runtime : undefined
}

// Pushes a component context on the runtime's stack, where instrumented code reads it: async
// functions inherit it with `asyncContext`. Undefined without a runtime.
export function pushReactContext(componentId: string): number | undefined {
  const runtime = getReactRuntime()
  return runtime && typeof runtime.i === 'function' ? runtime.i(componentId) : undefined
}

export function popReactContext(token: number) {
  getReactRuntime()?.o(token)
}

// The component whose code is running now, read synchronously when a request or an error starts.
export function getCurrentReactContext(): ReactContext | undefined {
  return getReactRuntime()?.current()
}

// The component an error was thrown in, tagged when it propagated out of instrumented code.
export function getErrorReactContext(error: unknown): ReactContext | undefined {
  return getReactRuntime()?.tag(error)
}
