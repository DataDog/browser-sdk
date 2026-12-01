import { version as reactVersion } from 'react'
import { isSampled, toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import type { RumPlugin, RumPublicApi, StartRumResult } from '@datadog/browser-rum-core'
import type { ReactProfilingController } from './createReactProfiler'
import { createReactProfiler, DEFAULT_REACT_PROFILER_CONFIGURATION } from './createReactProfiler'
import { startComponentTreeCollection } from './componentTree'

type ReactRouterType = 'react-router-v6' | 'react-router-v7' | 'react-router-v8' | 'tanstack-router-v1'
type InitSubscriber = (configuration: ReactPluginConfiguration, rumPublicApi: RumPublicApi) => void
type StartSubscriber = (addError: StartRumResult['addError']) => void

let globalPublicApi: RumPublicApi | undefined
let globalConfiguration: ReactPluginConfiguration | undefined
let globalAddError: StartRumResult['addError'] | undefined
let routerType: ReactRouterType | undefined
let globalReactProfiler: ReactProfilingController | undefined
let stopComponentTreeCollection: (() => void) | undefined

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
   * EXPERIMENTAL: when React profiling runs, also collect per-component render data for the whole
   * React tree through `__REACT_DEVTOOLS_GLOBAL_HOOK__`, not only for `<ReactProfiler>` subtrees.
   * Requires a development or `react-dom/profiling` build of React (no timings in production builds).
   */
  collectComponentTree?: boolean

  /**
   * EXPERIMENTAL: additional tags appended to `tags_profiler` on React profile events
   * (for example `['dd.hotdog:my-env']`).
   */
  profilerTags?: string[]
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
    onInit({ publicApi, initConfiguration }) {
      globalPublicApi = publicApi
      globalConfiguration = configuration
      for (const subscriber of onRumInitSubscribers) {
        subscriber(globalConfiguration, globalPublicApi)
      }
      if (configuration.router) {
        initConfiguration.trackViewsManually = true
      }
    },
    onRumStart({ addError, configuration: rumConfiguration, lifeCycle, session, viewHistory, createEncoder }) {
      globalAddError = addError

      if (rumConfiguration && lifeCycle && session && viewHistory && createEncoder) {
        const sessionData = session.findTrackedSession()
        if (sessionData && isSampled(sessionData.id, rumConfiguration.profilingSampleRate)) {
          const profiler = createReactProfiler(rumConfiguration, lifeCycle, session, createEncoder, viewHistory, {
            ...DEFAULT_REACT_PROFILER_CONFIGURATION,
            extraTags: configuration.profilerTags,
          })
          globalReactProfiler = profiler
          profiler.start()
          if (configuration.collectComponentTree) {
            stopComponentTreeCollection = startComponentTreeCollection((commit) =>
              profiler.addComponentTreeCommit(commit)
            )
          }
        }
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

export function isReactProfilingRunning() {
  return globalReactProfiler?.isRunning() ?? false
}

export function getRunningReactProfiler(): ReactProfilingController | undefined {
  return globalReactProfiler?.isRunning() ? globalReactProfiler : undefined
}

export function resetReactPlugin() {
  globalPublicApi = undefined
  globalConfiguration = undefined
  globalAddError = undefined
  routerType = undefined
  stopComponentTreeCollection?.()
  stopComponentTreeCollection = undefined
  globalReactProfiler?.stop()
  globalReactProfiler = undefined
  onRumInitSubscribers.length = 0
  onRumStartSubscribers.length = 0
}
