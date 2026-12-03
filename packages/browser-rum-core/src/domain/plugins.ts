import { isThenable } from '@datadog/browser-core'
import type { RumPublicApi } from '../boot/rumPublicApi'
import type { StartRumResult } from '../boot/startRum'
import type { RumInitConfiguration } from './configuration'
import type { AssembleHook, EventCollectedHook } from './hooks'
import type { ElementDescriber } from './elementDescription'
import type { RequestStartHook } from './requestStartHook'

/**
 * onInit plugin API options.
 *
 * @experimental
 */
export interface RumPluginOnInitOptions {
  initConfiguration: RumInitConfiguration
  publicApi: RumPublicApi
  /**
   * Register a callback invoked when a RUM event is assembled, so plugins can enrich or override
   * event fields before they are sent. Callbacks registered in `onInit` run before any event is
   * assembled, including events buffered during the pre-start phase.
   */
  registerAssembleEventHook: AssembleHook['register']
  /**
   * Register a callback invoked when a RUM event is collected, once `beforeSend` and the event rate
   * limits have let it through, right before it is sent. Plugins can use it to send data related to
   * an event only if the event itself is sent.
   */
  registerEventCollectedHook: EventCollectedHook['register']
  /**
   * Whether tracking consent is granted, whether it was set with the `trackingConsent` init option
   * or with `setTrackingConsent()`, including before init(). RUM doesn't start until it is.
   */
  isTrackingConsentGranted: () => boolean
  /**
   * Register a callback that describes target elements (clicks, LCP, CLS, INP) when their selector
   * is computed. Its result is passed to assemble hooks in the event's domain context.
   */
  registerElementDescriber: (describer: ElementDescriber) => { unregister: () => void }
  /**
   * Register a callback called synchronously when a fetch or XHR starts. Its result is passed to
   * assemble hooks in the resource's domain context (`requestStartContext`).
   */
  registerRequestStartHook: (hook: RequestStartHook) => { unregister: () => void }
}

/**
 * onRumStart plugin API options.
 *
 * @experimental
 */
export interface OnRumStartOptions {
  /**
   * Add an event to the RUM browser SDK.
   */
  addEvent?: StartRumResult['addEvent']
  /**
   * Add a custom error to the RUM browser SDK.
   */
  addError?: StartRumResult['addError']
  /**
   * IDs of the click action running at `startTime` that started last, with its rage-click clone.
   */
  findLatestClickActionIds?: StartRumResult['findLatestClickActionIds']
  /**
   * Plugin descriptions of the targets of the click actions running at `startTime`.
   */
  findActionTargetDescriptions?: StartRumResult['findActionTargetDescriptions']
  /**
   * Whether the current view's loading time is still being measured: from the view start until
   * its loading end is known, or the measurement stops without one (no page activity, a manual
   * loading time, the view's end).
   */
  isViewLoading?: StartRumResult['isViewLoading']
}

/**
 * Plugin interface of the RUM browser SDK.
 *
 * The plugins API is unstable and experimental, and may change without
 * notice. Please use only plugins provided by Datadog matching the version of the SDK you are
 * using.
 *
 * `onInit` may abort the SDK initialization by returning (or resolving to) `false`. All plugins'
 * `onInit` are called concurrently and independently; a Promise defers the actual initialization
 * until it resolves, but does not delay any other plugin's `onInit` call.
 *
 * @experimental
 */
export interface RumPlugin {
  name: string
  getConfigurationTelemetry?(): Record<string, unknown>
  onInit?(options: RumPluginOnInitOptions): false | void | Promise<false | void>
  onRumStart?(options: OnRumStartOptions): void
}

/**
 * Calls every plugin's `onInit` method concurrently, without waiting for one to resolve before
 * calling the next. Stays synchronous as long as no plugin returns a thenable.
 * Returns `false` if any plugin returned (or resolved to) `false`, `true` otherwise.
 */
export function callPluginsOnInit(
  plugins: RumPlugin[] | undefined,
  parameter: RumPluginOnInitOptions
): boolean | Promise<boolean> {
  if (!plugins) {
    return true
  }

  const results = plugins.map((plugin) => plugin.onInit?.(parameter))

  if (results.some(isThenable)) {
    return Promise.all(results as Array<Promise<false | void>>).then((results) => !results.includes(false))
  }

  return !results.includes(false)
}

/**
 * Calls each plugin's `onRumStart` method in order.
 */
export function callPluginsOnRumStart(plugins: RumPlugin[] | undefined, options: OnRumStartOptions): void {
  for (const plugin of plugins ?? []) {
    plugin.onRumStart?.(options)
  }
}
