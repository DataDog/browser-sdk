import { callMonitored } from '@datadog/js-core/monitor'
import { BufferedObservable } from '@datadog/js-core/util'
import { toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import type { RumPlugin, StartRumResult } from '@datadog/browser-rum-core'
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

// RUM may start late, or never (e.g. if tracking consent is never granted). Until then, buffer plain
// data rather than callbacks, which would retain the scope they were created in (component
// instances...), and cap the buffer like the core SDK pre-start buffer.
const BUFFER_LIMIT = 500

let errors: BufferedObservable<NuxtErrorPayload> | undefined

function getErrors() {
  return (errors ??= new BufferedObservable(BUFFER_LIMIT))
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
      startTrackingNuxtViews(publicApi, configuration.router)
      if (configuration.nuxtApp) {
        setupNuxtErrorHandling(configuration.nuxtApp, (error, instance, info) => {
          reportNuxtError(addNuxtErrorWhenReady, error, instance, info)
        })
      }
    },
    onRumStart({ addError }) {
      if (addError) {
        getErrors().subscribe((error) => callMonitored(() => addError(error)))
        getErrors().unbuffer()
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
  getErrors().notify(error)
}

export function resetNuxtPlugin() {
  errors = undefined
}
