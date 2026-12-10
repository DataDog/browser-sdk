import type {
  RumInitConfiguration,
  RumPublicApi,
  StartRumResult,
  RumPluginOnInitOptions,
  OnStartOptions,
} from '@datadog/browser-rum-core'
import { noop } from '@datadog/js-core/util'
import type { VuePluginConfiguration } from '../src/domain/vuePlugin'
import { vuePlugin, resetVuePlugin } from '../src/domain/vuePlugin'
import { registerCleanupTask, waitNextMicrotask } from '../../browser-core/test'

export async function initializeVuePlugin({
  configuration = {},
  initConfiguration = {},
  publicApi = {},
  addError = noop,
}: {
  configuration?: VuePluginConfiguration
  initConfiguration?: Partial<RumInitConfiguration>
  publicApi?: Partial<RumPublicApi>
  addError?: StartRumResult['addError']
} = {}) {
  resetVuePlugin()
  const plugin = vuePlugin(configuration)
  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
  plugin.onInit({
    publicApi,
    initConfiguration,
  } as RumPluginOnInitOptions)
  plugin.onStart({ addError } as OnStartOptions)
  registerCleanupTask(() => resetVuePlugin())
  // Buffered views and errors are replayed, and new ones delivered, after a microtask
  await waitNextMicrotask()
}
