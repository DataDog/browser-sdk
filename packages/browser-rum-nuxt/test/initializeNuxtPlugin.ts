import type { Router } from 'vue-router'
import { noop } from '@datadog/js-core/util'
import { createRouter, createMemoryHistory } from 'vue-router'
import type {
  RumInitConfiguration,
  RumPluginOnInitOptions,
  OnRumStartOptions,
  RumPublicApi,
  StartRumResult,
} from '@datadog/browser-rum-core'
import { nuxtRumPlugin, resetNuxtPlugin } from '../src/domain/nuxtPlugin'
import { registerCleanupTask, waitNextMicrotask } from '../../browser-core/test'

export async function initializeNuxtPlugin({
  initConfiguration = {},
  publicApi = {},
  router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: {} }] }),
  addError = noop,
}: {
  initConfiguration?: Partial<RumInitConfiguration>
  publicApi?: Partial<RumPublicApi>
  router?: Router
  addError?: StartRumResult['addError']
} = {}) {
  resetNuxtPlugin()
  const plugin = nuxtRumPlugin({ router })

  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
  plugin.onInit({
    publicApi: publicApi as RumPublicApi,
    initConfiguration: initConfiguration as RumInitConfiguration,
  } as RumPluginOnInitOptions)
  plugin.onRumStart({ addError } as OnRumStartOptions)
  registerCleanupTask(() => resetNuxtPlugin())
  // Buffered data is replayed, and new data delivered, after a microtask
  await waitNextMicrotask()
}
