import { globalObject } from '@datadog/js-core/util'
import { defineGlobal } from '@datadog/browser-core'
import type { RumPublicApi } from '@datadog/browser-rum-core'
import { makeRumPublicApi } from '@datadog/browser-rum-core'
import { wasmPlugin } from '@datadog/browser-plugin-wasm'
import { makeRecorderApiStub } from '../boot/stubRecorderApi'
import { makeProfilerApiStub } from '../boot/stubProfilerApi'

/** RUM Slim with WebAssembly tracking for cross-platform applications. */
export interface CrossPlatformRumPublicApi extends RumPublicApi {
  /**
   * Create a WebAssembly plugin for use with the Logs SDK.
   *
   * @experimental
   * @example
   * ```ts
   * DD_LOGS.init({ ...configuration, plugins: [DD_RUM.wasmPlugin()] })
   * ```
   */
  wasmPlugin: typeof wasmPlugin
}

/** The cross-platform RUM instance, with automatic WebAssembly error enrichment. */
export const datadogRum: CrossPlatformRumPublicApi = Object.assign(
  makeRumPublicApi(makeRecorderApiStub(), makeProfilerApiStub(), { sdkName: 'rum-slim' }),
  { wasmPlugin }
)

datadogRum.addPlugin(wasmPlugin())

defineGlobal(globalObject as { DD_RUM?: CrossPlatformRumPublicApi }, 'DD_RUM', datadogRum)
