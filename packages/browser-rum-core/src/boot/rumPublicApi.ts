import { timeStampNow, clocksNow, timeStampToClocks } from '@datadog/js-core/time'
import { ConsoleApiName, deepClone, mockable, generateUUID } from '@datadog/js-core/util'
import type { Duration, TimeStamp, RelativeTime } from '@datadog/js-core/time'
import type {
  DeflateWorker,
  DeflateEncoderStreamId,
  DeflateEncoder,
  PublicApi,
  InitContext,
  ContextManager,
  TrackingConsent,
  User,
  Account,
  RumInternalContext,
  Telemetry,
  Encoder,
  ResourceType,
  SessionManager,
  SessionStoreFactory,
} from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import {
  ContextManagerMethod,
  addTelemetryUsage,
  makePublicApi,
  createHandlingStack,
  sanitize,
  createIdentityEncoder,
  displayAlreadyInitializedError,
  createTrackingConsentState,
  CustomerContextKey,
  defineContextMethod,
  startBufferingData,
  display,
} from '@datadog/browser-core'
import { monitor, callMonitored } from '@datadog/js-core/monitor'

import type { LifeCycle } from '../domain/lifeCycle'
import type { ViewHistory } from '../domain/contexts/viewHistory'
import type { ReplayStats } from '../rawRumEvent.types'
import { ActionType, VitalType } from '../rawRumEvent.types'
import { DEFAULT_TRACKED_RESOURCE_HEADERS } from '../domain/configuration'
import type { RumConfiguration, RumInitConfiguration } from '../domain/configuration'
import type { ViewOptions } from '../domain/view/trackViews'
import type {
  AddDurationVitalOptions,
  DurationVitalOptions,
  OperationOptions,
  FeatureOperationOptions,
  FailureReason,
} from '../domain/vital/vitalCollection'
import type { RumPlugin } from '../domain/plugins'
import { callPluginsOnRumStart } from '../domain/plugins'
import type { Hooks } from '../domain/hooks'
import type { SdkName } from '../domain/contexts/defaultContext'
import type { ActionOptions } from '../domain/action/trackManualActions'
import type { ResourceOptions, ResourceStopOptions } from '../domain/resource/trackManualResources'
import { createPreStartStrategy } from './preStartRum'
import type { StartRumResult } from './startRum'
import { startRum } from './startRum'

export interface StartRecordingOptions {
  force: boolean
}

/**
 * Public API for the RUM browser SDK.
 *
 * See [RUM Browser Monitoring Setup](https://docs.datadoghq.com/real_user_monitoring/browser) for further information.
 *
 * @category Main
 */
export interface RumPublicApi extends PublicApi {
  /**
   * Init the RUM browser SDK.
   *
   * See [RUM Browser Monitoring Setup](https://docs.datadoghq.com/real_user_monitoring/browser) for further information.
   *
   * @category Init
   * @param initConfiguration - Configuration options of the SDK
   * @param initContext - Context to set at initialization, such as user and account information
   * @example
   * ```ts
   * datadogRum.init(
   *   {
   *     applicationId: '<DATADOG_APPLICATION_ID>',
   *     clientToken: '<DATADOG_CLIENT_TOKEN>',
   *     site: '<DATADOG_SITE>',
   *     // ...
   *   },
   *   {
   *     user: { id: '<USER_ID>', name: '<USER_NAME>' },
   *   }
   * )
   * ```
   */
  init: (initConfiguration: RumInitConfiguration, initContext?: InitContext) => void

  /**
   * Set the tracking consent of the current user.
   *
   * Data will be sent only if it is set to "granted". This value won't be stored by the library
   * across page loads: you will need to call this method or set the appropriate `trackingConsent`
   * field in the init() method at each page load.
   *
   * If this method is called before the init() method, the provided value will take precedence
   * over the one provided as initialization parameter.
   *
   * See [User tracking consent](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#user-tracking-consent) for further information.
   *
   * @category Privacy
   * @param trackingConsent - The user tracking consent
   */
  setTrackingConsent: (trackingConsent: TrackingConsent) => void

  /**
   * Set View Name.
   *
   * Enable to manually change the name of the current view.
   * See [Override default RUM view names](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#override-default-rum-view-names) for further information.
   *
   * @category Context - View
   * @param name - Name of the view
   */
  setViewName: (name: string) => void

  /**
   * Set the attributes of the current view, stored in `@context`.
   *
   * Replaces the attributes previously set on the current view.
   *
   * @category Context - View
   * @param attributes - Attributes of the view
   */
  setViewAttributes: (attributes: Context) => void

  /**
   * Set or update an attribute of the current view, stored in `@context.<key>`.
   *
   * @category Context - View
   * @param key - Key of the attribute
   * @param value - Value of the attribute
   */
  addViewAttribute: (key: string, value: any) => void

  /**
   * Get the attributes of the current view.
   *
   * @category Context - View
   */
  getViewAttributes: () => Context

  /**
   * Set View Context.
   *
   * @category Context - View
   * @deprecated Use {@link setViewAttributes} instead.
   * @param context - Context of the view
   */
  setViewContext: (context: Context) => void

  /**
   * Set View Context Property.
   *
   * @category Context - View
   * @deprecated Use {@link addViewAttribute} instead.
   * @param key - key of the property
   * @param value - value of the property
   */
  setViewContextProperty: (key: string, value: any) => void

  /**
   * Get View Context.
   *
   * @category Context - View
   * @deprecated Use {@link getViewAttributes} instead.
   */
  getViewContext(): Context

  /**
   * [Internal API] Get the internal SDK context
   *
   * @internal
   */
  getInternalContext: (startTime?: number) => RumInternalContext | undefined

  /**
   * Get the init configuration
   *
   * @category Init
   * @returns RumInitConfiguration | undefined
   */
  getInitConfiguration: () => RumInitConfiguration | undefined

  /**
   * Add a plugin after init(), for example from an SDK that loads separately and attaches itself
   * to RUM. The plugin gets the same options as the plugins passed to init(), with these
   * differences:
   * - It can't abort the initialization: if its `onInit` returns `false`, only its own `onRumStart`
   * is skipped. It shouldn't edit the init configuration, which may already be applied.
   * - If it's added before init() has accepted the configuration, it starts then, and RUM waits for
   * its `onInit` before starting, as for the plugins passed to init().
   * - If it's added after that, RUM doesn't wait for it, so it misses the events assembled before
   * its hooks are registered.
   * - It's ignored, with a warning, if a plugin with the same name was already added or passed to
   * init().
   *
   * The plugins API is unstable and experimental, and may change without notice. Please use only
   * plugins provided by Datadog matching the version of the SDK you are using.
   *
   * @category Init
   * @experimental
   * @param plugin - The plugin to add
   * @example
   * ```ts
   * // In an SDK that loads separately, once the RUM Browser SDK has loaded
   * window.DD_RUM.onReady(() => {
   *   window.DD_RUM.addPlugin(plugin)
   * })
   * ```
   * @hidden
   */
  addPlugin: (plugin: RumPlugin) => void

  /**
   * Add a custom action, stored in `@action`
   *
   * See [Send RUM Custom Actions](https://docs.datadoghq.com/real_user_monitoring/guide/send-rum-custom-actions) for further information.
   *
   * @category Data Collection
   * @param name - Name of the action
   * @param attributes - Attributes of the action
   */
  addAction: (name: string, attributes?: object) => void

  /**
   * Capture the caller's stack to attribute clicks on this element and its descendants.
   * Call from the microfrontend's browser bundle after its container mounts or hydrates.
   * Can be called before init(). Repeated calls replace the element's registration.
   * Clicks use the closest registered ancestor, including across shadow roots,
   * and retain the stack captured at pointerdown through action completion.
   *
   * @category Context - Action
   * @param element - Element to associate with the caller's stack
   * @example
   * ```ts
   * const container = document.getElementById('checkout')
   * if (container) {
   *   datadogRum.attachElementStack(container)
   * }
   * ```
   */
  attachElementStack: (element: Element) => void

  /**
   * Start tracking a custom action.
   *
   * Call {@link stopAction} with the same name (and optional `actionKey`) to send a RUM action event
   * with the elapsed duration. Errors and resources triggered between start and stop are associated
   * with the action.
   *
   * @category Data Collection
   * @param name - Name of the action
   * @param options - Options of the action (@default type: 'custom')
   * @example
   * ```ts
   * datadogRum.startAction('checkout', { context: { cartId: 'abc' } })
   * // ... user completes checkout
   * datadogRum.stopAction('checkout')
   * ```
   */
  startAction: (name: string, options?: ActionOptions) => void

  /**
   * Stop tracking a custom action started with {@link startAction}.
   *
   * Sends a RUM action event with the elapsed duration since the matching start call. Context from
   * start and stop calls is merged into the event.
   *
   * @category Data Collection
   * @param name - Name of the action
   * @param options - Options of the action
   */
  stopAction: (name: string, options?: ActionOptions) => void

  /**
   * Start tracking a resource manually.
   *
   * Use this for network activity that the SDK cannot automatically instrument. Call {@link stopResource}
   * with the same URL (and optional `key`) to send a RUM resource event with the elapsed duration.
   *
   * @category Data Collection
   * @param url - URL of the resource
   * @param options - Options of the resource (@default type: 'other')
   * @example
   * ```ts
   * datadogRum.startResource('https://api.example.com/users', { type: 'fetch', method: 'POST' })
   * // ... perform the request
   * datadogRum.stopResource('https://api.example.com/users', { statusCode: 201 })
   * ```
   */
  startResource: (url: string, options?: ResourceOptions) => void

  /**
   * Stop tracking a resource started with {@link startResource}.
   *
   * Sends a RUM resource event with the elapsed duration since the matching start call. Context from
   * start and stop calls is merged into the event.
   *
   * @category Data Collection
   * @param url - URL of the resource
   * @param options - Options of the resource
   */
  stopResource: (url: string, options?: ResourceStopOptions) => void

  /**
   * Add a custom error, stored in `@error`.
   *
   * See [Send RUM Custom Actions](https://docs.datadoghq.com/real_user_monitoring/guide/send-rum-custom-actions) for further information.
   *
   * @category Data Collection
   * @param error - Error. Favor sending a [Javascript Error](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error) to have a stack trace attached to the error event.
   * @param attributes - Attributes of the error
   */
  addError: (error: unknown, attributes?: object) => void

  /**
   * Add a custom timing relative to the start of the current view,
   * stored in `@view.custom_timings.<timing_name>`
   *
   * Note: passing a relative time is discouraged since it is actually used as-is but displayed relative to the view start.
   * We currently don't provide a way to retrieve the view start time, so it can be challenging to provide a timing relative to the view start.
   * see https://github.com/DataDog/browser-sdk/issues/2552
   *
   * @category Data Collection
   * @param name - Name of the custom timing
   * @param [time] - Epoch timestamp of the custom timing (if not set, will use current time)
   */
  addTiming: (name: string, time?: number) => void

  /**
   * [Experimental] Manually set the current view's loading time.
   *
   * Call this method when the view has finished loading. The loading time is computed as the
   * elapsed time since the view started. Each call replaces any previously set value (last-call-wins).
   *
   * @category Data Collection
   */
  addViewLoadingTime: () => void

  /**
   * [Experimental] Manually set the current view's loading time.
   *
   * @category Data Collection
   * @deprecated Use {@link addViewLoadingTime} instead.
   */
  setViewLoadingTime: () => void

  /**
   * Set the attributes added to all events, stored in `@context`.
   *
   * Replaces the attributes previously set.
   *
   * See [Global context](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#global-context) for further information.
   *
   * @category Context - Global Context
   * @param attributes - Attributes to add to all events
   * @example
   * ```ts
   * datadogRum.setAttributes({ team: 'checkout' })
   * ```
   */
  setAttributes: (attributes: Context) => void

  /**
   * Get the attributes added to all events.
   *
   * See [Global context](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#global-context) for further information.
   *
   * @category Context - Global Context
   */
  getAttributes: () => Context

  /**
   * Set or update an attribute added to all events, stored in `@context.<key>`.
   *
   * See [Global context](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#global-context) for further information.
   *
   * @category Context - Global Context
   * @param key - Key of the attribute
   * @param value - Value of the attribute
   */
  addAttribute: (key: any, value: any) => void

  /**
   * Remove an attribute added to all events.
   *
   * See [Global context](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#global-context) for further information.
   *
   * @category Context - Global Context
   * @param key - Key of the attribute to remove
   */
  removeAttribute: (key: any) => void

  /**
   * Clear the attributes added to all events.
   *
   * See [Global context](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#global-context) for further information.
   *
   * @category Context - Global Context
   */
  clearAttributes: () => void

  /**
   * Set the global context information to all events, stored in `@context`
   *
   * @category Context - Global Context
   * @deprecated Use {@link setAttributes} instead.
   * @param context - Global context
   */
  setGlobalContext: (context: Context) => void

  /**
   * Get the global Context
   *
   * @category Context - Global Context
   * @deprecated Use {@link getAttributes} instead.
   */
  getGlobalContext: () => Context

  /**
   * Set or update a global context property, stored in `@context.<key>`
   *
   * @category Context - Global Context
   * @deprecated Use {@link addAttribute} instead.
   * @param key - Key of the property
   * @param value - Value of the property
   */
  setGlobalContextProperty: (key: any, value: any) => void

  /**
   * Remove a global context property
   *
   * @category Context - Global Context
   * @deprecated Use {@link removeAttribute} instead.
   */
  removeGlobalContextProperty: (key: any) => void

  /**
   * Clear the global context
   *
   * @category Context - Global Context
   * @deprecated Use {@link clearAttributes} instead.
   */
  clearGlobalContext(): void

  /**
   * Set user information to all events, stored in `@usr`
   *
   * See [User session](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#user-session) for further information.
   *
   * @category Context - User
   * @param newUser - User information
   * @example
   * ```ts
   * datadogRum.setUserInfo({ id: '1234', name: 'John Doe', email: 'john@doe.com' })
   * ```
   */
  setUserInfo: (newUser: User & { id: string }) => void

  /**
   * Get user information
   *
   * See [User session](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#user-session) for further information.
   *
   * @category Context - User
   * @returns User information
   */
  getUserInfo: () => Context

  /**
   * Set or update a user attribute, stored in `@usr.<key>`
   *
   * See [User session](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#user-session) for further information.
   *
   * @category Context - User
   * @param key - Key of the attribute
   * @param value - Value of the attribute
   */
  addUserAttribute: (key: any, value: any) => void

  /**
   * Remove a user attribute
   *
   * See [User session](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#user-session) for further information.
   *
   * @category Context - User
   * @param key - Key of the attribute to remove
   */
  removeUserAttribute: (key: any) => void

  /**
   * Clear all user information
   *
   * See [User session](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#user-session) for further information.
   *
   * @category Context - User
   */
  clearUserInfo: () => void

  /**
   * Set account information to all events, stored in `@account`
   *
   * @category Context - Account
   * @param newAccount - Account information
   */
  setAccountInfo: (newAccount: Account) => void

  /**
   * Get account information
   *
   * @category Context - Account
   * @returns Account information
   */
  getAccountInfo: () => Context

  /**
   * Set or update an account attribute, stored in `@account.<key>`
   *
   * @category Context - Account
   * @param key - Key of the attribute
   * @param value - Value of the attribute
   */
  addAccountAttribute: (key: string, value: any) => void

  /**
   * Remove an account attribute
   *
   * @category Context - Account
   * @param key - Key of the attribute to remove
   */
  removeAccountAttribute: (key: string) => void

  /**
   * Clear all account information
   *
   * @category Context - Account
   */
  clearAccountInfo: () => void

  /**
   * Set user information to all events, stored in `@usr`
   *
   * @category Context - User
   * @deprecated Use {@link setUserInfo} instead.
   * @param newUser - User information
   */
  setUser(newUser: User & { id: string }): void

  /**
   * Set user information to all events, stored in `@usr`
   *
   * @category Context - User
   * @deprecated Use {@link setUserInfo} instead, and specify a user id.
   * @param newUser - User information with optional id
   */
  setUser(newUser: User): void

  /**
   * Get user information
   *
   * @category Context - User
   * @deprecated Use {@link getUserInfo} instead.
   * @returns User information
   */
  getUser: () => Context

  /**
   * Set or update the user property, stored in `@usr.<key>`
   *
   * @category Context - User
   * @deprecated Use {@link addUserAttribute} instead.
   * @param key - Key of the property
   * @param property - Value of the property
   */
  setUserProperty: (key: any, property: any) => void

  /**
   * Remove a user property
   *
   * @category Context - User
   * @deprecated Use {@link removeUserAttribute} instead.
   * @param key - Key of the property to remove
   */
  removeUserProperty: (key: any) => void

  /**
   * Clear all user information
   *
   * @category Context - User
   * @deprecated Use {@link clearUserInfo} instead.
   */
  clearUser: () => void

  /**
   * Set account information to all events, stored in `@account`
   *
   * @category Context - Account
   * @deprecated Use {@link setAccountInfo} instead.
   * @param newAccount - Account information
   */
  setAccount: (newAccount: Account) => void

  /**
   * Get account information
   *
   * @category Context - Account
   * @deprecated Use {@link getAccountInfo} instead.
   * @returns Account information
   */
  getAccount: () => Context

  /**
   * Set or update the account property, stored in `@account.<key>`
   *
   * @category Context - Account
   * @deprecated Use {@link addAccountAttribute} instead.
   * @param key - Key of the property
   * @param property - Value of the property
   */
  setAccountProperty: (key: string, property: any) => void

  /**
   * Remove an account property
   *
   * @category Context - Account
   * @deprecated Use {@link removeAccountAttribute} instead.
   * @param key - Key of the property to remove
   */
  removeAccountProperty: (key: string) => void

  /**
   * Clear all account information
   *
   * @category Context - Account
   * @deprecated Use {@link clearAccountInfo} instead.
   */
  clearAccount: () => void
  /**
   * Start a view manually.
   * Enable to manual start a view, use `trackViewsManually: true` init parameter and call `startView()` to create RUM views and be aligned with how you’ve defined them in your SPA application routing.
   *
   * See [Override default RUM view names](https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#override-default-rum-view-names) for further information.
   *
   * Context - @category Data Collection
   *
   * @param nameOrOptions - The view name, or a {@link ViewOptions} object to configure the view
   */
  startView(nameOrOptions?: string | ViewOptions): void

  /**
   * Get the id of the current session, even when the session is not sampled.
   *
   * Returns `undefined` before init(), and when there is no active session.
   *
   * @category Session
   */
  getCurrentSessionId: () => string | undefined

  /**
   * Stop the session. A new session will start at the next user interaction with the page.
   *
   * @category Session
   */
  stopSession(): void

  /**
   * Add a feature flag evaluation,
   * stored in `@feature_flags.<feature_flag_key>`
   *
   * We recommend enabling the intake request compression when using feature flags `compressIntakeRequests: true`.
   *
   * See [Feature Flag Tracking](https://docs.datadoghq.com/real_user_monitoring/feature_flag_tracking/) for further information.
   *
   * @category Data Collection
   * @param key - The key of the feature flag.
   * @param value - The value of the feature flag.
   */
  addFeatureFlagEvaluation: (key: string, value: any) => void

  /**
   * Get the Session Replay Link.
   *
   * See [Connect Session Replay To Your Third-Party Tools](https://docs.datadoghq.com/real_user_monitoring/guide/connect-session-replay-to-your-third-party-tools) for further information.
   *
   * @category Session Replay
   */
  getSessionReplayLink: () => string | undefined

  /**
   * Start Session Replay recording.
   * Enable to conditionally start the recording, use the `startSessionReplayRecordingManually:true` init parameter and call `startSessionReplayRecording()`
   *
   * See [Browser Session Replay](https://docs.datadoghq.com/real_user_monitoring/session_replay/browser) for further information.
   *
   * @category Session Replay
   */
  startSessionReplayRecording: (options?: StartRecordingOptions) => void

  /**
   * Stop Session Replay recording.
   *
   * See [Browser Session Replay](https://docs.datadoghq.com/real_user_monitoring/session_replay/browser) for further information.
   *
   * @category Session Replay
   */
  stopSessionReplayRecording: () => void

  /**
   * Add a custom duration vital
   *
   * @category Vital - Duration
   * @param name - Name of the custom vital
   * @param options - Options for the custom vital (startTime, duration, context, description)
   */
  addDurationVital: (name: string, options: AddDurationVitalOptions) => void

  /**
   * Start a custom duration vital.
   *
   * If you plan to have multiple durations for the same vital, use the `vitalKey` option to
   * differentiate them. Provide the same key when calling `stopDurationVital`.
   *
   * @category Vital - Duration
   * @param name - Name of the custom vital
   * @param options - Options for the custom vital (vitalKey, context, description)
   * @example
   * ```ts
   * // Simple usage
   * datadogRum.startDurationVital('my-vital')
   * datadogRum.stopDurationVital('my-vital')
   *
   * // Multiple simultaneous vitals with the same name
   * const key = crypto.randomUUID()
   * datadogRum.startDurationVital('my-vital', { vitalKey: key })
   * datadogRum.stopDurationVital('my-vital', { vitalKey: key })
   * ```
   */
  startDurationVital: (name: string, options?: DurationVitalOptions) => void

  /**
   * Stop a custom duration vital
   *
   * @category Vital - Duration
   * @param name - Name of the custom vital
   * @param options - Options for the custom vital (vitalKey, context, description)
   */
  stopDurationVital: (name: string, options?: DurationVitalOptions) => void

  /**
   * Start an operation.
   *
   * Call {@link succeedOperation} or {@link failOperation} with the same name (and optional
   * `operationKey`) to send a RUM vital event marking the end of the operation.
   *
   * @category Vital - Operation
   * @param name - Name of the operation
   * @param options - Options for the operation (operationKey, context, description)
   * @example
   * ```ts
   * datadogRum.startOperation('checkout')
   * // ... perform the operation
   * datadogRum.succeedOperation('checkout')
   * ```
   */
  startOperation: (name: string, options?: OperationOptions) => void

  /**
   * Mark an operation as successful.
   *
   * Sends a RUM vital event marking the end of the operation started with {@link startOperation}.
   *
   * @category Vital - Operation
   * @param name - Name of the operation
   * @param options - Options for the operation (operationKey, context, description)
   */
  succeedOperation: (name: string, options?: OperationOptions) => void

  /**
   * Mark an operation as failed.
   *
   * Sends a RUM vital event marking the end of the operation started with {@link startOperation}.
   *
   * @category Vital - Operation
   * @param name - Name of the operation
   * @param failureReason - Reason for the failure
   * @param options - Options for the operation (operationKey, context, description)
   */
  failOperation: (name: string, failureReason: FailureReason, options?: OperationOptions) => void

  /**
   * Start a feature operation.
   *
   * @category Vital - Feature Operation
   * @deprecated Use {@link startOperation} instead.
   * @param name - Name of the operation
   * @param options - Options for the operation (operationKey, context, description)
   */
  startFeatureOperation: (name: string, options?: FeatureOperationOptions) => void

  /**
   * Mark a feature operation as successful.
   *
   * @category Vital - Feature Operation
   * @deprecated Use {@link succeedOperation} instead.
   * @param name - Name of the operation
   * @param options - Options for the operation (operationKey, context, description)
   */
  succeedFeatureOperation: (name: string, options?: FeatureOperationOptions) => void

  /**
   * Mark a feature operation as failed.
   *
   * @category Vital - Feature Operation
   * @deprecated Use {@link failOperation} instead.
   * @param name - Name of the operation
   * @param failureReason - Reason for the failure
   * @param options - Options for the operation (operationKey, context, description)
   */
  failFeatureOperation: (name: string, failureReason: FailureReason, options?: FeatureOperationOptions) => void

  /**
   * List of default headers used by the {@link RumInitConfiguration.trackResourceHeaders | trackResourceHeaders} option.
   *
   * @deprecated You can now omit `name` from a MatchHeader entry to include default headers.
   */
  DEFAULT_TRACKED_RESOURCE_HEADERS: typeof DEFAULT_TRACKED_RESOURCE_HEADERS
}

export interface RecorderApi {
  start: (options?: StartRecordingOptions) => void
  stop: () => void
  onRumStart: (
    lifeCycle: LifeCycle,
    configuration: RumConfiguration,
    sessionManager: SessionManager,
    viewHistory: ViewHistory,
    deflateWorker: DeflateWorker | undefined,
    telemetry: Telemetry
  ) => void
  isRecording: () => boolean
  getReplayStats: (viewId: string) => ReplayStats | undefined
  getSessionReplayLink: () => string | undefined
}

export interface ProfilerApi {
  stop: () => void
  onRumStart: (
    lifeCycle: LifeCycle,
    hooks: Hooks,
    configuration: RumConfiguration,
    sessionManager: SessionManager,
    viewHistory: ViewHistory,
    createEncoder: (streamId: DeflateEncoderStreamId) => Encoder
  ) => void
}

export interface RumPublicApiOptions {
  ignoreInitIfSyntheticsWillInjectRum?: boolean
  startDeflateWorker?: (
    configuration: RumConfiguration,
    source: string,
    onInitializationFailure: () => void
  ) => DeflateWorker | undefined
  createDeflateEncoder?: (worker: DeflateWorker, streamId: DeflateEncoderStreamId) => DeflateEncoder
  sdkName?: SdkName
  createSessionStore?: SessionStoreFactory
}

export interface Strategy {
  init: (
    initConfiguration: RumInitConfiguration,
    publicApi: RumPublicApi,
    errorStack?: string,
    initContext?: InitContext
  ) => void
  initConfiguration: RumInitConfiguration | undefined
  addPlugin: (plugin: RumPlugin) => void
  getInternalContext: StartRumResult['getInternalContext']
  stopSession: StartRumResult['stopSession']
  addTiming: StartRumResult['addTiming']
  setLoadingTime: StartRumResult['setLoadingTime']
  startView: StartRumResult['startView']
  setViewName: StartRumResult['setViewName']

  setViewContext: StartRumResult['setViewContext']
  setViewContextProperty: StartRumResult['setViewContextProperty']
  getViewContext: StartRumResult['getViewContext']

  globalContext: ContextManager
  userContext: ContextManager
  accountContext: ContextManager

  attachElementStack: StartRumResult['attachElementStack']
  addAction: StartRumResult['addAction']
  startAction: StartRumResult['startAction']
  stopAction: StartRumResult['stopAction']
  startResource: StartRumResult['startResource']
  stopResource: StartRumResult['stopResource']
  addError: StartRumResult['addError']
  addFeatureFlagEvaluation: StartRumResult['addFeatureFlagEvaluation']
  startDurationVital: StartRumResult['startDurationVital']
  stopDurationVital: StartRumResult['stopDurationVital']
  addDurationVital: StartRumResult['addDurationVital']
  addOperationStepVital: StartRumResult['addOperationStepVital']
}

export function makeRumPublicApi(
  recorderApi: RecorderApi,
  profilerApi: ProfilerApi,
  options: RumPublicApiOptions = {}
): RumPublicApi {
  const trackingConsentState = createTrackingConsentState()
  let startedSessionManager: SessionManager | undefined
  // RUM only collects console errors
  const bufferedData = startBufferingData([ConsoleApiName.error])

  let strategy = createPreStartStrategy(
    options,
    trackingConsentState,
    (configuration, sessionManager, deflateWorker, initialViewOptions, telemetry, hooks) => {
      startedSessionManager = sessionManager
      const createEncoder =
        deflateWorker && options.createDeflateEncoder
          ? (streamId: DeflateEncoderStreamId) => options.createDeflateEncoder!(deflateWorker, streamId)
          : createIdentityEncoder

      const startRumResult = mockable(startRum)(
        configuration,
        sessionManager,
        recorderApi,
        profilerApi,
        initialViewOptions,
        createEncoder,
        bufferedData.observable,
        telemetry,
        hooks,
        options.sdkName
      )

      recorderApi.onRumStart(
        startRumResult.lifeCycle,
        configuration,
        sessionManager,
        startRumResult.viewHistory,
        deflateWorker,
        startRumResult.telemetry
      )

      profilerApi.onRumStart(
        startRumResult.lifeCycle,
        startRumResult.hooks,
        configuration,
        sessionManager,
        startRumResult.viewHistory,
        createEncoder
      )

      strategy = createPostStartStrategy(strategy, startRumResult)

      callPluginsOnRumStart(configuration.plugins, {
        addEvent: startRumResult.addEvent,
        addError: startRumResult.addError,
        sessionManager,
      })

      return startRumResult
    }
  )
  const getStrategy = () => strategy

  const startView: {
    (name?: string): void
    (options: ViewOptions): void
  } = (options?: string | ViewOptions) => {
    const handlingStack = createHandlingStack('view')
    callMonitored(() => {
      const sanitizedOptions = typeof options === 'object' ? options : { name: options }
      strategy.startView({
        ...sanitizedOptions,
        name: sanitizeStringOption(sanitizedOptions.name, 'view name'),
        service: sanitizeStringOption(sanitizedOptions.service, 'view service'),
        version: sanitizeStringOption(sanitizedOptions.version, 'view version'),
        handlingStack,
      })
      addTelemetryUsage({ feature: 'start-view' })
    })
  }

  const startOperation: RumPublicApi['startOperation'] = (name, options) => {
    const handlingStack = createHandlingStack('vital')
    callMonitored(() => {
      addTelemetryUsage({ feature: 'add-operation-step-vital', action_type: 'start' })
      strategy.addOperationStepVital(name, 'start', { ...options, handlingStack })
    })
  }

  const succeedOperation: RumPublicApi['succeedOperation'] = monitor((name, options) => {
    addTelemetryUsage({ feature: 'add-operation-step-vital', action_type: 'succeed' })
    strategy.addOperationStepVital(name, 'end', options)
  })

  const failOperation: RumPublicApi['failOperation'] = monitor((name, failureReason, options) => {
    addTelemetryUsage({ feature: 'add-operation-step-vital', action_type: 'fail' })
    strategy.addOperationStepVital(name, 'end', options, failureReason)
  })

  const addViewLoadingTime = monitor(() => {
    const callTimestamp = timeStampNow()
    strategy.setLoadingTime(callTimestamp)
    addTelemetryUsage({
      feature: 'addViewLoadingTime',
    })
  })

  const setViewAttributes = monitor((attributes: Context) => {
    strategy.setViewContext(attributes)
    addTelemetryUsage({ feature: 'set-view-context' })
  })

  const addViewAttribute = monitor((key: string, value: any) => {
    strategy.setViewContextProperty(key, value)
    addTelemetryUsage({ feature: 'set-view-context-property' })
  })

  const getViewAttributes = monitor(() => {
    addTelemetryUsage({ feature: 'set-view-context-property' })
    return strategy.getViewContext()
  })

  const setAttributes = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.setContext,
    'set-global-context'
  )

  const getAttributes = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.getContext,
    'get-global-context'
  )

  const addAttribute = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.setContextProperty,
    'set-global-context-property'
  )

  const removeAttribute = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.removeContextProperty,
    'remove-global-context-property'
  )

  const clearAttributes = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.clearContext,
    'clear-global-context'
  )

  const setUserInfo = defineContextMethod(
    getStrategy,
    CustomerContextKey.userContext,
    ContextManagerMethod.setContext,
    'set-user'
  )

  const getUserInfo = defineContextMethod(
    getStrategy,
    CustomerContextKey.userContext,
    ContextManagerMethod.getContext,
    'get-user'
  )

  const addUserAttribute = defineContextMethod(
    getStrategy,
    CustomerContextKey.userContext,
    ContextManagerMethod.setContextProperty,
    'set-user-property'
  )

  const removeUserAttribute = defineContextMethod(
    getStrategy,
    CustomerContextKey.userContext,
    ContextManagerMethod.removeContextProperty,
    'remove-user-property'
  )

  const clearUserInfo = defineContextMethod(
    getStrategy,
    CustomerContextKey.userContext,
    ContextManagerMethod.clearContext,
    'clear-user'
  )

  const setAccountInfo = defineContextMethod(
    getStrategy,
    CustomerContextKey.accountContext,
    ContextManagerMethod.setContext,
    'set-account'
  )

  const getAccountInfo = defineContextMethod(
    getStrategy,
    CustomerContextKey.accountContext,
    ContextManagerMethod.getContext,
    'get-account'
  )

  const addAccountAttribute = defineContextMethod(
    getStrategy,
    CustomerContextKey.accountContext,
    ContextManagerMethod.setContextProperty,
    'set-account-property'
  )

  const removeAccountAttribute = defineContextMethod(
    getStrategy,
    CustomerContextKey.accountContext,
    ContextManagerMethod.removeContextProperty,
    'remove-account-property'
  )

  const clearAccountInfo = defineContextMethod(
    getStrategy,
    CustomerContextKey.accountContext,
    ContextManagerMethod.clearContext,
    'clear-account'
  )

  const rumPublicApi: RumPublicApi = makePublicApi<RumPublicApi>({
    init: (initConfiguration, initContext) => {
      const errorStack = new Error().stack
      callMonitored(() => strategy.init(initConfiguration, rumPublicApi, errorStack, initContext))
    },

    setTrackingConsent: monitor((trackingConsent) => {
      trackingConsentState.update(trackingConsent)
      addTelemetryUsage({ feature: 'set-tracking-consent', tracking_consent: trackingConsent })
    }),

    setViewName: monitor((name: string) => {
      strategy.setViewName(sanitizeStringOption(name, 'view name')!)
      addTelemetryUsage({ feature: 'set-view-name' })
    }),

    setViewAttributes,
    addViewAttribute,
    getViewAttributes,

    getInternalContext: monitor((startTime) => strategy.getInternalContext(startTime)),

    getInitConfiguration: monitor(() => deepClone(strategy.initConfiguration)),

    addPlugin: monitor((plugin: RumPlugin) => strategy.addPlugin(plugin)),

    attachElementStack: (element) => {
      const stack = createHandlingStack('element')
      callMonitored(() => {
        addTelemetryUsage({ feature: 'attach-element-stack' })
        if (!(element instanceof Element)) {
          display.warn(`Invalid element provided (expected an Element, got ${typeof element}). Ignoring.`)
          return
        }
        if (stack?.includes('\n')) {
          strategy.attachElementStack(element, stack)
        }
      })
    },

    addAction: (name, attributes) => {
      const handlingStack = createHandlingStack('action')

      callMonitored(() => {
        strategy.addAction({
          name: sanitize(name)!,
          context: sanitize(attributes) as Context,
          startClocks: clocksNow(),
          type: ActionType.CUSTOM,
          handlingStack,
        })
        addTelemetryUsage({ feature: 'add-action' })
      })
    },

    startAction: monitor((name, options) => {
      addTelemetryUsage({ feature: 'start-action' })
      strategy.startAction(sanitize(name)!, {
        type: sanitize(options?.type) as ActionType | undefined,
        context: sanitize(options?.context) as Context,
        actionKey: options?.actionKey,
      })
    }),

    stopAction: monitor((name, options) => {
      addTelemetryUsage({ feature: 'stop-action' })
      strategy.stopAction(sanitize(name)!, {
        type: sanitize(options?.type) as ActionType | undefined,
        context: sanitize(options?.context) as Context,
        actionKey: options?.actionKey,
      })
    }),

    startResource: monitor((url, options) => {
      addTelemetryUsage({ feature: 'start-resource' })
      strategy.startResource(sanitize(url)!, {
        type: sanitize(options?.type) as ResourceType | undefined,
        method: sanitize(options?.method) as string | undefined,
        context: sanitize(options?.context) as Context,
        // TODO: remove resourceKey in the next major version (RUM-19580).
        resourceKey: options?.key ?? options?.resourceKey,
        tracing: options?.tracing,
      })
    }),

    stopResource: monitor((url, options) => {
      addTelemetryUsage({ feature: 'stop-resource' })
      strategy.stopResource(sanitize(url)!, {
        type: sanitize(options?.type) as ResourceType | undefined,
        statusCode: options?.statusCode,
        size: options?.size,
        context: sanitize(options?.context) as Context,
        // TODO: remove resourceKey in the next major version (RUM-19580).
        resourceKey: options?.key ?? options?.resourceKey,
        tracing: options?.tracing,
      })
    }),

    addError: (error, attributes) => {
      const handlingStack = createHandlingStack('error')
      callMonitored(() => {
        strategy.addError({
          error, // Do not sanitize error here, it is needed unserialized by computeRawError()
          handlingStack,
          context: sanitize(attributes) as Context,
          startClocks: clocksNow(),
        })
        addTelemetryUsage({ feature: 'add-error' })
      })
    },

    addTiming: monitor((name, time) => {
      // TODO: next major decide to drop relative time support or update its behaviour
      strategy.addTiming(sanitize(name)!, time as RelativeTime | TimeStamp | undefined)
    }),

    addViewLoadingTime,

    setAttributes,
    getAttributes,
    addAttribute,
    removeAttribute,
    clearAttributes,

    setUserInfo,
    getUserInfo,
    addUserAttribute,
    removeUserAttribute,
    clearUserInfo,
    setAccountInfo,
    getAccountInfo,
    addAccountAttribute,
    removeAccountAttribute,
    clearAccountInfo,

    // Deprecated aliases, kept for backwards compatibility.
    // TODO: remove in the next major version (RUM-19580).
    setViewLoadingTime: addViewLoadingTime,
    setViewContext: setViewAttributes,
    setViewContextProperty: addViewAttribute,
    getViewContext: getViewAttributes,
    setGlobalContext: setAttributes,
    getGlobalContext: getAttributes,
    setGlobalContextProperty: addAttribute,
    removeGlobalContextProperty: removeAttribute,
    clearGlobalContext: clearAttributes,
    setUser: setUserInfo,
    getUser: getUserInfo,
    setUserProperty: addUserAttribute,
    removeUserProperty: removeUserAttribute,
    clearUser: clearUserInfo,
    setAccount: setAccountInfo,
    getAccount: getAccountInfo,
    setAccountProperty: addAccountAttribute,
    removeAccountProperty: removeAccountAttribute,
    clearAccount: clearAccountInfo,

    startView,

    getCurrentSessionId: monitor(() => startedSessionManager?.findSession()?.id),

    stopSession: monitor(() => {
      strategy.stopSession()
      addTelemetryUsage({ feature: 'stop-session' })
    }),

    addFeatureFlagEvaluation: monitor((key, value) => {
      strategy.addFeatureFlagEvaluation(sanitize(key)!, sanitize(value))
      addTelemetryUsage({ feature: 'add-feature-flag-evaluation' })
    }),

    getSessionReplayLink: monitor(() => recorderApi.getSessionReplayLink()),

    startSessionReplayRecording: monitor((options?: StartRecordingOptions) => {
      recorderApi.start(options)
      addTelemetryUsage({ feature: 'start-session-replay-recording', force: options?.force })
    }),

    stopSessionReplayRecording: monitor(() => recorderApi.stop()),

    addDurationVital: (name, options) => {
      const handlingStack = createHandlingStack('vital')
      callMonitored(() => {
        addTelemetryUsage({ feature: 'add-duration-vital' })
        strategy.addDurationVital({
          id: generateUUID(),
          name: sanitize(name)!,
          type: VitalType.DURATION,
          startClocks: timeStampToClocks(options.startTime as TimeStamp),
          duration: options.duration as Duration,
          context: sanitize(options?.context) as Context,
          description: sanitize(options?.description) as string | undefined,
          handlingStack,
        })
      })
    },

    startDurationVital: (name, options) => {
      const handlingStack = createHandlingStack('vital')
      callMonitored(() => {
        addTelemetryUsage({ feature: 'start-duration-vital' })
        strategy.startDurationVital(sanitize(name)!, {
          vitalKey: options?.vitalKey,
          context: sanitize(options?.context) as Context,
          description: sanitize(options?.description) as string | undefined,
          handlingStack,
        })
      })
    },

    stopDurationVital: monitor((name, options) => {
      addTelemetryUsage({ feature: 'stop-duration-vital' })
      strategy.stopDurationVital(sanitize(name)!, {
        vitalKey: options?.vitalKey,
        context: sanitize(options?.context) as Context,
        description: sanitize(options?.description) as string | undefined,
      })
    }),

    startOperation,
    succeedOperation,
    failOperation,

    // Deprecated aliases — kept for backwards compatibility, forward to the renamed APIs above.
    // TODO: remove in the next major version (RUM-16921).
    startFeatureOperation: startOperation,
    succeedFeatureOperation: succeedOperation,
    failFeatureOperation: failOperation,

    DEFAULT_TRACKED_RESOURCE_HEADERS,
  })

  return rumPublicApi
}

function sanitizeStringOption(value: unknown, label: string): string | undefined {
  if (value === undefined) {
    return undefined
  }
  if (typeof value !== 'string') {
    display.warn(`Invalid ${label} provided (expected a string, got ${typeof value}). Ignoring.`)
    return undefined
  }
  return sanitize(value)
}

function createPostStartStrategy(preStartStrategy: Strategy, startRumResult: StartRumResult): Strategy {
  return {
    ...preStartStrategy,
    init: (initConfiguration: RumInitConfiguration) => {
      displayAlreadyInitializedError('DD_RUM', initConfiguration)
    },
    getInternalContext: startRumResult.getInternalContext,
    attachElementStack: startRumResult.attachElementStack,
    stopSession: startRumResult.stopSession,
    getViewContext: startRumResult.getViewContext,
    globalContext: startRumResult.globalContext,
    userContext: startRumResult.userContext,
    accountContext: startRumResult.accountContext,
  }
}
