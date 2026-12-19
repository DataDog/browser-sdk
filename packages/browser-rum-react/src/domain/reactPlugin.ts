import { version as reactVersion } from 'react'
import { callMonitored } from '@datadog/js-core/monitor'
import { BufferedObservable } from '@datadog/js-core/util'
import type { Subscription } from '@datadog/js-core/util'
import { display, toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import type { RumPlugin, RumPublicApi, StartRumResult } from '@datadog/browser-rum-core'

type ReactRouterType = 'react-router-v6' | 'react-router-v7' | 'react-router-v8' | 'tanstack-router-v1'
type ReactInitItem =
  { type: 'view'; name: string } | { type: 'durationVital'; args: Parameters<RumPublicApi['addDurationVital']> }
export type ReactErrorPayload = Parameters<NonNullable<StartRumResult['addError']>>[0]

let routerType: ReactRouterType | undefined

// RUM may start late, or never (e.g. during server-side rendering). Until then, buffer plain data
// rather than callbacks, which would retain the scope they were created in (router, component
// instances...), and cap the buffers like the core SDK pre-start buffer.
const BUFFER_LIMIT = 500

// Views and vitals are delivered once the plugin is initialized, errors once RUM has started
let initItems: BufferedObservable<ReactInitItem> | undefined
let errors: BufferedObservable<ReactErrorPayload> | undefined
// onInit may run several times (e.g. init retried after an invalid configuration): keep a single subscriber
let initItemSubscription: Subscription | undefined

function getInitItems() {
  return (initItems ??= new BufferedObservable(BUFFER_LIMIT))
}

function getErrors() {
  return (errors ??= new BufferedObservable(BUFFER_LIMIT))
}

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
      initItemSubscription?.unsubscribe()
      initItemSubscription = getInitItems().subscribe((item) => {
        if (item.type === 'durationVital') {
          publicApi.addDurationVital(...item.args)
          return
        }
        if (!configuration.router) {
          display.warn('`router: true` is missing from the react plugin configuration, the view will not be tracked.')
          return
        }
        publicApi.startView(item.name)
      })
      getInitItems().unbuffer()
      if (configuration.router) {
        initConfiguration.trackViewsManually = true
      }
    },
    onRumStart({ addError }) {
      if (addError) {
        getErrors().subscribe((error) => callMonitored(() => addError(error)))
        getErrors().unbuffer()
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

export function addReactInitItemWhenReady(item: ReactInitItem) {
  getInitItems().notify(item)
}

export function addReactErrorWhenReady(error: ReactErrorPayload) {
  getErrors().notify(error)
}

export function resetReactPlugin() {
  initItemSubscription?.unsubscribe()
  initItemSubscription = undefined
  initItems = undefined
  errors = undefined
  routerType = undefined
}
