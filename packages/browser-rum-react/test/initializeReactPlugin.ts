import type { Encoder, DeflateEncoderStreamId, SessionManager } from '@datadog/browser-core'
import type {
  LifeCycle,
  RumConfiguration,
  RumInitConfiguration,
  RumPluginOnInitOptions,
  RumPublicApi,
  StartRumResult,
  ViewHistory,
} from '@datadog/browser-rum-core'
import { noop } from '@datadog/js-core/util'
import type { ReactPluginConfiguration } from '../src/domain/reactPlugin'
import { reactPlugin, resetReactPlugin } from '../src/domain/reactPlugin'
import { registerCleanupTask } from '../../browser-core/test'

const MOCK_SESSION_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

export function initializeReactPlugin({
  configuration = {},
  initConfiguration = {},
  publicApi = {},
  addError = noop,
  lifeCycle,
  sessionManager,
  viewHistory,
  createEncoder,
  rumConfiguration,
}: {
  configuration?: ReactPluginConfiguration
  initConfiguration?: Partial<RumInitConfiguration>
  publicApi?: Partial<RumPublicApi>
  addError?: StartRumResult['addError']
  lifeCycle?: LifeCycle
  sessionManager?: SessionManager
  viewHistory?: ViewHistory
  createEncoder?: (streamId: DeflateEncoderStreamId) => Encoder
  rumConfiguration?: RumConfiguration
} = {}) {
  resetReactPlugin()
  const plugin = reactPlugin(configuration)

  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
  plugin.onInit({
    publicApi: {
      getInternalContext: () => ({ application_id: 'test-app', session_id: MOCK_SESSION_ID }),
      ...publicApi,
    } as RumPublicApi,
    initConfiguration: initConfiguration as RumInitConfiguration,
  } as RumPluginOnInitOptions)
  plugin.onRumStart({
    addError,
    lifeCycle,
    session: sessionManager,
    viewHistory,
    createEncoder,
    configuration: rumConfiguration,
  })

  registerCleanupTask(() => {
    resetReactPlugin()
  })
}
