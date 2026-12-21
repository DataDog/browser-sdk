import { callMonitored } from '@datadog/js-core/monitor'
import { BufferedObservable } from '@datadog/js-core/util'
import type { Subscription } from '@datadog/js-core/util'

// Same limit as the RUM pre-start buffer
const PLUGIN_INIT_BUFFER_LIMIT = 500

/**
 * Buffer used by framework plugins to hold data collected before their `onInit` (or `onRumStart`)
 * runs.
 *
 * RUM may be initialized late, or never (e.g. during server-side rendering), so plugins buffer
 * plain data rather than callbacks, which would retain the scope they were created in (router,
 * component instances...), and the buffer is bounded.
 */
export interface PluginInitBuffer<T> {
  /**
   * Delivers the value if the plugin is initialized, or buffers it until then. Past the limit, the
   * oldest value is dropped.
   */
  add: (value: T) => void
  /**
   * Called from the plugin `onInit` (or `onRumStart`). The first call replays the buffered values in
   * a microtask, then delivers new values as they are added. `onInit` runs again when `init()` is
   * called again, so later calls only replace the deliver function: values are neither replayed
   * twice nor lost, even when `init()` is called again in the same task.
   */
  start: (deliver: (value: T) => void) => void
  stop: () => void
}

export function createPluginInitBuffer<T>(limit = PLUGIN_INIT_BUFFER_LIMIT): PluginInitBuffer<T> {
  const observable = new BufferedObservable<T>(limit)
  let currentDeliver: ((value: T) => void) | undefined
  let subscription: Subscription | undefined

  return {
    add: (value) => observable.notify(value),
    start: (deliver) => {
      const isFirstStart = !currentDeliver
      currentDeliver = deliver
      if (isFirstStart) {
        subscription = observable.subscribe((value) => callMonitored(() => currentDeliver?.(value)))
        observable.unbuffer()
      }
    },
    stop: () => {
      subscription?.unsubscribe()
      currentDeliver = undefined
    },
  }
}
