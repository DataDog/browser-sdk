import type { RumInitConfiguration, RumPublicApi, RumPluginOnInitOptions } from '@datadog/browser-rum-core'
import { nextjsPlugin, resetNextjsPlugin } from '../src/domain/nextjsPlugin'
import { registerCleanupTask } from '../../browser-core/test'

export function initializeNextjsPlugin({
  initConfiguration = {},
  publicApi = {},
}: {
  initConfiguration?: Partial<RumInitConfiguration>
  publicApi?: Partial<RumPublicApi>
} = {}) {
  resetNextjsPlugin()
  const plugin = nextjsPlugin()

  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
  plugin.onInit({
    publicApi,
    initConfiguration: initConfiguration as RumInitConfiguration,
  } as RumPluginOnInitOptions)

  registerCleanupTask(() => {
    resetNextjsPlugin()
  })
}
