import { version as vueVersion } from 'vue'
import { display, toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import type { PluginInitBuffer, RumPlugin, StartRumResult } from '@datadog/browser-rum-core'
import { createPluginInitBuffer } from '@datadog/browser-rum-core'

export type VueErrorPayload = Parameters<NonNullable<StartRumResult['addError']>>[0]

// RUM may start late, or never (e.g. during server-side rendering): buffer plain data until then
let viewNames: PluginInitBuffer<string> | undefined
let errors: PluginInitBuffer<VueErrorPayload> | undefined

function getViewNames() {
  return (viewNames ??= createPluginInitBuffer())
}

function getErrors() {
  return (errors ??= createPluginInitBuffer())
}

/**
 * Vue plugin configuration.
 *
 * @category Main
 */
export interface VuePluginConfiguration {
  /**
   * Enable Vue Router integration. Make sure to use `createRouter()` from
   * {@link @datadog/browser-rum-vue/vue-router! | @datadog/browser-rum-vue/vue-router}
   * to create the router.
   */
  router?: boolean
}

/**
 * Vue plugin type.
 *
 * The plugins API is unstable and experimental, and may change without notice. Please don't use this type directly.
 *
 * @internal
 */
export type VuePlugin = Required<RumPlugin>

/**
 * Vue plugin constructor.
 *
 * @category Main
 * @example
 * ```ts
 * import { datadogRum } from '@datadog/browser-rum'
 * import { vuePlugin } from '@datadog/browser-rum-vue'
 *
 * datadogRum.init({
 *   applicationId: '<DATADOG_APPLICATION_ID>',
 *   clientToken: '<DATADOG_CLIENT_TOKEN>',
 *   site: '<DATADOG_SITE>',
 *   plugins: [vuePlugin()],
 *   // ...
 * })
 * ```
 */
export function vuePlugin(configuration: VuePluginConfiguration = {}): VuePlugin {
  return {
    name: 'vue',
    onInit({ publicApi, initConfiguration }) {
      getViewNames().start((viewName) => {
        if (!configuration.router) {
          display.warn('`router: true` is missing from the vue plugin configuration, the view will not be tracked.')
          return
        }
        publicApi.startView(viewName)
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
      const vueIntegration = toMajorVersionIntegration('vue', vueVersion)
      return {
        router: !!configuration.router,
        integrations: toIntegrations(vueIntegration, configuration.router && 'vue-router'),
      }
    },
  } satisfies RumPlugin
}

export function startVueViewWhenReady(viewName: string) {
  getViewNames().add(viewName)
}

export function addVueErrorWhenReady(error: VueErrorPayload) {
  getErrors().add(error)
}

export function resetVuePlugin() {
  viewNames?.stop()
  errors?.stop()
  viewNames = undefined
  errors = undefined
}
