import { version as reactVersion } from 'react'
import { display, toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import type { PluginInitBuffer, RumPlugin, RumPublicApi, StartRumResult } from '@datadog/browser-rum-core'
import { createPluginInitBuffer } from '@datadog/browser-rum-core'

type ReactRouterType = 'react-router-v6' | 'react-router-v7' | 'react-router-v8' | 'tanstack-router-v1'
type ReactInitItem =
  { type: 'view'; name: string } | { type: 'durationVital'; args: Parameters<RumPublicApi['addDurationVital']> }
export type ReactErrorPayload = Parameters<NonNullable<StartRumResult['addError']>>[0]

let routerType: ReactRouterType | undefined
// RUM may start late, or never (e.g. during server-side rendering): buffer plain data until then.
// Views and vitals are delivered once the plugin is initialized, errors once RUM has started.
let initItems: PluginInitBuffer<ReactInitItem> | undefined
let errors: PluginInitBuffer<ReactErrorPayload> | undefined

function getInitItems() {
  return (initItems ??= createPluginInitBuffer())
}

function getErrors() {
  return (errors ??= createPluginInitBuffer())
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
      getInitItems().start((item) => {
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
      if (configuration.router) {
        initConfiguration.trackViewsManually = true
      }
    },
    onRumStart({ addError }) {
      if (addError) {
        getErrors().start(addError)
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
  getInitItems().add(item)
}

export function addReactErrorWhenReady(error: ReactErrorPayload) {
  getErrors().add(error)
}

export function resetReactPlugin() {
  initItems?.stop()
  errors?.stop()
  initItems = undefined
  errors = undefined
  routerType = undefined
}
