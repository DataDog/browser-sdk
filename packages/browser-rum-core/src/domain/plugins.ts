import type { SessionManager } from '@datadog/browser-core'
import { isThenable } from '@datadog/browser-core'
import type { ClocksState } from '@datadog/js-core/time'
import type { BufferedObservable, ProfilerTrace } from '@datadog/js-core/util'
import type { RumPublicApi } from '../boot/rumPublicApi'
import type { StartRumResult } from '../boot/startRum'
import type { RumInitConfiguration } from './configuration'
import type { AssembleHook, EventCollectedHook } from './hooks'

/** @internal */
export interface ProfilerExtensionDebugId {
  readonly resourceId: number
  readonly debugId: string
}

/** @internal */
export interface ProfilerExtensionTraceParams {
  readonly trace: ProfilerTrace
  readonly startClocks: ClocksState
  readonly endClocks: ClocksState
  readonly sampleInterval?: number
  readonly sessionId: string | undefined
  readonly debugIds?: ProfilerExtensionDebugId[]
  readonly extraTags?: string[]
}

/** @internal */
export interface ProfilerHost {
  readonly mainThreadId: string
  readonly sampleIntervalMs: number
  readonly collectIntervalMs: number
  readonly getSessionId: () => string | undefined
  readonly emitTrace: (params: ProfilerExtensionTraceParams) => void
}

/** @internal */
export interface ProfilerExtension {
  readonly onNotSampled: () => void
  readonly onStart: (host: ProfilerHost) => void
  readonly onStop: (options: { readonly discard: boolean; readonly closePorts: boolean }) => void
  readonly onFlush: () => void
}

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
   * Register a queue of calls the plugin made before RUM started. RUM runs the queued calls once it
   * has started, in a microtask right after the API calls made before start. Calls notified after
   * that run synchronously. Registering the same queue again does nothing. The plugin creates and
   * bounds the queue. RUM subscribes to the queue and then unbuffers it, so the plugin shouldn't rely
   * on its buffered calls afterwards. For a plugin added with `addPlugin()`, the queue drains even if
   * `onInit` returns `false` or throws. If it is added after `init()`, an asynchronous `onInit` can
   * let queued calls run before `onRumStart`.
   *
   * @internal
   */
  registerCallQueue: (queue: BufferedObservable<() => void>) => void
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
   * The read-only methods of RUM's own session manager, so plugins can look up sessions with their own sample rate.
   *
   * @internal
   */
  sessionManager: Pick<SessionManager, 'findSession' | 'findTrackedSession'>
  /**
   * Registers an internal profiler extension (e.g. Web Worker profiling) with the RUM profiler.
   * Undefined on builds without profiling (such as `@datadog/browser-rum-slim`).
   *
   * @internal
   */
  registerProfilerExtension?: (extension: ProfilerExtension) => void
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
 * Calls each plugin's `onRumStart` method in order. Plugins only get the read-only methods of the
 * session manager.
 */
export function callPluginsOnRumStart(
  plugins: RumPlugin[] | undefined,
  {
    addEvent,
    addError,
    sessionManager,
    registerProfilerExtension,
  }: Pick<StartRumResult, 'addEvent' | 'addError' | 'sessionManager'> & {
    registerProfilerExtension?: (extension: ProfilerExtension) => void
  }
): void {
  for (const plugin of plugins ?? []) {
    plugin.onRumStart?.({
      addEvent,
      addError,
      sessionManager: {
        findSession: sessionManager.findSession,
        findTrackedSession: sessionManager.findTrackedSession,
      },
      ...(registerProfilerExtension ? { registerProfilerExtension } : {}),
    })
  }
}
