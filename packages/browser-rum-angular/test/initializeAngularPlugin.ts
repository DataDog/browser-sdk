import type { RumInitConfiguration, RumPluginOnInitOptions, RumPublicApi } from '@datadog/browser-rum-core'
import type { AngularPluginConfiguration } from '../src/domain/angularPlugin'
import { angularPlugin, resetAngularPlugin } from '../src/domain/angularPlugin'
import { registerCleanupTask, waitNextMicrotask } from '../../browser-core/test'

export async function initializeAngularPlugin({
  configuration = {},
  initConfiguration = {},
  publicApi = {},
}: {
  configuration?: AngularPluginConfiguration
  initConfiguration?: Partial<RumInitConfiguration>
  publicApi?: Partial<RumPublicApi>
} = {}) {
  resetAngularPlugin()
  const plugin = angularPlugin(configuration)

  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
  plugin.onInit!({
    publicApi,
    initConfiguration: initConfiguration as RumInitConfiguration,
  } as RumPluginOnInitOptions)

  registerCleanupTask(() => {
    resetAngularPlugin()
  })

  // Buffered views and errors are replayed, and new ones delivered, after a microtask
  await waitNextMicrotask()
}
