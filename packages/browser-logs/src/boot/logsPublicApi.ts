import type { TrackingConsent, PublicApi, InitContext, ContextManager, Account, User } from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import {
  ContextManagerMethod,
  CustomerContextKey,
  addTelemetryUsage,
  makePublicApi,
  sanitize,
  displayAlreadyInitializedError,
  createTrackingConsentState,
  defineContextMethod,
  startBufferingData,
} from '@datadog/browser-core'
import { mockable, deepClone } from '@datadog/js-core/util'
import { monitor, callMonitored } from '@datadog/js-core/monitor'
import type { LogsInitConfiguration } from '../domain/configuration'
import type { HandlerType } from '../domain/logger'
import type { StatusType } from '../domain/logger/isAuthorized'
import { Logger } from '../domain/logger'
import { buildCommonContext } from '../domain/contexts/commonContext'
import { callPluginsMethod } from '../domain/plugins'
import type { InternalContext } from '../domain/contexts/internalContext'
import type { StartLogsResult } from './startLogs'
import { startLogs } from './startLogs'
import { createPreStartStrategy } from './preStartLogs'

export interface LoggerConfiguration {
  level?: StatusType
  handler?: HandlerType | HandlerType[]
  initialAttributes?: object
  /**
   * @deprecated Use {@link LoggerConfiguration.initialAttributes} instead.
   */
  context?: object
}

/**
 * Public API for the Logs browser SDK.
 *
 * See [Browser Log Collection](https://docs.datadoghq.com/logs/log_collection/javascript) for further information.
 *
 * @category Main
 */
export interface LogsPublicApi extends PublicApi {
  /**
   * The default logger
   *
   * @category Logger
   */
  logger: Logger

  /**
   * Init the Logs browser SDK.
   *
   * See [Browser Log Collection](https://docs.datadoghq.com/logs/log_collection/javascript) for further information.
   *
   * @category Init
   * @param initConfiguration - Configuration options of the SDK
   * @param initContext - Data to set at initialization, such as user and account information
   */
  init: (initConfiguration: LogsInitConfiguration, initContext?: InitContext) => void

  /**
   * Set the tracking consent of the current user.
   *
   * Logs will be sent only if it is set to "granted". This value won't be stored by the library
   * across page loads: you will need to call this method or set the appropriate `trackingConsent`
   * field in the init() method at each page load.
   *
   * If this method is called before the init() method, the provided value will take precedence
   * over the one provided as initialization parameter.
   *
   * See [User tracking consent](https://docs.datadoghq.com/logs/log_collection/javascript/#user-tracking-consent) for further information.
   *
   * @category Privacy
   * @param trackingConsent - The user tracking consent
   */
  setTrackingConsent: (trackingConsent: TrackingConsent) => void

  /**
   * Set the global attributes to all events, stored in `@context`
   * See [Global context](https://docs.datadoghq.com/logs/log_collection/javascript/#overwrite-context) for further information.
   *
   * @category Context - Global Context
   * @param attributes - Global attributes
   */
  setAttributes: (attributes: any) => void

  /**
   * Set the global context information to all events, stored in `@context`
   *
   * @category Context - Global Context
   * @deprecated Use {@link setAttributes} instead.
   * @param context - Global context
   */
  setGlobalContext: (context: any) => void

  /**
   * Get the global attributes
   *
   * See [Global context](https://docs.datadoghq.com/logs/log_collection/javascript/#overwrite-context) for further information.
   *
   * @category Context - Global Context
   */
  getAttributes: () => Context

  /**
   * Get the global Context
   *
   * @category Context - Global Context
   * @deprecated Use {@link getAttributes} instead.
   */
  getGlobalContext: () => Context

  /**
   * Set or update a global attribute, stored in `@context.<key>`
   *
   * See [Global context](https://docs.datadoghq.com/logs/log_collection/javascript/#overwrite-context) for further information.
   *
   * @category Context - Global Context
   * @param key - Key of the attribute
   * @param value - Value of the attribute
   */
  addAttribute: (key: any, value: any) => void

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
   * Remove a global attribute
   *
   * See [Global context](https://docs.datadoghq.com/logs/log_collection/javascript/#overwrite-context) for further information.
   *
   * @category Context - Global Context
   */
  removeAttribute: (key: any) => void

  /**
   * Remove a global context property
   *
   * @category Context - Global Context
   * @deprecated Use {@link removeAttribute} instead.
   */
  removeGlobalContextProperty: (key: any) => void

  /**
   * Clear the global attributes
   *
   * See [Global context](https://docs.datadoghq.com/logs/log_collection/javascript/#overwrite-context) for further information.
   *
   * @category Context - Global Context
   */
  clearAttributes: () => void

  /**
   * Clear the global context
   *
   * @category Context - Global Context
   * @deprecated Use {@link clearAttributes} instead.
   */
  clearGlobalContext: () => void

  /**
   * Set user information to all events, stored in `@usr`
   *
   * See [User session](https://docs.datadoghq.com/logs/log_collection/javascript/#user-context) for further information.
   *
   * @category Context - User
   * @param newUser - User information
   */
  setUser(newUser: User & { id: string }): void

  /**
   * Set user information to all events, stored in `@usr`
   *
   * @category Context - User
   * @deprecated You must specify a user id, favor using {@link setUser} instead
   * @param newUser - User information with optional id
   */
  setUser(newUser: User): void

  /**
   * Get user information
   *
   * See [User session](https://docs.datadoghq.com/logs/log_collection/javascript/#user-context) for further information.
   *
   * @category Context - User
   * @returns User information
   */
  getUser: () => Context

  /**
   * Set or update the user property, stored in `@usr.<key>`
   *
   * See [User session](https://docs.datadoghq.com/logs/log_collection/javascript/#user-context) for further information.
   *
   * @category Context - User
   * @param key - Key of the property
   * @param property - Value of the property
   */
  setUserProperty: (key: any, property: any) => void

  /**
   * Remove a user property
   *
   * @category Context - User
   * @param key - Key of the property to remove
   * @see [User session](https://docs.datadoghq.com/logs/log_collection/javascript/#user-context) for further information.
   */
  removeUserProperty: (key: any) => void

  /**
   * Clear all user information
   *
   * See [User session](https://docs.datadoghq.com/logs/log_collection/javascript/#user-context) for further information.
   *
   * @category Context - User
   */
  clearUser: () => void

  /**
   * Set account information to all events, stored in `@account`
   *
   * @category Context - Account
   * @param newAccount - Account information
   */
  setAccount: (newAccount: Account) => void

  /**
   * Get account information
   *
   * @category Context - Account
   * @returns Account information
   */
  getAccount: () => Context

  /**
   * Set or update the account property, stored in `@account.<key>`
   *
   * @category Context - Account
   * @param key - Key of the property
   * @param property - Value of the property
   */
  setAccountProperty: (key: string, property: any) => void

  /**
   * Remove an account property
   *
   * @category Context - Account
   * @param key - Key of the property to remove
   */
  removeAccountProperty: (key: string) => void

  /**
   * Clear all account information
   *
   * @category Context - Account
   * @returns Clear all account information
   */
  clearAccount: () => void

  /**
   * The Datadog browser logs SDK contains a default logger `DD_LOGS.logger`, but this API allows to create different ones.
   *
   * See [Define multiple loggers](https://docs.datadoghq.com/logs/log_collection/javascript/#define-multiple-loggers) for further information.
   *
   * @category Logger
   * @param name - Name of the logger
   * @param conf - Configuration of the logger (level, handler, initialAttributes)
   */
  createLogger: (name: string, conf?: LoggerConfiguration) => Logger

  /**
   * Get a logger
   *
   * See [Define multiple loggers](https://docs.datadoghq.com/logs/log_collection/javascript/#define-multiple-loggers) for further information.
   *
   * @category Logger
   * @param name - Name of the logger
   */
  getLogger: (name: string) => Logger | undefined

  /**
   * Get the init configuration
   *
   * @category Init
   * @returns The init configuration
   */
  getInitConfiguration: () => LogsInitConfiguration | undefined

  /**
   * [Internal API] Get the internal SDK context
   *
   * See [Access internal context](https://docs.datadoghq.com/logs/log_collection/javascript/#access-internal-context) for further information.
   *
   * @internal
   */
  getInternalContext: (startTime?: number) => InternalContext | undefined
}

export interface Strategy {
  init: (
    initConfiguration: LogsInitConfiguration,
    publicApi: LogsPublicApi,
    errorStack?: string,
    initContext?: InitContext
  ) => void
  initConfiguration: LogsInitConfiguration | undefined
  globalContext: ContextManager
  accountContext: ContextManager
  userContext: ContextManager
  getInternalContext: StartLogsResult['getInternalContext']
  handleLog: StartLogsResult['handleLog']
}

export interface LogsPublicApiOptions {
  sdkName?: string
}

export function makeLogsPublicApi(options: LogsPublicApiOptions = {}): LogsPublicApi {
  const trackingConsentState = createTrackingConsentState()
  // The configuration is not known yet, so instrument all console APIs until init()
  const bufferedData = startBufferingData()
  const bufferedDataObservable = bufferedData.observable

  let strategy = createPreStartStrategy(
    buildCommonContext,
    trackingConsentState,
    bufferedData.restrictConsoleApis,
    (configuration, logsSessionManager, hooks) => {
      const startLogsResult = mockable(startLogs)(
        configuration,
        logsSessionManager,
        buildCommonContext,
        bufferedDataObservable,
        hooks
      )

      strategy = createPostStartStrategy(strategy, startLogsResult)
      callPluginsMethod(configuration.plugins, 'onLogsStart', {
        handleLog: startLogsResult.handleLog,
      })
      return startLogsResult
    },
    options.sdkName
  )

  const getStrategy = () => strategy

  const customLoggers: { [name: string]: Logger | undefined } = {}

  const mainLogger = new Logger((...params) => strategy.handleLog(...params))

  const getAttributes = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.getContext
  )
  const setAttributes = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.setContext
  )
  const addAttribute = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.setContextProperty
  )
  const removeAttribute = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.removeContextProperty
  )
  const clearAttributes = defineContextMethod(
    getStrategy,
    CustomerContextKey.globalContext,
    ContextManagerMethod.clearContext
  )

  const logsPublicApi: LogsPublicApi = makePublicApi<LogsPublicApi>({
    logger: mainLogger,

    init: (initConfiguration, initContext) => {
      const errorStack = new Error().stack
      callMonitored(() => strategy.init(initConfiguration, logsPublicApi, errorStack, initContext))
    },

    setTrackingConsent: monitor((trackingConsent) => {
      trackingConsentState.update(trackingConsent)
      addTelemetryUsage({ feature: 'set-tracking-consent', tracking_consent: trackingConsent })
    }),

    getAttributes,
    setAttributes,
    addAttribute,
    removeAttribute,
    clearAttributes,

    createLogger: monitor((name, conf = {}) => {
      customLoggers[name] = new Logger(
        (...params) => strategy.handleLog(...params),
        sanitize(name),
        conf.handler,
        conf.level,
        sanitize(conf.initialAttributes ?? conf.context) as object
      )

      return customLoggers[name]
    }),

    getLogger: monitor((name) => customLoggers[name]),

    getInitConfiguration: monitor(() => deepClone(strategy.initConfiguration)),

    getInternalContext: monitor((startTime) => strategy.getInternalContext(startTime)),

    setUser: defineContextMethod(getStrategy, CustomerContextKey.userContext, ContextManagerMethod.setContext),

    getUser: defineContextMethod(getStrategy, CustomerContextKey.userContext, ContextManagerMethod.getContext),

    setUserProperty: defineContextMethod(
      getStrategy,
      CustomerContextKey.userContext,
      ContextManagerMethod.setContextProperty
    ),

    removeUserProperty: defineContextMethod(
      getStrategy,
      CustomerContextKey.userContext,
      ContextManagerMethod.removeContextProperty
    ),

    clearUser: defineContextMethod(getStrategy, CustomerContextKey.userContext, ContextManagerMethod.clearContext),

    setAccount: defineContextMethod(getStrategy, CustomerContextKey.accountContext, ContextManagerMethod.setContext),

    getAccount: defineContextMethod(getStrategy, CustomerContextKey.accountContext, ContextManagerMethod.getContext),

    setAccountProperty: defineContextMethod(
      getStrategy,
      CustomerContextKey.accountContext,
      ContextManagerMethod.setContextProperty
    ),

    removeAccountProperty: defineContextMethod(
      getStrategy,
      CustomerContextKey.accountContext,
      ContextManagerMethod.removeContextProperty
    ),

    clearAccount: defineContextMethod(
      getStrategy,
      CustomerContextKey.accountContext,
      ContextManagerMethod.clearContext
    ),

    // Deprecated aliases — kept for backwards compatibility, forward to the renamed APIs above.
    // TODO: remove in the next major version (RUM-16921).
    getGlobalContext: getAttributes,
    setGlobalContext: setAttributes,
    setGlobalContextProperty: addAttribute,
    removeGlobalContextProperty: removeAttribute,
    clearGlobalContext: clearAttributes,
  })

  return logsPublicApi
}

function createPostStartStrategy(preStartStrategy: Strategy, startLogsResult: StartLogsResult): Strategy {
  return {
    ...preStartStrategy,
    init: (initConfiguration: LogsInitConfiguration) => {
      displayAlreadyInitializedError('DD_LOGS', initConfiguration)
    },
    getInternalContext: startLogsResult.getInternalContext,
    globalContext: startLogsResult.globalContext,
    userContext: startLogsResult.userContext,
    accountContext: startLogsResult.accountContext,
  }
}
