import type { RumInitConfiguration, RumPublicApi, RumPluginOnInitOptions } from '@datadog/browser-rum-core'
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
  addError?: RumPublicApi['addError']
} = {}) {
  resetVuePlugin()
  const plugin = vuePlugin(configuration)
  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
  plugin.onInit({
    publicApi: { addError, ...publicApi },
    initConfiguration,
  } as RumPluginOnInitOptions)
  registerCleanupTask(() => resetVuePlugin())
  // Buffered views and errors are replayed, and new ones delivered, after a microtask
  await waitNextMicrotask()
}
