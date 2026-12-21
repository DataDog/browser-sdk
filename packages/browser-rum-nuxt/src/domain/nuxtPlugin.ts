import { toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import type { RumPlugin, RumPublicApi } from '@datadog/browser-rum-core'
import type { Router } from 'vue-router'
import { startTrackingNuxtViews } from './router/nuxtRouter'
import type { NuxtApp } from './error/setupNuxtErrorHandling'
import { setupNuxtErrorHandling } from './error/setupNuxtErrorHandling'
import { addNuxtError, startNuxtErrorCollection, resetNuxtErrorCollection } from './error/addNuxtError'

/**
 * Nuxt plugin type.
 *
 * The plugins API is unstable and experimental, and may change without notice. Please don't use this type directly.
 *
 * @internal
 */
export type NuxtPlugin = Pick<Required<RumPlugin>, 'name' | 'onInit' | 'onRumStart' | 'getConfigurationTelemetry'>

/**
 * Nuxt plugin configuration.
 *
 * @category Main
 */
export interface NuxtPluginConfiguration {
  /**
   * The Vue Router instance used by the Nuxt application, used to automatically track route
   * changes as RUM views.
   */
  router: Router
  /**
   * The Nuxt app instance, used to automatically report Vue component errors and Nuxt startup
   * errors reported through the `app:error` hook. Optional, but recommended.
   */
  nuxtApp?: NuxtApp
}

type InitSubscriber = (rumPublicApi: RumPublicApi) => void

let globalPublicApi: RumPublicApi | undefined

const onRumInitSubscribers: InitSubscriber[] = []

/**
 * Nuxt plugin constructor.
 *
 * @category Main
 * @example
 * ```ts
 * // plugins/datadog-rum.client.ts
 * import { datadogRum } from '@datadog/browser-rum'
 * import { nuxtRumPlugin } from '@datadog/browser-rum-nuxt'
 * import { defineNuxtPlugin, useNuxtApp, useRouter } from 'nuxt/app'
 *
 * export default defineNuxtPlugin({
 *   name: 'datadog-rum',
 *   enforce: 'pre',
 *   setup() {
 *     datadogRum.init({
 *       applicationId: '<DATADOG_APPLICATION_ID>',
 *       clientToken: '<DATADOG_CLIENT_TOKEN>',
 *       site: '<DATADOG_SITE>',
 *       plugins: [
 *         nuxtRumPlugin({
 *           router: useRouter(),
 *           nuxtApp: useNuxtApp(),
 *         }),
 *       ],
 *     })
 *   },
 * })
 * ```
 */
export function nuxtRumPlugin(configuration: NuxtPluginConfiguration): NuxtPlugin {
  return {
    name: 'nuxt',
    onInit({ publicApi, initConfiguration }) {
      globalPublicApi = publicApi
      initConfiguration.trackViewsManually = true
      startTrackingNuxtViews(publicApi, configuration.router)
      if (configuration.nuxtApp) {
        setupNuxtErrorHandling(configuration.nuxtApp, addNuxtError)
      }

      for (const subscriber of onRumInitSubscribers) {
        subscriber(publicApi)
      }
    },
    onRumStart({ addError }) {
      startNuxtErrorCollection(addError)
    },
    getConfigurationTelemetry() {
      return {
        router: !!configuration.router,
        integrations: toIntegrations(
          toMajorVersionIntegration('nuxt', configuration.nuxtApp?.versions?.nuxt),
          'nuxt-router'
        ),
      }
    },
  } satisfies RumPlugin
}

export function onRumInit(callback: InitSubscriber) {
  if (globalPublicApi) {
    callback(globalPublicApi)
  } else {
    onRumInitSubscribers.push(callback)
  }
}

export function resetNuxtPlugin() {
  globalPublicApi = undefined
  onRumInitSubscribers.length = 0
  resetNuxtErrorCollection()
}
