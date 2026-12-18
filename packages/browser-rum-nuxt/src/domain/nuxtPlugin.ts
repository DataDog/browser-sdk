import { toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import type { PluginInitBuffer, RumPlugin, StartRumResult } from '@datadog/browser-rum-core'
import { createPluginInitBuffer } from '@datadog/browser-rum-core'
import type { Router } from 'vue-router'
import { startTrackingNuxtViews } from './router/nuxtRouter'
import type { NuxtApp } from './error/setupNuxtErrorHandling'
import { reportNuxtError, setupNuxtErrorHandling } from './error/setupNuxtErrorHandling'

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

type NuxtErrorPayload = Parameters<NonNullable<StartRumResult['addError']>>[0]

// RUM may start late, or never: buffer plain data until then
let errors: PluginInitBuffer<NuxtErrorPayload> | undefined
// onInit runs again when init() is called again: track the router and errors only once
let isPluginInitialized = false

function getErrors() {
  return (errors ??= createPluginInitBuffer())
}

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
      initConfiguration.trackViewsManually = true
      if (isPluginInitialized) {
        return
      }
      isPluginInitialized = true
      startTrackingNuxtViews(publicApi, configuration.router)
      if (configuration.nuxtApp) {
        setupNuxtErrorHandling(configuration.nuxtApp, (error, instance, info) => {
          reportNuxtError(addNuxtErrorWhenReady, error, instance, info)
        })
      }
    },
    onRumStart({ addError }) {
      if (addError) {
        getErrors().start(addError)
      }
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

export function addNuxtErrorWhenReady(error: NuxtErrorPayload) {
  getErrors().add(error)
}

export function resetNuxtPlugin() {
  errors?.stop()
  errors = undefined
  isPluginInitialized = false
}
