import { globalObject } from '@datadog/js-core/util'
import { defineGlobal } from '@datadog/browser-core'
import type { RumPublicApi } from '@datadog/browser-rum-core'
import { makeRumPublicApi } from '@datadog/browser-rum-core'
import { wasmPlugin } from '@datadog/browser-plugin-wasm'
import { makeRecorderApiStub } from '../boot/stubRecorderApi'
import { makeProfilerApiStub } from '../boot/stubProfilerApi'

/**
 * RUM instance for Flutter and Unity integrations, with automatic WebAssembly error enrichment.
 *
 * The bundle includes wasmPlugin, currently the only way to use the plugin in a CDN setup.
 */
export const datadogRum = makeRumPublicApi(makeRecorderApiStub(), makeProfilerApiStub(), {
  sdkName: 'rum-cross-platform',
})

// Start tracking Wasm modules before Flutter or Unity loads them and initializes RUM.
datadogRum.addPlugin(wasmPlugin())

interface BrowserWindow {
  DD_RUM?: RumPublicApi
}
defineGlobal(globalObject as BrowserWindow, 'DD_RUM', datadogRum)
