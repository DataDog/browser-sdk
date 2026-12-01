/**
 * Datadog Browser Live Debugger SDK
 * Provides live debugger capabilities for browser applications.
 *
 * @packageDocumentation
 * @see [Live Debugger Documentation](https://docs.datadoghq.com/tracing/live_debugger/)
 */

import { globalObject, mockable } from '@datadog/js-core/util'
import { defineGlobal, makePublicApi } from '@datadog/browser-core'
import type { PublicApi } from '@datadog/browser-core'
import type { Site } from '@datadog/js-core/transport'
import { initDebuggerTransport, onEntry, onReturn, onThrow } from '../domain/api'
import { startDeliveryApiPolling } from '../domain/deliveryApi'
import { display } from '../domain/display'
import { onCatch } from '../domain/exceptionReplay'
import { addExceptionReplayPluginToRum } from '../domain/exceptionReplayPlugin'
import { getProbes } from '../domain/probes'
import { startDebuggerBatch } from '../transport/startDebuggerBatch'

export interface DebuggerBuildMetadata {
  service?: string
  /**
   * Sourcemap debug ID of the instrumented build
   */
  debugId?: string
}

/**
 * Configuration options for initializing the Live Debugger SDK
 */
export interface DebuggerInitConfiguration {
  /**
   * The client token for Datadog. Required for authenticating your application with Datadog.
   *
   * @category Authentication
   */
  clientToken: string

  /**
   * The Datadog site to send data to
   *
   * @category Transport
   * @defaultValue 'datadoghq.com'
   */
  site?: Site

  /**
   * The service name for your application. Defaults to the service injected into the bundle by the
   * Datadog build plugin (its `metadata.service` option). Required if the build plugin doesn't
   * provide one.
   *
   * @category Data Collection
   */
  service?: string

  /**
   * The application's environment (e.g., prod, staging)
   *
   * @category Data Collection
   */
  env?: string

  /**
   * The application's version: an immutable identifier of the deployed build. It must be the version
   * the Datadog build plugin uploads the build's symbols under (its `metadata.version` option), which
   * Live Debugger needs to add logpoints. The build plugin doesn't add the version to the bundle.
   *
   * @category Data Collection
   */
  version: string

  /**
   * Polling interval in milliseconds for fetching probe updates
   *
   * @category Delivery API
   * @defaultValue 60000
   */
  pollInterval?: number

  /**
   * Maximum number of snapshot events allowed globally per second
   *
   * @category Data Collection
   * @defaultValue 25
   */
  maxSnapshotsPerSecondGlobally?: number

  /**
   * Default maximum number of snapshot events allowed per probe per second
   *
   * @category Data Collection
   * @defaultValue 1
   */
  maxSnapshotsPerSecondPerProbe?: number

  /**
   * Default maximum number of non-snapshot events allowed per probe per second
   *
   * @category Data Collection
   * @defaultValue 5000
   */
  maxNonSnapshotsPerSecondPerProbe?: number

  /**
   * Maximum number of snapshot events a single probe version can send during the page lifetime
   *
   * @category Data Collection
   * @defaultValue 1000
   */
  maxSnapshotsPerProbeLifetime?: number

  /**
   * Maximum number of non-snapshot events a single probe version can send during the page lifetime
   *
   * @category Data Collection
   * @defaultValue 50000
   */
  maxNonSnapshotsPerProbeLifetime?: number

  /**
   * Maximum duration, in milliseconds, that the Delivery API may stay
   * unreachable (network errors or 5xx responses) before the Live Debugger
   * SDK automatically and permanently disables itself for the rest of the
   * page lifetime. Short network glitches under this threshold are
   * tolerated transparently.
   *
   * Must be a positive finite number; otherwise the default is used.
   *
   * @category Delivery API
   * @defaultValue 300000
   */
  maxUnreachableDuration?: number

  /**
   * Whether to create a RUM custom action on the first hit of each probe, if the RUM Browser SDK is
   * loaded on the page. For probes evaluated at function entry, the action lasts until the
   * instrumented function returns or throws. For probes evaluated at function exit, the action is a
   * point in time at the function exit.
   *
   * @category Data Collection
   * @defaultValue true
   */
  trackProbeHitsAsRumActions?: boolean

  /**
   * A proxy URL for routing SDK requests. When set, delivery API requests are
   * sent to `{proxy}/api/unstable/debugger/frontend/probes` instead of the
   * default Datadog API host derived from `site`.
   *
   * @category Transport
   */
  proxy?: string
}

/**
 * Public API for the Live Debugger browser SDK.
 *
 * @category Main
 */
export interface DatadogDebugger extends PublicApi {
  /**
   * Initialize the Live Debugger SDK
   *
   * @category Init
   * @param initConfiguration - Configuration options
   * @example
   * ```ts
   * datadogDebugger.init({
   *   clientToken: '<DATADOG_CLIENT_TOKEN>',
   *   service: 'my-app',
   *   site: 'datadoghq.com',
   *   env: 'production',
   *   version: 'my-deployed-build-version',
   * })
   * ```
   */
  init: (initConfiguration: DebuggerInitConfiguration) => void
}

export interface BrowserWindow {
  DD_DEBUGGER?: DatadogDebugger
  __DD_LIVE_DEBUGGER_BUILD__?: DebuggerBuildMetadata
  $dd_entry?: typeof onEntry
  $dd_return?: typeof onReturn
  $dd_throw?: typeof onThrow
  $dd_probes?: typeof getProbes
  $dd_catch?: typeof onCatch
}

function getBuildMetadataString(key: keyof DebuggerBuildMetadata): string | undefined {
  // The build metadata is injected in the bundle by the build plugin, so don't trust its shape
  const value: unknown = (globalObject as BrowserWindow).__DD_LIVE_DEBUGGER_BUILD__?.[key]
  return typeof value === 'string' && value ? value : undefined
}

function resolveWithBuildMetadata(key: 'service', initValue: string | undefined): string | undefined {
  const buildValue = getBuildMetadataString(key)

  if (initValue !== undefined && buildValue !== undefined && initValue !== buildValue) {
    display.warn(
      `init ${key} "${initValue}" does not match the build-plugin ${key} "${buildValue}". Using the init ${key}.`
    )
  }

  return initValue ?? buildValue
}

/**
 * Create the public API for the Live Debugger
 */
function makeDebuggerPublicApi(): DatadogDebugger {
  return makePublicApi<DatadogDebugger>({
    init: (initConfiguration: DebuggerInitConfiguration) => {
      const service = resolveWithBuildMetadata('service', initConfiguration.service)
      if (!service) {
        display.error(
          '"service" is required. Set it in init() or with the `metadata.service` option of the Datadog build plugin.'
        )
        return
      }

      // Live Debugger finds the build's symbols by its version, and the build plugin doesn't add the
      // version to the bundle, so only init() can provide it.
      // JavaScript callers can pass anything, so check the type as well
      const version: unknown = initConfiguration.version
      if (typeof version !== 'string' || !version) {
        display.error(
          '"version" is required. Set it in init() to the version the Datadog build plugin uploads symbols under (its `metadata.version` option).'
        )
        return
      }

      const resolvedConfiguration = {
        ...initConfiguration,
        service,
        version,
      }

      // Initialize debugger's own transport
      const batch = mockable(startDebuggerBatch)(resolvedConfiguration)
      mockable(initDebuggerTransport)(resolvedConfiguration, batch)

      // Expose internal hooks on globalThis for instrumented code
      const debuggerGlobal = globalObject as BrowserWindow
      debuggerGlobal.$dd_entry = onEntry
      debuggerGlobal.$dd_return = onReturn
      debuggerGlobal.$dd_throw = onThrow
      // Builds with Exception Replay call `$dd_catch` instead of `$dd_throw`, so it's needed
      // wherever probes are, even without Exception Replay
      debuggerGlobal.$dd_catch = onCatch
      debuggerGlobal.$dd_probes = getProbes
      mockable(addExceptionReplayPluginToRum)()

      mockable(startDeliveryApiPolling)({
        service: resolvedConfiguration.service,
        clientToken: resolvedConfiguration.clientToken,
        site: resolvedConfiguration.site,
        proxy: resolvedConfiguration.proxy,
        env: resolvedConfiguration.env,
        version: resolvedConfiguration.version,
        debugId: getBuildMetadataString('debugId'),
        pollInterval: resolvedConfiguration.pollInterval,
        maxUnreachableDuration: resolvedConfiguration.maxUnreachableDuration,
      })
    },
  })
}

/**
 * The global Live Debugger instance. Use this to call Live Debugger methods.
 *
 * @category Main
 * @see {@link DatadogDebugger}
 * @see [Live Debugger Documentation](https://docs.datadoghq.com/tracing/live_debugger/)
 */
export const datadogDebugger = makeDebuggerPublicApi()

defineGlobal(globalObject as BrowserWindow, 'DD_DEBUGGER', datadogDebugger)
