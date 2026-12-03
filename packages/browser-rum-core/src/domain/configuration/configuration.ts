import type { InitConfiguration, RawTelemetryConfiguration } from '@datadog/browser-core'
import {
  canUseEventBridge,
  catchUserErrors,
  serializeConfiguration,
  DefaultPrivacyLevel,
  TraceContextInjection,
  display,
  ExperimentalFeature,
  isExperimentalFeatureEnabled,
  isNumber,
  isNonEmptyArray,
  BROWSER_CORE_SCHEMA,
} from '@datadog/browser-core'
import { isIndexableObject, isMatchOption } from '@datadog/js-core/util'
import { validateAndBuildConfiguration } from '@datadog/js-core/configuration'
import type { InferredConfig, MatchOption } from '@datadog/js-core/configuration'
import type { RumEventDomainContext } from '../../domainContext.types'
import type { RumEvent } from '../../rumEvent.types'
import type { SdkName } from '../contexts/defaultContext'
import type { RumPlugin } from '../plugins'
import type { PropagatorType, TracingOption } from '../tracing/tracer.types'
import { getRemoteConfigurationId } from './remoteConfiguration'
import type { RemoteConfigurationMetadata } from './remoteConfigurationCache'

export const DEFAULT_PROPAGATOR_TYPES: PropagatorType[] = ['tracecontext', 'datadog']

/**
 * Default list of headers collected on resource events when {@link RumInitConfiguration.trackResourceHeaders | trackResourceHeaders}
 * is set to `true`.
 */
export const DEFAULT_TRACKED_RESOURCE_HEADERS = [
  'cache-control',
  'etag',
  'age',
  'expires',
  'content-type',
  'content-encoding',
  'vary',
  'content-length',
  'server-timing',
  'x-cache',
  'cf-cache-status',
  'x-vercel-cache',
] as const

/**
 * Init Configuration for the RUM browser SDK.
 *
 * @category Main
 * @example NPM
 * ```ts
 * import { datadogRum } from '@datadog/browser-rum'
 *
 * datadogRum.init({
 *   applicationId: '<DATADOG_APPLICATION_ID>',
 *   clientToken: '<DATADOG_CLIENT_TOKEN>',
 *   site: '<DATADOG_SITE>',
 *   // ...
 * })
 * ```
 * @example CDN
 * ```ts
 * DD_RUM.init({
 *   applicationId: '<DATADOG_APPLICATION_ID>',
 *   clientToken: '<DATADOG_CLIENT_TOKEN>',
 *   site: '<DATADOG_SITE>',
 *   ...
 * })
 * ```
 */
export interface RumInitConfiguration extends InitConfiguration {
  // global options
  /**
   * The RUM application ID.
   *
   * @category Authentication
   */
  applicationId: string

  /**
   * The service name for your application. Follows the [tag syntax requirements](https://docs.datadoghq.com/getting_started/tagging/#define-tags).
   *
   * `allowedTracingUrls` still requires an explicitly configured service.
   *
   * @category Data Collection
   * @defaultValue the `applicationId`
   */
  service?: string | undefined | null

  /**
   * Whether to propagate user and account IDs in the baggage header of trace requests.
   *
   * @category Tracing
   * @defaultValue true
   */
  propagateTraceBaggage?: boolean | undefined

  /**
   * Access to every event collected by the RUM SDK before they are sent to Datadog.
   * It allows:
   * - Enrich your RUM events with additional context attributes
   * - Modify your RUM events to modify their content, or redact sensitive sequences (see the list of editable properties)
   * - Discard selected RUM events
   *
   * See [Enrich And Control Browser RUM Data With beforeSend](https://docs.datadoghq.com/real_user_monitoring/guide/enrich-and-control-rum-data) for further information.
   *
   * @category Data Collection
   */
  beforeSend?: RumBeforeSend | undefined

  /**
   * A list of request origins ignored when computing the page activity.
   * See [How page activity is calculated](https://docs.datadoghq.com/real_user_monitoring/browser/monitoring_page_performance/#how-page-activity-is-calculated) for further information.
   */
  excludedActivityUrls?: MatchOption[] | undefined

  /**
   * URL pointing to the Datadog Browser SDK Worker JavaScript file. The URL can be relative or absolute, but is required to have the same origin as the web application.
   * See [Content Security Policy guidelines](https://docs.datadoghq.com/integrations/content_security_policy_logs/?tab=firefox#use-csp-with-real-user-monitoring-and-session-replay) for further information.
   *
   * @category Transport
   */
  workerUrl?: string

  /**
   * Compress requests sent to the Datadog intake to reduce bandwidth usage when sending large amounts of data. The compression is done in a Worker thread.
   * See [Content Security Policy guidelines](https://docs.datadoghq.com/integrations/content_security_policy_logs/?tab=firefox#use-csp-with-real-user-monitoring-and-session-replay) for further information.
   *
   * @category Transport
   */
  compressIntakeRequests?: boolean | undefined

  /**
   * [Internal option] Id of the remote configuration.
   * Prefer `remoteConfiguration.id` for the non-blocking cache-and-reload path.
   *
   * @internal
   */
  remoteConfigurationId?: string | undefined

  /**
   * [Internal option] Remote configuration descriptor. By default the SDK reads a cached
   * configuration synchronously and refreshes it in the background. Set `sync: true` to fall back
   * to the legacy blocking fetch. Set `required: true` to prevent the SDK from starting on the
   * current page load when the remote configuration cache is empty or unreadable (the background
   * fetch still runs to populate the cache for the next load). Ignored when `sync: true` is set
   * or when the legacy `remoteConfigurationId` field is used.
   *
   * @internal
   */
  remoteConfiguration?: { id: string; sync?: boolean; required?: boolean } | undefined

  /**
   * [Internal option] set a proxy URL for the remote configuration
   *
   * @internal
   */
  remoteConfigurationProxy?: string | undefined

  // tracing options
  /**
   * A list of request URLs used to inject tracing headers.
   * See [Connect RUM and Traces](https://docs.datadoghq.com/real_user_monitoring/platform/connect_rum_and_traces/?tab=browserrum) for further information.
   *
   * @category Tracing
   */
  allowedTracingUrls?:
    Array<MatchOption | { match: MatchOption; propagatorTypes?: PropagatorType[] | null | undefined }> | undefined

  /**
   * The percentage of requests to trace: 100 for all, 0 for none.
   * See [Connect RUM and Traces](https://docs.datadoghq.com/real_user_monitoring/platform/connect_rum_and_traces/?tab=browserrum) for further information.
   *
   * @category Tracing
   * @defaultValue 100
   */
  traceSampleRate?: number | undefined
  /**
   * If you set a `traceSampleRate`, to ensure backend services' sampling decisions are still applied, configure the `traceContextInjection` initialization parameter to sampled.
   *
   * See [Connect RUM and Traces](https://docs.datadoghq.com/real_user_monitoring/platform/connect_rum_and_traces/?tab=browserrum) for further information.
   *
   * @category Tracing
   * @defaultValue sampled
   */
  traceContextInjection?: TraceContextInjection | undefined

  // replay options
  /**
   * Allow to protect end user privacy and prevent sensitive organizational information from being collected.
   *
   * See [Replay Privacy Options](https://docs.datadoghq.com/real_user_monitoring/session_replay/browser/privacy_options) for further information.
   *
   * @category Privacy
   * @defaultValue mask-user-input
   */
  defaultPrivacyLevel?: DefaultPrivacyLevel | undefined

  /**
   * If you are accessing Datadog through a custom subdomain, you can set `subdomain` to include your custom domain in the `getSessionReplayLink()` returned URL .
   *
   * See [Connect Session Replay To Your Third-Party Tools](https://docs.datadoghq.com/real_user_monitoring/guide/connect-session-replay-to-your-third-party-tools) for further information.
   *
   * @category Session Replay
   */
  subdomain?: string

  /**
   * The percentage of tracked sessions with [Browser RUM & Session Replay pricing](https://www.datadoghq.com/pricing/?product=real-user-monitoring--session-replay#real-user-monitoring--session-replay) features: 100 for all, 0 for none.
   *
   * See [Configure Your Setup For Browser RUM and Browser RUM & Session Replay Sampling](https://docs.datadoghq.com/real_user_monitoring/guide/sampling-browser-plans) for further information.
   *
   * @category Session Replay
   * @defaultValue 0
   */
  sessionReplaySampleRate?: number | undefined

  /**
   * If the session is sampled for Session Replay, only start the recording when `startSessionReplayRecording()` is called, instead of at the beginning of the session.
   *
   * See [Session Replay Usage](https://docs.datadoghq.com/real_user_monitoring/session_replay/browser/#usage) for further information.
   *
   * @category Session Replay
   * @defaultValue false
   */
  startSessionReplayRecordingManually?: boolean | undefined

  /**
   * Configures recording canvas elements in Session Replay. Canvas recording is disabled when this option is omitted.
   *
   * @category Session Replay
   * @hidden
   */
  sessionReplayCanvasRecording?:
    | {
        /**
         * Enables recording canvas elements in Session Replay.
         */
        enable: boolean

        /**
         * Trades frame rate and image resolution for bandwidth. See {@link CanvasRecordingQuality}.
         *
         * @defaultValue 'medium'
         */
        quality?: CanvasRecordingQuality | undefined
      }
    | undefined

  /**
   * Enables privacy control for action names.
   *
   * @category Privacy
   * @defaultValue true
   */
  enablePrivacyForActionName?: boolean | undefined

  /**
   * Enables automatic collection of users actions.
   *
   * Add `data-dd-ignore-frustration` without a value, or set it to `all`, to ignore all frustration signals for an element and its descendants. To ignore specific signals, use a space-separated list of `rage-click`, `dead-click`, and `error-click`.
   *
   * See [Tracking User Actions](https://docs.datadoghq.com/real_user_monitoring/browser/tracking_user_actions) for further information.
   *
   * @category Data Collection
   * @defaultValue true
   */
  trackUserInteractions?: boolean | undefined

  /**
   * Specify your own attribute to use to name actions.
   *
   * See [Declare a name for click actions](https://docs.datadoghq.com/real_user_monitoring/browser/tracking_user_actions/#declare-a-name-for-click-actions) for further information.
   *
   * @category Data Collection
   */
  actionNameAttribute?: string | undefined

  // view options
  /**
   * Allows you to control RUM views creation. See [Override default RUM view names](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/?tab=npm#override-default-rum-view-names) for further information.
   *
   * @category Data Collection
   */
  trackViewsManually?: boolean | undefined

  /**
   * Enables collection of resource events.
   *
   * @category Data Collection
   * @defaultValue true
   */
  trackResources?: boolean | undefined

  /**
   * Enables collection of request and response headers on resource events.
   *
   * - `true`: collect {@link DEFAULT_TRACKED_RESOURCE_HEADERS} for all URLs, both directions
   * - `MatchHeader[]`: each {@link MatchHeader} targets a header name, with optional URL scope
   * (`url`), value extraction (`extractor`), and `location`. When `name` is omitted, the matcher
   * applies to {@link DEFAULT_TRACKED_RESOURCE_HEADERS}. By default, both request and response
   * headers are captured; set `location` to `'request'` or `'response'` to restrict to one.
   *
   * Headers whose names match a built-in sensitive-data pattern are always dropped, regardless
   * of the configured matchers. The pattern blocks headers whose names contain: `token`, `cookie`,
   * `secret`, `authorization`, `api-key`, `secret-key`, `access-key`, `app-key`, `client-ip`,
   * `connecting-ip`, `real-ip`, or `forwarded`.
   *
   * @category Data Collection
   * @defaultValue false (disabled)
   * @example
   * // Collect default headers plus custom ones for all URLs
   * trackResourceHeaders: [{}, { name: 'x-request-id' }]
   * @example
   * // Collect default headers from responses only
   * trackResourceHeaders: [{ location: 'response' }]
   * @example
   * // URL-scoped rule: capture specific response headers only for calls to /api
   * trackResourceHeaders: [{ url: /\/api\//, name: 'cache-control', location: 'response' }]
   * @example
   * // Extract a partial value from a header
   * trackResourceHeaders: [{ url: /\/api\//, name: 'server-timing', extractor: /dur=(\d+)/, location: 'response' }]
   */
  trackResourceHeaders?: boolean | MatchHeader[] | undefined

  /**
   * Enables collection of long task events.
   *
   * @category Data Collection
   * @defaultValue true
   */
  trackLongTasks?: boolean | undefined

  /**
   * List of plugins to enable. The plugins API is unstable and experimental, and may change without
   * notice. Please use only plugins provided by Datadog matching the version of the SDK you are
   * using.
   */
  plugins?: RumPlugin[] | undefined

  /**
   * Enables collection of features flags in additional events (e.g. long task, resource, action, vital).
   *
   * @category Data Collection
   */
  trackFeatureFlagsForEvents?: FeatureFlagsForEvents[]

  /**
   * The percentage of users profiled. A value between 0 and 100.
   *
   * @category Profiling
   * @defaultValue 0
   */
  profilingSampleRate?: number | undefined

  /**
   * A list of GraphQL endpoint URLs to track and enrich with GraphQL-specific metadata.
   *
   * @category Data Collection
   */
  allowedGraphQlUrls?: Array<MatchOption | GraphQlUrlOption> | undefined

  /**
   * Enable partial view updates, which reduces bandwidth by sending only changed
   * fields instead of full view events on intermediate updates.
   *
   * Enabled by default unless a `proxy` is configured, because a proxy may not forward the
   * `view_update` event type.
   *
   * @category Beta
   */
  betaEnableViewUpdates?: boolean | undefined

  /**
   * Enables collection of WebSocket vital events.
   *
   * Each WebSocket connection reports a vital event (`vital.type: 'websocket'`) for each phase it goes
   * through (`websocket_connecting`, `websocket_open`, `websocket_closing`, `websocket_closed`), and
   * open connections report a `websocket_open` vital periodically. The url is reported on the
   * `websocket_connecting` and `websocket_closed` vitals.
   *
   * The Datadog backend uses these vitals to generate a RUM resource event (`resource.type: 'websocket'`)
   * for each WebSocket connection. The SDK does not send this resource event, so it does not go through
   * the `beforeSend` hook.
   * See [WebSocket attributes](https://docs.datadoghq.com/real_user_monitoring/application_monitoring/browser/data_collected/#websocket-attributes) for further information.
   *
   * Warning: enabling this option introduces WebSocket vital events to the `beforeSend` hook. They
   * cannot be dismissed, and only their `vital.websocket.url`, `vital.websocket.requested_protocols`,
   * `vital.websocket.selected_protocol` and `vital.websocket.close_reason` fields can be modified,
   * e.g. to redact sensitive data.
   *
   * @category Beta
   */
  betaTrackWebSockets?: boolean | undefined

  /**
   * Use the Soft Navigation API to measure `route_change` views. FCP and LCP are reported for these
   * views, and CLS and INP only count layout shifts and interactions from the soft navigation onward.
   *
   * Requires a browser that supports the Soft Navigation API (Chrome 151 and later). Other browsers
   * keep the current behavior.
   *
   * Warning: enabling this option changes the CLS and INP values of `route_change` views.
   *
   * @category Beta
   */
  betaTrackSoftNavigations?: boolean | undefined

  /**
   * Enables collection of aggregated interaction signals that help tell automated (agentic) traffic
   * apart from human traffic. Actions get mouse movement aggregates (on mouse click actions only —
   * touch, pen, and keyboard-activated clicks are excluded: sampled move count, time since the last
   * move, coalesced event count and pointerdown jump distance), key counts and key timing
   * aggregates (interval and hold time statistics, only sent with at least 5 samples, including from
   * fields masked as `mask-user-input`), text input, paste and autofill counts, counts of form
   * submits, document scrolls and route changes without a recent gesture, and the count of
   * untrusted (script-dispatched) device and input events ignored by the SDK.
   *
   * Scroll and route-change counters are supplementary interaction context: programmatic or
   * browser-restored scrolls and full-page navigations are normal in human sessions and must not be
   * treated as standalone automation evidence.
   *
   * Key values, text and coordinates are never collected. Fields under the `mask`, `hidden`,
   * `ignore` or `mask-unless-allowlisted` privacy levels (passwords, credit cards...) are skipped.
   *
   * @category Beta
   * @defaultValue false
   */
  betaTrackAgentSignals?: boolean | undefined

  /**
   * [Internal option] Disable automatic view metrics (FCP, LCP, CLS, INP, scroll, loading time, …).
   * Manual view loading time (`setViewLoadingTime()`) is always collected.
   *
   * @internal
   */
  trackViewMetricsManually?: boolean | undefined
}

/**
 * Recording quality presets for canvas capture. See {@link RumInitConfiguration.sessionReplayCanvasRecording}.
 *
 * @example
 * ```ts
 * datadogRum.init({
 *   // ...
 *   sessionReplayCanvasRecording: {
 *     enable: true,
 *     quality: CanvasRecordingQuality.MEDIUM,
 *   },
 * })
 * ```
 * @hidden
 */
export const CanvasRecordingQuality = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
} as const
export type CanvasRecordingQuality = (typeof CanvasRecordingQuality)[keyof typeof CanvasRecordingQuality]

/**
 * The resolved canvas recording tuning behind each {@link CanvasRecordingQuality} preset.
 */
export interface CanvasRecordingConfiguration {
  enable: true
  maxFramesPerSecond: number
  hashingMaxDimension: number
  maxImageDimension: number
  encodeQuality: number
}

const CANVAS_RECORDING_QUALITY_PRESETS: Record<CanvasRecordingQuality, Omit<CanvasRecordingConfiguration, 'enable'>> = {
  [CanvasRecordingQuality.LOW]: {
    maxFramesPerSecond: 1,
    hashingMaxDimension: 50,
    maxImageDimension: 600,
    encodeQuality: 0.3,
  },
  [CanvasRecordingQuality.MEDIUM]: {
    maxFramesPerSecond: 4,
    hashingMaxDimension: 100,
    maxImageDimension: 1000,
    encodeQuality: 0.5,
  },
  [CanvasRecordingQuality.HIGH]: {
    maxFramesPerSecond: 8,
    hashingMaxDimension: 100,
    maxImageDimension: 1280,
    encodeQuality: 0.75,
  },
}

function resolveCanvasRecordingConfiguration(
  configuration: { enable: boolean; quality: CanvasRecordingQuality } | undefined
): CanvasRecordingConfiguration | undefined {
  const preset = configuration && CANVAS_RECORDING_QUALITY_PRESETS[configuration.quality]

  return isExperimentalFeatureEnabled(ExperimentalFeature.SESSION_REPLAY_RECORD_CANVAS) &&
    configuration?.enable &&
    preset
    ? { enable: true, ...preset }
    : undefined
}

export type FeatureFlagsForEvents = 'vital' | 'action' | 'long_task' | 'resource'

/**
 * Function called before a RUM event is sent to Datadog. See {@link RumInitConfiguration.beforeSend}
 *
 * @param event - The RUM event
 * @param context - The RUM event domain context providing access to native browser data based on the event type (e.g. error, performance entry).
 * @returns true if the event should be sent to Datadog, false otherwise
 */
export type RumBeforeSend = (event: RumEvent, context: RumEventDomainContext) => boolean

export interface GraphQlUrlOption {
  match: MatchOption
  trackPayload?: boolean
  trackResponseErrors?: boolean
}

export interface MatchHeader {
  url?: MatchOption
  name?: MatchOption
  extractor?: RegExp
  location?: 'request' | 'response' | 'any'
}

export const RUM_SCHEMA = {
  ...BROWSER_CORE_SCHEMA,

  // Required
  applicationId: { type: 'string', required: true },

  // Optional strings
  actionNameAttribute: { type: 'string' },
  workerUrl: { type: 'string' },
  subdomain: { type: 'string' },

  // Sample rates
  sessionReplaySampleRate: { type: 'percentage', default: 0 },
  traceSampleRate: { type: 'percentage', default: 100 },
  profilingSampleRate: { type: 'percentage', default: 0 },

  // Booleans
  compressIntakeRequests: { type: 'boolean', default: false },
  trackUserInteractions: { type: 'boolean', default: true, strict: false },
  trackResources: { type: 'boolean', default: true, strict: false },
  trackLongTasks: { type: 'boolean', default: true, strict: false },
  trackViewsManually: { type: 'boolean', default: false, strict: false },
  betaEnableViewUpdates: { type: 'boolean' },
  betaTrackWebSockets: { type: 'boolean', default: false, strict: false },
  betaTrackSoftNavigations: { type: 'boolean', default: false, strict: false },
  betaTrackAgentSignals: { type: 'boolean', default: false, strict: false },
  trackViewMetricsManually: { type: 'boolean', default: false, strict: false },
  enablePrivacyForActionName: { type: 'boolean', default: true },
  propagateTraceBaggage: { type: 'boolean', default: true },
  startSessionReplayRecordingManually: { type: 'boolean', default: false, strict: false },
  sessionReplayCanvasRecording: {
    type: 'schema',
    schema: {
      enable: { type: 'boolean', required: true },
      quality: { type: 'enum', values: CanvasRecordingQuality, default: CanvasRecordingQuality.MEDIUM },
    },
  },

  // Enums
  defaultPrivacyLevel: {
    type: 'enum',
    values: DefaultPrivacyLevel,
    default: DefaultPrivacyLevel.MASK_USER_INPUT,
    strict: false,
  },
  traceContextInjection: {
    type: 'enum',
    values: TraceContextInjection,
    default: TraceContextInjection.SAMPLED,
    strict: false,
  },

  // Arrays
  excludedActivityUrls: { type: 'match-option', multiple: true, default: [] as MatchOption[] },
  allowedTracingUrls: {
    type: 'union',
    multiple: true,
    strict: false,
    default: [] as Array<MatchOption | { match: MatchOption; propagatorTypes: PropagatorType[] }>,
    variants: [
      { type: 'match-option' },
      {
        type: 'schema',
        schema: {
          match: { type: 'match-option', required: true },
          propagatorTypes: {
            type: 'enum',
            values: ['datadog', 'b3', 'b3multi', 'tracecontext'] as const,
            multiple: true,
            strict: false,
            default: DEFAULT_PROPAGATOR_TYPES,
          },
        },
      },
    ],
  },
  plugins: {
    type: 'schema',
    multiple: true,
    strict: false,
    default: [] as RumPlugin[],
    schema: {
      name: { type: 'string', required: true },
      getConfigurationTelemetry: {
        type: 'function',
        strict: false,
        signature: undefined as RumPlugin['getConfigurationTelemetry'],
      },
      onInit: { type: 'function', strict: false, signature: undefined as RumPlugin['onInit'] },
      onRumStart: { type: 'function', strict: false, signature: undefined as RumPlugin['onRumStart'] },
    },
  },
  trackFeatureFlagsForEvents: {
    type: 'enum',
    values: ['vital', 'action', 'long_task', 'resource'] as const,
    multiple: true,
    strict: false,
    default: [] as FeatureFlagsForEvents[],
  },
} as const

export type RumConfiguration = Omit<
  InferredConfig<typeof RUM_SCHEMA>,
  'allowedTracingUrls' | 'sessionReplayCanvasRecording'
> & {
  allowedTracingUrls: TracingOption[]
  betaEnableViewUpdates: boolean
  rulePsr: number | undefined
  trackResourceHeaders: MatchHeader[]
  allowedGraphQlUrls: GraphQlUrlOption[]
  remoteConfigurationId: string | undefined
  sessionReplayCanvasRecording: CanvasRecordingConfiguration | undefined
}

/**
 * Resolves whether partial view updates are enabled. Never enabled when the event bridge is used.
 * Otherwise an explicit `betaEnableViewUpdates` takes precedence, and it defaults to true unless a
 * `proxy` is configured (a proxy may not forward the `view_update` event type yet) or the bundle is
 * the Salesforce build, which customers install as a pinned static resource with no rollback path.
 *
 * TODO next major: remove the option.
 */
function isViewUpdatesEnabled(
  explicit: boolean | undefined,
  proxy: InitConfiguration['proxy'],
  sdkName: SdkName | undefined
): boolean {
  if (canUseEventBridge()) {
    // The bridge replaces the batch transport, and `view_update` events are only created by the
    // batch dispatcher, so partial updates never happen in a WebView. Ignore the explicit value
    // too, otherwise telemetry reports updates that cannot be sent.
    return false
  }

  // The Salesforce bundle is installed as a static resource pinned by the customer, so publishing
  // a new bundle does not roll those deployments back. Keep them out of the default, they can
  // still opt in explicitly.
  return explicit ?? (!proxy && sdkName !== 'rum-salesforce')
}

export function validateAndBuildRumConfiguration(
  initConfiguration: RumInitConfiguration,
  sdkName?: SdkName
): RumConfiguration | undefined {
  const config = validateAndBuildConfiguration(
    initConfiguration as unknown as Record<string, unknown>,
    RUM_SCHEMA,
    display
  )

  if (!config) {
    return
  }

  const allowedTracingUrls = config.allowedTracingUrls.map(normalizeTracingOption).filter(Boolean) as TracingOption[]

  if (allowedTracingUrls.length > 0 && !config.service) {
    display.error('Service needs to be configured when tracing is enabled')
    return
  }

  const sessionReplayCanvasRecording = resolveCanvasRecordingConfiguration(config.sessionReplayCanvasRecording)

  return {
    ...config,
    service: config.service || config.applicationId,
    sessionReplayCanvasRecording,
    betaEnableViewUpdates: isViewUpdatesEnabled(config.betaEnableViewUpdates, config.proxy, sdkName),
    allowedTracingUrls,
    beforeSend: config.beforeSend
      ? (catchUserErrors(config.beforeSend, 'beforeSend threw an error:') as typeof config.beforeSend)
      : undefined,
    rulePsr: isNumber(initConfiguration.traceSampleRate) ? initConfiguration.traceSampleRate / 100 : undefined,
    trackResourceHeaders: validateAndBuildTrackResourceHeaders(initConfiguration),
    allowedGraphQlUrls: validateAndBuildGraphQlOptions(initConfiguration),
    remoteConfigurationId: getRemoteConfigurationId(initConfiguration),
  }
}

/**
 * Combines the selected tracing propagators from the different options in allowedTracingUrls
 */
function getSelectedTracingPropagators(configuration: RumInitConfiguration): PropagatorType[] {
  const usedTracingPropagators = new Set<PropagatorType>()

  if (isNonEmptyArray(configuration.allowedTracingUrls)) {
    configuration.allowedTracingUrls.forEach((option) => {
      normalizeTracingOption(option)?.propagatorTypes.forEach((propagatorType) =>
        usedTracingPropagators.add(propagatorType)
      )
    })
  }

  return Array.from(usedTracingPropagators)
}

function normalizeTracingOption(option: unknown): TracingOption | undefined {
  if (isMatchOption(option)) {
    return { match: option, propagatorTypes: DEFAULT_PROPAGATOR_TYPES }
  }

  if (
    isIndexableObject(option) &&
    isMatchOption(option.match) &&
    (option.propagatorTypes === null || option.propagatorTypes === undefined || Array.isArray(option.propagatorTypes))
  ) {
    return {
      match: option.match,
      propagatorTypes: option.propagatorTypes || DEFAULT_PROPAGATOR_TYPES,
    }
  }
}

/**
 * Build GraphQL options from configuration
 */
function validateAndBuildGraphQlOptions(initConfiguration: RumInitConfiguration): GraphQlUrlOption[] {
  if (!initConfiguration.allowedGraphQlUrls) {
    return []
  }

  if (!Array.isArray(initConfiguration.allowedGraphQlUrls)) {
    display.warn('allowedGraphQlUrls should be an array')
    return []
  }

  const graphQlOptions: GraphQlUrlOption[] = []

  initConfiguration.allowedGraphQlUrls.forEach((option) => {
    if (isMatchOption(option)) {
      graphQlOptions.push({ match: option, trackPayload: false, trackResponseErrors: false })
    } else if (isIndexableObject(option) && isMatchOption(option.match)) {
      graphQlOptions.push({
        match: option.match,
        trackPayload: !!option.trackPayload,
        trackResponseErrors: !!option.trackResponseErrors,
      })
    }
  })

  return graphQlOptions
}

const VALID_HEADER_LOCATIONS = ['request', 'response', 'any']

function validateAndBuildTrackResourceHeaders(initConfiguration: RumInitConfiguration): MatchHeader[] {
  const option = initConfiguration.trackResourceHeaders

  if (option === undefined || option === false) {
    return []
  }

  if (option === true) {
    return DEFAULT_TRACKED_RESOURCE_HEADERS.map((name) => ({ name }))
  }

  if (!Array.isArray(option)) {
    display.warn('trackResourceHeaders should be true or an array of MatchHeader')
    return []
  }

  if (option.length === 0) {
    display.warn('trackResourceHeaders is an empty array, no headers will be captured')
    return []
  }

  const result: MatchHeader[] = []

  option.forEach((item, index) => {
    if (!isIndexableObject(item)) {
      display.warn(`trackResourceHeaders[${index}] should be a MatchHeader object`)
      return
    }
    if (item.name !== undefined && !isMatchOption(item.name)) {
      display.warn(`trackResourceHeaders[${index}].name should be a MatchOption`)
      return
    }
    if (item.url !== undefined && !isMatchOption(item.url)) {
      display.warn(`trackResourceHeaders[${index}].url should be a MatchOption`)
      return
    }
    if (item.extractor !== undefined && !(item.extractor instanceof RegExp)) {
      display.warn(`trackResourceHeaders[${index}].extractor should be a RegExp`)
      return
    }
    if (
      item.location !== undefined &&
      (typeof item.location !== 'string' || !VALID_HEADER_LOCATIONS.includes(item.location))
    ) {
      display.warn(`trackResourceHeaders[${index}].location should be 'request', 'response', or 'any'`)
      return
    }

    const { name, ...rest } = item
    result.push({
      ...rest,
      ...(name !== undefined ? { name: typeof name === 'string' ? name.toLowerCase() : name } : {}),
    })
  })

  return result
}

function hasGraphQlPayloadTracking(allowedGraphQlUrls: RumInitConfiguration['allowedGraphQlUrls']): boolean {
  return (
    isNonEmptyArray(allowedGraphQlUrls) &&
    allowedGraphQlUrls.some((option) => isIndexableObject(option) && option.trackPayload)
  )
}

function hasGraphQlResponseErrorsTracking(allowedGraphQlUrls: RumInitConfiguration['allowedGraphQlUrls']): boolean {
  return (
    isNonEmptyArray(allowedGraphQlUrls) &&
    allowedGraphQlUrls.some((option) => isIndexableObject(option) && option.trackResponseErrors)
  )
}

function getTrackResourceHeadersTelemetryValue(
  trackResourceHeaders: RumInitConfiguration['trackResourceHeaders']
): 'default_headers' | 'custom' | undefined {
  if (trackResourceHeaders === true) {
    return 'default_headers'
  }
  if (Array.isArray(trackResourceHeaders)) {
    return 'custom'
  }
}

export function serializeRumConfiguration(
  configuration: RumInitConfiguration,
  sdkName?: SdkName,
  remoteConfigurationMetadata?: RemoteConfigurationMetadata
) {
  const baseSerializedConfiguration = serializeConfiguration(configuration)

  // `use_` prefix is for telemetry options that track usage of a configuration option as a boolean to avoid capturing customer data
  return {
    session_replay_sample_rate: configuration.sessionReplaySampleRate,
    start_session_replay_recording_manually: configuration.startSessionReplayRecordingManually,
    trace_sample_rate: configuration.traceSampleRate,
    trace_context_injection: configuration.traceContextInjection,
    propagate_trace_baggage: configuration.propagateTraceBaggage,
    action_name_attribute: configuration.actionNameAttribute,
    use_allowed_tracing_urls: isNonEmptyArray(configuration.allowedTracingUrls),
    use_allowed_graph_ql_urls: isNonEmptyArray(configuration.allowedGraphQlUrls),
    use_track_graph_ql_payload: hasGraphQlPayloadTracking(configuration.allowedGraphQlUrls),
    use_track_graph_ql_response_errors: hasGraphQlResponseErrorsTracking(configuration.allowedGraphQlUrls),
    selected_tracing_propagators: getSelectedTracingPropagators(configuration),
    default_privacy_level: configuration.defaultPrivacyLevel,
    enable_privacy_for_action_name: configuration.enablePrivacyForActionName,
    use_excluded_activity_urls: isNonEmptyArray(configuration.excludedActivityUrls),
    use_worker_url: !!configuration.workerUrl,
    compress_intake_requests: configuration.compressIntakeRequests,
    track_views_manually: configuration.trackViewsManually,
    track_user_interactions: configuration.trackUserInteractions,
    track_resources: configuration.trackResources,
    track_long_task: configuration.trackLongTasks,
    plugins: configuration.plugins?.map((plugin) => ({
      name: plugin.name,
      ...plugin.getConfigurationTelemetry?.(),
    })),
    track_feature_flags_for_events: configuration.trackFeatureFlagsForEvents,
    remote_configuration_id: getRemoteConfigurationId(configuration),
    remote_configuration: remoteConfigurationMetadata && {
      config_id: getRemoteConfigurationId(configuration),
      last_modified: remoteConfigurationMetadata.lastModified,
      last_synced: remoteConfigurationMetadata.lastSynced,
      first_applied: remoteConfigurationMetadata.firstApplied,
      sync_id: remoteConfigurationMetadata.syncId,
    },
    profiling_sample_rate: configuration.profilingSampleRate,
    use_remote_configuration_proxy: !!configuration.remoteConfigurationProxy,
    track_resource_headers: getTrackResourceHeadersTelemetryValue(configuration.trackResourceHeaders),
    beta_enable_view_updates: isViewUpdatesEnabled(configuration.betaEnableViewUpdates, configuration.proxy, sdkName),
    beta_track_web_sockets: configuration.betaTrackWebSockets,
    beta_track_soft_navigations: configuration.betaTrackSoftNavigations,
    session_replay_canvas_recording: configuration.sessionReplayCanvasRecording?.enable,
    session_replay_canvas_recording_quality: configuration.sessionReplayCanvasRecording?.quality,
    ...baseSerializedConfiguration,
  } satisfies RawTelemetryConfiguration
}
