import { callMonitored } from '@datadog/js-core/monitor'
import type { Subscription } from '@datadog/js-core/util'
import { initFetchObservable, initXhrObservable } from '@datadog/browser-core'

/**
 * Called synchronously when a fetch or XHR starts, in the caller's stack, so a plugin can capture
 * what was running then (for example the framework component). The result goes to the resource's
 * domain context, keyed by the plugin.
 *
 * @experimental
 */
export type RequestStartHook = () => RequestStartContext | undefined

/**
 * Results of every request start hook, merged. Each hook returns its own top-level key.
 *
 * @experimental
 */
export type RequestStartContext = Record<string, unknown>

const hooks: RequestStartHook[] = []
let subscriptions: Subscription[] | undefined

export function registerRequestStartHook(hook: RequestStartHook) {
  hooks.push(hook)
  startCapture()
  return {
    unregister: () => {
      const index = hooks.indexOf(hook)
      if (index !== -1) {
        hooks.splice(index, 1)
      }
    },
  }
}

export function captureRequestStartContext(): RequestStartContext | undefined {
  let context: RequestStartContext | undefined
  for (const hook of hooks) {
    const result = callMonitored(hook)
    if (result) {
      context = { ...context, ...result }
    }
  }
  return context
}

// Subscribes from the first registration, during plugins' onInit, so requests that start before
// RUM has started (and are buffered until then) get their context too. The context object is the
// one buffered and later turned into a resource, so the annotation travels with it.
function startCapture() {
  if (subscriptions) {
    return
  }
  const assign = (context: { state: string; startContext?: RequestStartContext }) => {
    if (context.state === 'start' && !context.startContext) {
      const startContext = captureRequestStartContext()
      if (startContext) {
        context.startContext = startContext
      }
    }
  }
  subscriptions = [initFetchObservable().subscribe(assign), initXhrObservable().subscribe(assign)]
}

export function resetRequestStartHooks() {
  hooks.length = 0
  subscriptions?.forEach((subscription) => subscription.unsubscribe())
  subscriptions = undefined
}
