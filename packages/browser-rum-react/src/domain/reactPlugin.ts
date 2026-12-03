import { version as reactVersion } from 'react'
import { toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import { SKIPPED } from '@datadog/js-core/assembly'
import type { RumPlugin, RumPublicApi, StartRumResult } from '@datadog/browser-rum-core'
import { getReactBuildId } from './components/reactBuild'
import { describeReactElement } from './components/describeReactElement'
import { getReactEventAttributes, getReactRequestStartContext } from './components/reactEventAttributes'
import type { FindActionTargetDescriptions } from './components/reactEventAttributes'
import { setActionLookup, startRenderTracking, stopRenderTracking } from './components/renderTracking'
import { startInstanceTracking } from './components/componentInstances'
import { enablePrologueSignals } from './components/prologueSignals'
import { startCommitSignals } from './components/commitSignals'
import { resetExplicitContext } from './components/explicitContext'
import { resetViewRoutes } from './components/routeComponents'

type ReactRouterType = 'react-router-v6' | 'react-router-v7' | 'react-router-v8' | 'tanstack-router-v1'
type InitSubscriber = (configuration: ReactPluginConfiguration, rumPublicApi: RumPublicApi) => void
type StartSubscriber = (addError: StartRumResult['addError']) => void

let globalPublicApi: RumPublicApi | undefined
let globalConfiguration: ReactPluginConfiguration | undefined
let globalAddError: StartRumResult['addError'] | undefined
let globalFindActionTargetDescriptions: FindActionTargetDescriptions | undefined
let globalIsViewLoading: (() => boolean) | undefined
let isRumStarted = false
let routerType: ReactRouterType | undefined

const onRumInitSubscribers: InitSubscriber[] = []
const onRumStartSubscribers: StartSubscriber[] = []

/**
 * React plugin configuration.
 *
 * @category Main
 */
export interface ReactPluginConfiguration {
  /**
   * Enable router integration. Make sure to use functions from
   * {@link @datadog/browser-rum-react/react-router! | @datadog/browser-rum-react/react-router} or
   * {@link @datadog/browser-rum-react/tanstack-router! | @datadog/browser-rum-react/tanstack-router}
   * to create the router.
   * ```
   */
  router?: boolean

  /**
   * Percentage of page loads where React commits are walked to count renders and their reasons
   * (requires the build plugins' `rum.react` instrumentation). Defaults to 0.
   *
   * @experimental
   */
  renderSampleRate?: number
}

/**
 * React plugin type.
 *
 * The plugins API is unstable and experimental, and may change without notice. Please don't use this type directly.
 *
 * @internal
 */
export type ReactPlugin = Required<RumPlugin>

/**
 * React plugin constructor.
 *
 * @category Main
 * @example
 * ```ts
 * import { datadogRum } from '@datadog/browser-rum'
 * import { reactPlugin } from '@datadog/browser-rum-react'
 *
 * datadogRum.init({
 *   applicationId: '<DATADOG_APPLICATION_ID>',
 *   clientToken: '<DATADOG_CLIENT_TOKEN>',
 *   site: '<DATADOG_SITE>',
 *   plugins: [reactPlugin()],
 *   // ...
 * })
 * ```
 */
export function reactPlugin(configuration: ReactPluginConfiguration = {}): ReactPlugin {
  return {
    name: 'react',
    onInit({
      publicApi,
      initConfiguration,
      registerAssembleEventHook,
      registerElementDescriber,
      registerRequestStartHook,
    }) {
      registerElementDescriber(describeReactElement)
      // Instance paths cost a tree scan per commit, and prologue timings two timestamps per body
      // and effect, so both follow the render tracking sample.
      if (startRenderTracking(configuration.renderSampleRate ?? 0)) {
        startInstanceTracking()
        startCommitSignals(enablePrologueSignals())
      }
      registerRequestStartHook(() => getReactRequestStartContext(isViewLoading))
      // The build ID keys the component catalogue the backend resolves component IDs with.
      registerAssembleEventHook(({ eventType, rawRumEvent, domainContext, startTime, duration }) => {
        const buildId = getReactBuildId()
        const react = getReactEventAttributes(
          eventType,
          domainContext,
          startTime,
          duration,
          globalFindActionTargetDescriptions,
          rawRumEvent.type === 'view' ? rawRumEvent.view.name : undefined,
          rawRumEvent.type === 'view' ? rawRumEvent.view.is_active : undefined
        )
        if (!buildId && !react) {
          return SKIPPED
        }
        return {
          type: eventType,
          ...(buildId && { build_id: buildId }),
          ...(react && { _dd: { react } }),
        }
      })
      globalPublicApi = publicApi
      globalConfiguration = configuration
      for (const subscriber of onRumInitSubscribers) {
        subscriber(globalConfiguration, globalPublicApi)
      }
      if (configuration.router) {
        initConfiguration.trackViewsManually = true
      }
    },
    onRumStart({ addError, findLatestClickActionIds, findActionTargetDescriptions, isViewLoading }) {
      globalAddError = addError
      globalFindActionTargetDescriptions = findActionTargetDescriptions
      globalIsViewLoading = isViewLoading
      isRumStarted = true
      if (findLatestClickActionIds) {
        setActionLookup(findLatestClickActionIds)
      }
      for (const subscriber of onRumStartSubscribers) {
        if (addError) {
          subscriber(addError)
        }
      }
    },
    getConfigurationTelemetry() {
      const reactIntegration = toMajorVersionIntegration('react', reactVersion)
      return {
        router: !!configuration.router,
        integrations: toIntegrations(reactIntegration, configuration.router && routerType),
      }
    },
  } satisfies RumPlugin
}

// Before RUM starts, the current view is the initial one: its loading time is measured from the
// time origin to a page activity end that RUM only starts watching once started.
function isViewLoading() {
  return isRumStarted ? !!globalIsViewLoading?.() : true
}

export function setReactRouterType(type: ReactRouterType) {
  routerType = type
}

export function onRumInit(callback: InitSubscriber) {
  if (globalConfiguration && globalPublicApi) {
    callback(globalConfiguration, globalPublicApi)
  } else {
    onRumInitSubscribers.push(callback)
  }
}

export function onRumStart(callback: StartSubscriber) {
  if (globalAddError) {
    callback(globalAddError)
  } else {
    onRumStartSubscribers.push(callback)
  }
}

export function resetReactPlugin() {
  globalPublicApi = undefined
  globalConfiguration = undefined
  globalAddError = undefined
  globalFindActionTargetDescriptions = undefined
  globalIsViewLoading = undefined
  isRumStarted = false
  routerType = undefined
  stopRenderTracking()
  resetExplicitContext()
  resetViewRoutes()
  onRumInitSubscribers.length = 0
  onRumStartSubscribers.length = 0
}
