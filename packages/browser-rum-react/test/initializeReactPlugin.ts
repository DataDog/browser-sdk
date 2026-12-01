import type {
  RumInitConfiguration,
  RumPluginOnInitOptions,
  RumPublicApi,
  StartRumResult,
} from '@datadog/browser-rum-core'
import { noop } from '@datadog/js-core/util'
import type { ReactPluginConfiguration } from '../src/domain/reactPlugin'
import { reactPlugin, resetReactPlugin } from '../src/domain/reactPlugin'
import { registerCleanupTask } from '../../browser-core/test'

export function initializeReactPlugin({
  configuration = {},
  initConfiguration = {},
  publicApi = {},
  addError = noop,
}: {
  configuration?: ReactPluginConfiguration
  initConfiguration?: Partial<RumInitConfiguration>
  publicApi?: Partial<RumPublicApi>
  addError?: StartRumResult['addError']
} = {}) {
  resetReactPlugin()
  const plugin = reactPlugin(configuration)

  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
  plugin.onInit({
    publicApi: publicApi as RumPublicApi,
    initConfiguration: initConfiguration as RumInitConfiguration,
    registerAssembleEventHook: () => ({ unregister: noop }),
    registerElementDescriber: () => ({ unregister: noop }),
    registerRequestStartHook: () => ({ unregister: noop }),
  } as unknown as RumPluginOnInitOptions)
  plugin.onRumStart({
    addError,
  })

  registerCleanupTask(() => {
    resetReactPlugin()
  })
}
