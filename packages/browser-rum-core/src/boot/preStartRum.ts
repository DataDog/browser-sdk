import { isWorkerEnvironment, mockable, BufferedObservable, noop } from '@datadog/js-core/util'
import { setAllowUntrustedEvents } from '@datadog/js-core/dom'
import { timeStampNow, clocksNow } from '@datadog/js-core/time'
import { callMonitored, monitorError } from '@datadog/js-core/monitor'
import type { TimeStamp } from '@datadog/js-core/time'
import type {
  TrackingConsentState,
  DeflateWorker,
  Telemetry,
  SessionManager,
  InitContext,
  WeakRefConstructor,
} from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import {
  display,
  canUseEventBridge,
  displayAlreadyInitializedError,
  willSyntheticsInjectRum,
  getEventBridge,
  initFeatureFlags,
  addTelemetryConfiguration,
  serializeInitContext,
  CustomerContextKey,
  buildAccountContextManager,
  buildGlobalContextManager,
  buildUserContextManager,
  bufferContextCalls,
  sanitize,
  startSessionManager,
  startSessionManagerStub,
  startTelemetry,
  TelemetryService,
  startTelemetrySessionContext,
  addTelemetryDebug,
  addTelemetryError,
  isAllowedTrackingOrigins,
  isThenable,
} from '@datadog/browser-core'
import type { Hooks } from '../domain/hooks'
import { createHooks } from '../domain/hooks'
import type { RemoteConfigurationMetadata, RumConfiguration, RumInitConfiguration } from '../domain/configuration'

import {
  fetchAndApplyRemoteConfiguration,
  getRemoteConfiguration,
  getRemoteConfigurationId,
  validateAndBuildRumConfiguration,
  serializeRumConfiguration,
} from '../domain/configuration'
import type { ViewOptions } from '../domain/view/trackViews'
import type { OperationOptions, FailureReason } from '../domain/vital/vitalCollection'
import type { RumPlugin, RumPluginOnInitOptions } from '../domain/plugins'
import { callPluginsOnInit, callPluginsOnRumStart } from '../domain/plugins'
import { startTrackingConsentContext } from '../domain/contexts/trackingConsentContext'
import type { StartRumResult } from './startRum'
import type { RumPublicApiOptions, Strategy } from './rumPublicApi'

declare const WeakRef: WeakRefConstructor

export type DoStartRum = (
  configuration: RumConfiguration,
  sessionManager: SessionManager,
  deflateWorker: DeflateWorker | undefined,
  initialViewOptions: ViewOptions | undefined,
  telemetry: Telemetry,
  hooks: Hooks
) => StartRumResult

export function createPreStartStrategy(
  { ignoreInitIfSyntheticsWillInjectRum = true, startDeflateWorker, sdkName, createSessionStore }: RumPublicApiOptions,
  trackingConsentState: TrackingConsentState,
  doStartRum: DoStartRum
): Strategy {
  const BUFFER_LIMIT = 500
  const bufferApiCalls = new BufferedObservable<(startRumResult: StartRumResult) => void>(BUFFER_LIMIT, (count) => {
    // monitor-until: 2027-02-14 (replaced by a customer-facing error in RUM-19135)
    addTelemetryDebug('preStartRum buffer data lost', { count })
  })

  // TODO next major: remove the globalContextManager, userContextManager and accountContextManager from preStartStrategy and use an empty context instead
  const globalContext = buildGlobalContextManager()
  bufferContextCalls(globalContext, CustomerContextKey.globalContext, bufferApiCalls)

  const userContext = buildUserContextManager()
  bufferContextCalls(userContext, CustomerContextKey.userContext, bufferApiCalls)

  const accountContext = buildAccountContextManager()
  bufferContextCalls(accountContext, CustomerContextKey.accountContext, bufferApiCalls)

  let firstStartViewCall:
    { options: ViewOptions | undefined; callback: (startRumResult: StartRumResult) => void } | undefined
  let deflateWorker: DeflateWorker | undefined

  let cachedInitConfiguration: RumInitConfiguration | undefined
  let cachedConfiguration: RumConfiguration | undefined
  let sessionManager: SessionManager | undefined
  let telemetry: Telemetry | undefined
  const hooks = createHooks()

  // Set once init() has accepted the configuration. Plugins added before that wait for it.
  let pluginOnInitOptions: RumPluginOnInitOptions | undefined
  const pluginsAddedBeforeInit: RumPlugin[] = []
  // A plugin can't be added twice, e.g. by an SDK that adds itself while it's also passed to init()
  const addedPluginNames = new Set<string>()
  // Like for the init() plugins, RUM waits for the onInit of the plugins added before init() accepted
  // the configuration, so their hooks are registered before any event is assembled
  let waitingForAddedPluginInits = false
  // Added plugins waiting for RUM to start. They're kept out of bufferApiCalls, which drops its
  // oldest entries when it's full.
  const addedPluginsAwaitingRumStart: RumPlugin[] = []
  let startedRum: StartRumResult | undefined

  const trackingConsentStateSubscription = trackingConsentState.observable.subscribe(tryStartRum)

  const emptyContext: Context = {}

  let started = false
  const pluginCallQueues = new Set<BufferedObservable<() => void>>()

  function drainPluginCallQueue(queue: BufferedObservable<() => void>) {
    queue.subscribe((call) => callMonitored(call))
    queue.unbuffer()
  }

  function registerCallQueue(queue: BufferedObservable<() => void>) {
    if (pluginCallQueues.has(queue)) {
      return
    }
    pluginCallQueues.add(queue)
    if (started) {
      drainPluginCallQueue(queue)
    }
  }

  function tryStartRum() {
    if (
      started ||
      waitingForAddedPluginInits ||
      !cachedInitConfiguration ||
      !cachedConfiguration ||
      !sessionManager ||
      !telemetry
    ) {
      return
    }

    trackingConsentStateSubscription.unsubscribe()

    let initialViewOptions: ViewOptions | undefined

    if (cachedConfiguration.trackViewsManually) {
      if (!firstStartViewCall) {
        return
      }
      // An initial view is always created when starting RUM.
      // When tracking views automatically, any startView call before RUM start creates an extra
      // view.
      // When tracking views manually, we use the ViewOptions from the first startView call as the
      // initial view options, and we skip the actual startView callback so we don't create an extra
      // view.
      initialViewOptions = firstStartViewCall.options
    }

    const callbackToSkip = cachedConfiguration.trackViewsManually ? firstStartViewCall?.callback : undefined

    const startRumResult = doStartRum(
      cachedConfiguration,
      sessionManager,
      deflateWorker,
      initialViewOptions,
      telemetry,
      hooks
    )

    started = true

    startedRum = startRumResult
    bufferApiCalls.subscribe((callback) => {
      if (callback !== callbackToSkip) {
        callback(startRumResult)
      }
    })
    bufferApiCalls.unbuffer()
    // Subscribed after bufferApiCalls, so the plugin calls replay after RUM's early API calls
    pluginCallQueues.forEach(drainPluginCallQueue)

    for (const plugin of addedPluginsAwaitingRumStart.splice(0)) {
      callAddedPluginOnRumStart(plugin, startRumResult)
    }
  }

  function doInit(
    initConfiguration: RumInitConfiguration,
    initContext: InitContext | undefined,
    pluginOnInitOptionsOfInit: RumPluginOnInitOptions,
    errorStack?: string,
    remoteConfigurationMetadata?: RemoteConfigurationMetadata
  ) {
    const eventBridgeAvailable = canUseEventBridge()
    if (eventBridgeAvailable) {
      initConfiguration = overrideInitConfigurationForBridge(initConfiguration)
    }

    // Update the exposed initConfiguration to reflect the bridge and remote configuration overrides
    cachedInitConfiguration = initConfiguration

    if (cachedConfiguration) {
      displayAlreadyInitializedError('DD_RUM', initConfiguration)
      return
    }

    const configuration = validateAndBuildRumConfiguration(initConfiguration, sdkName)
    if (!configuration || !isAllowedTrackingOrigins(configuration, errorStack ?? '')) {
      return
    }

    if (configuration.compressIntakeRequests && !eventBridgeAvailable && startDeflateWorker) {
      deflateWorker = startDeflateWorker(
        configuration,
        'Datadog RUM',
        // Worker initialization can fail asynchronously, especially in Firefox where even CSP
        // issues are reported asynchronously. For now, the SDK will continue its execution even if
        // data won't be sent to Datadog. We could improve this behavior in the future.
        noop
      )
      if (!deflateWorker) {
        // `startDeflateWorker` should have logged an error message explaining the issue
        return
      }
    }

    cachedConfiguration = configuration

    // Only now, so the added plugins wait for a later init() when this one is aborted or rejected
    startPluginsAddedBeforeInit(pluginOnInitOptionsOfInit)

    if (initContext?.user) {
      userContext.setContext(initContext.user)
    }
    if (initContext?.account) {
      accountContext.setContext(initContext.account)
    }

    trackingConsentState.tryToInit(configuration.trackingConsent)

    trackingConsentState.onGrantedOnce(() => {
      const { assembleTelemetry: assembleTelemetryHook } = hooks
      startTrackingConsentContext(assembleTelemetryHook, trackingConsentState)
      telemetry = mockable(startTelemetry)(TelemetryService.RUM, configuration, assembleTelemetryHook, sdkName)

      // The Shopify app pixel plugin configures RUM to run in a Web Worker
      if (isWorkerEnvironment && !configuration.plugins.some((plugin) => plugin.name === 'shopify-app-pixel')) {
        display.warn('The RUM SDK is not supported in a web or service worker environment.')
        return
      }

      const onSessionManagerReady = (newSessionManager: SessionManager) => {
        sessionManager = newSessionManager
        startTelemetrySessionContext(assembleTelemetryHook, sessionManager, {
          application: { id: configuration.applicationId },
        })
        addTelemetryConfiguration({
          ...serializeRumConfiguration(initConfiguration, sdkName, remoteConfigurationMetadata),
          init_context: serializeInitContext(initContext),
        })

        tryStartRum()
      }

      if (canUseEventBridge()) {
        // When using the event bridge, the session manager is a stub, so it can be created
        // synchronously and RUM can start within the `init()` call. This matters for
        // distributed tracing: the tracer only injects headers once it has a tracked session, so
        // requests issued between `init()` and the session resolution would have been left
        // untraced, and the sampling decision could not be propagated to the backend.
        onSessionManagerReady(startSessionManagerStub())
      } else {
        void mockable(startSessionManager)(configuration, trackingConsentState, createSessionStore)
          .then((newSessionManager) => {
            if (newSessionManager) {
              onSessionManagerReady(newSessionManager)
            }
          })
          .catch(monitorError)
      }
    })
  }

  function startPluginsAddedBeforeInit(onInitOptions: RumPluginOnInitOptions) {
    pluginOnInitOptions = onInitOptions

    const addedPluginInits: Array<PromiseLike<void>> = []
    for (const plugin of pluginsAddedBeforeInit.splice(0)) {
      const addedPluginInit = startAddedPlugin(plugin, onInitOptions)
      if (addedPluginInit) {
        addedPluginInits.push(addedPluginInit)
      }
    }

    if (addedPluginInits.length) {
      waitingForAddedPluginInits = true
      Promise.all(addedPluginInits)
        .then(() => {
          waitingForAddedPluginInits = false
          tryStartRum()
        })
        .catch(monitorError)
    }
  }

  /**
   * Returns a promise that settles once an asynchronous onInit has, so init() can wait for it.
   */
  function startAddedPlugin(plugin: RumPlugin, onInitOptions: RumPluginOnInitOptions): PromiseLike<void> | undefined {
    if (onInitOptions.initConfiguration.plugins?.some(({ name }) => name === plugin.name)) {
      warnPluginAlreadyAdded(plugin)
      return
    }

    // The init() plugins have already let init() continue, so this one can't abort it. If its onInit
    // returns false or fails, skip its onRumStart, as RUM doesn't start when the onInit of an init()
    // plugin does, and report the error, which can't stop init() or the other plugins.
    let onInitResult: ReturnType<NonNullable<RumPlugin['onInit']>> | undefined
    try {
      onInitResult = plugin.onInit?.(onInitOptions)
    } catch (error) {
      monitorError(error)
      return
    }

    if (isThenable(onInitResult)) {
      return onInitResult.then((result) => {
        if (result !== false) {
          callAddedPluginOnRumStartOnceStarted(plugin)
        }
      }, monitorError)
    }
    if (onInitResult !== false) {
      callAddedPluginOnRumStartOnceStarted(plugin)
    }
  }

  function callAddedPluginOnRumStartOnceStarted(plugin: RumPlugin) {
    if (startedRum) {
      callAddedPluginOnRumStart(plugin, startedRum)
    } else {
      addedPluginsAwaitingRumStart.push(plugin)
    }
  }

  function callAddedPluginOnRumStart(plugin: RumPlugin, startRumResult: StartRumResult) {
    callMonitored(() =>
      callPluginsOnRumStart([plugin], {
        addEvent: startRumResult.addEvent,
        addError: startRumResult.addError,
        startBatch: startRumResult.startBatch,
        sessionManager: startRumResult.sessionManager,
      })
    )
  }

  const addOperationStepVital = (
    name: string,
    stepType: 'start' | 'end',
    options?: OperationOptions,
    failureReason?: FailureReason,
    startClocks = clocksNow()
  ) => {
    bufferApiCalls.notify((startRumResult) =>
      startRumResult.addOperationStepVital(
        sanitize(name)!,
        stepType,
        sanitize(options) as OperationOptions,
        sanitize(failureReason) as FailureReason | undefined,
        startClocks
      )
    )
  }

  const strategy: Strategy = {
    init(initConfiguration, publicApi, errorStack, initContext) {
      if (!initConfiguration) {
        display.error('Missing configuration')
        return
      }
      // Set the experimental feature flags as early as possible, so we can use them in most places
      initFeatureFlags(initConfiguration.enableExperimentalFeatures)
      setAllowUntrustedEvents(initConfiguration.allowUntrustedEvents)

      // Expose the initial configuration regardless of initialization success.
      cachedInitConfiguration = initConfiguration

      // If we are in a Synthetics test configured to automatically inject a RUM instance, we want
      // to completely discard the customer application RUM instance by ignoring their init() call.
      // But, we should not ignore the init() call from the Synthetics-injected RUM instance, so the
      // internal `ignoreInitIfSyntheticsWillInjectRum` option is here to bypass this condition.
      if (ignoreInitIfSyntheticsWillInjectRum && willSyntheticsInjectRum()) {
        return
      }

      const onInitOptions: RumPluginOnInitOptions = {
        initConfiguration,
        publicApi,
        registerAssembleEventHook: hooks.assembleEvent.register,
        registerEventCollectedHook: hooks.eventCollected.register,
        isTrackingConsentGranted: trackingConsentState.isGranted,
        addEvent: (...args) =>
          bufferApiCalls.notify((startRumResult) => callMonitored(() => startRumResult.addEvent(...args))),
        addError: (error) =>
          bufferApiCalls.notify((startRumResult) => callMonitored(() => startRumResult.addError(error))),
        registerCallQueue,
        addTelemetryDebug,
        addTelemetryError: (error, context) => addTelemetryError(error, context, { skipScrubbing: true }),
      }
      const shouldContinue = callPluginsOnInit(initConfiguration.plugins, onInitOptions)

      if (typeof shouldContinue === 'boolean') {
        if (shouldContinue) {
          proceedWithInit()
        }
      } else {
        shouldContinue
          .then((result) => {
            if (result) {
              proceedWithInit()
            }
          })
          .catch(monitorError)
      }

      function proceedWithInit() {
        const hasRemoteConfiguration = getRemoteConfigurationId(initConfiguration)

        if (hasRemoteConfiguration) {
          const supportedContextManagers = { user: userContext, context: globalContext }
          const isSyncLoading =
            !!initConfiguration.remoteConfigurationId || !!initConfiguration.remoteConfiguration?.sync

          if (isSyncLoading) {
            fetchAndApplyRemoteConfiguration(initConfiguration, supportedContextManagers)
              .then((resolvedInitConfiguration) => {
                if (resolvedInitConfiguration) {
                  doInit(resolvedInitConfiguration, initContext, onInitOptions, errorStack)
                }
              })
              .catch(monitorError)
          } else {
            const resolvedRemoteConfiguration = getRemoteConfiguration(initConfiguration, supportedContextManagers)

            if (resolvedRemoteConfiguration) {
              doInit(
                resolvedRemoteConfiguration.initConfiguration,
                initContext,
                onInitOptions,
                errorStack,
                resolvedRemoteConfiguration.metadata
              )
            }
          }
        } else {
          doInit(initConfiguration, initContext, onInitOptions, errorStack)
        }
      }
    },

    get initConfiguration() {
      return cachedInitConfiguration
    },

    addPlugin(plugin) {
      if (addedPluginNames.has(plugin.name)) {
        warnPluginAlreadyAdded(plugin)
        return
      }
      addedPluginNames.add(plugin.name)

      if (pluginOnInitOptions) {
        startAddedPlugin(plugin, pluginOnInitOptions)
      } else {
        pluginsAddedBeforeInit.push(plugin)
      }
    },

    getInternalContext: noop as () => undefined,

    stopSession: noop,

    addTiming(name, time = timeStampNow()) {
      bufferApiCalls.notify((startRumResult) => startRumResult.addTiming(name, time))
    },

    setLoadingTime: ((callTimestamp: TimeStamp) => {
      bufferApiCalls.notify((startRumResult) => startRumResult.setLoadingTime(callTimestamp))
    }) as Strategy['setLoadingTime'],

    startView(options, startClocks = clocksNow()) {
      const callback = (startRumResult: StartRumResult) => {
        startRumResult.startView(options, startClocks)
      }
      bufferApiCalls.notify(callback)

      if (!firstStartViewCall) {
        firstStartViewCall = { options, callback }
        tryStartRum()
      }
    },

    setViewName(name) {
      bufferApiCalls.notify((startRumResult) => startRumResult.setViewName(name))
    },

    // View context APIs

    setViewContext(context) {
      bufferApiCalls.notify((startRumResult) => startRumResult.setViewContext(context))
    },

    setViewContextProperty(key, value) {
      bufferApiCalls.notify((startRumResult) => startRumResult.setViewContextProperty(key, value))
    },

    getViewContext: () => emptyContext,

    globalContext,
    userContext,
    accountContext,

    attachElementStack(element, stack) {
      if (typeof WeakRef === 'undefined') {
        return
      }
      const elementRef = new WeakRef(element)
      bufferApiCalls.notify((startRumResult) => {
        const element = elementRef.deref()
        if (element) {
          startRumResult.attachElementStack(element, stack)
        }
      })
    },

    addAction(action) {
      bufferApiCalls.notify((startRumResult) => startRumResult.addAction(action))
    },

    startAction(name, options) {
      const startClocks = clocksNow()
      bufferApiCalls.notify((startRumResult) => startRumResult.startAction(name, options, startClocks))
    },

    stopAction(name, options) {
      const stopClocks = clocksNow()
      bufferApiCalls.notify((startRumResult) => startRumResult.stopAction(name, options, stopClocks))
    },

    startResource(url, options) {
      const startClocks = clocksNow()
      bufferApiCalls.notify((startRumResult) => startRumResult.startResource(url, options, startClocks))
    },

    stopResource(url, options) {
      bufferApiCalls.notify((startRumResult) => startRumResult.stopResource(url, options))
    },

    addError(providedError) {
      bufferApiCalls.notify((startRumResult) => startRumResult.addError(providedError))
    },

    addFeatureFlagEvaluation(key, value) {
      bufferApiCalls.notify((startRumResult) => startRumResult.addFeatureFlagEvaluation(key, value))
    },

    startDurationVital(name, options) {
      const startClocks = clocksNow()
      bufferApiCalls.notify((startRumResult) => startRumResult.startDurationVital(name, options, startClocks))
    },

    stopDurationVital(name, options) {
      const stopClocks = clocksNow()
      bufferApiCalls.notify((startRumResult) => startRumResult.stopDurationVital(name, options, stopClocks))
    },

    addDurationVital(vital) {
      bufferApiCalls.notify((startRumResult) => startRumResult.addDurationVital(vital))
    },
    addOperationStepVital,
  }

  return strategy
}

function overrideInitConfigurationForBridge(initConfiguration: RumInitConfiguration): RumInitConfiguration {
  return {
    ...initConfiguration,
    // Resolve the service default here, while the web application id is still available: the
    // placeholder below would otherwise be used, and it is shared by every bridge session.
    service: initConfiguration.service || initConfiguration.applicationId,
    applicationId: '00000000-aaaa-0000-aaaa-000000000000',
    clientToken: 'empty',
    sessionSampleRate: 100,
    defaultPrivacyLevel: initConfiguration.defaultPrivacyLevel ?? getEventBridge()?.getPrivacyLevel(),
  }
}

function warnPluginAlreadyAdded(plugin: RumPlugin) {
  display.warn(`The "${plugin.name}" plugin is already added, so it's ignored.`)
}
