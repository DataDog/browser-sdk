import { isThenable } from '@datadog/browser-core'
import type { DeflateEncoderStreamId, Encoder, SessionManager } from '@datadog/browser-core'
import type { EndpointBuilder } from '@datadog/js-core/transport'
import type { RumPublicApi } from '../boot/rumPublicApi'
import type { StartRumResult } from '../boot/startRum'
import type { RumConfiguration, RumInitConfiguration } from './configuration'
import type { AssembleHook, EventCollectedHook } from './hooks'
import type { LifeCycle } from './lifeCycle'
import type { ViewHistory } from './contexts/viewHistory'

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
   * Endpoint builder for the profiling intake. Can be used by plugins to send profiling events
   * to the same endpoint as the browser CPU profiler.
   */
  profilingEndpointBuilder?: EndpointBuilder
  /**
   * RUM configuration. Can be used by plugins to access SDK settings such as applicationId,
   * profilingSampleRate, and other profiling endpoint options.
   */
  configuration?: RumConfiguration
  /**
   * LifeCycle instance. Can be used by plugins to subscribe to RUM lifecycle events such as
   * SESSION_EXPIRED, SESSION_RENEWED, and VIEW_CREATED.
   */
  lifeCycle?: LifeCycle
  /**
   * Session manager. Can be used by plugins to find the currently tracked session.
   */
  session?: SessionManager
  /**
   * View history. Can be used by plugins to find the current view context.
   */
  viewHistory?: ViewHistory
  /**
   * Factory function to create a deflate encoder for a given stream. Can be used by plugins
   * to compress profile attachments using the same encoder as the browser CPU profiler.
   */
  createEncoder?: (streamId: DeflateEncoderStreamId) => Encoder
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
