# WebAssembly Browser SDK plugin

The Datadog WebAssembly plugin enriches RUM and Logs errors with WebAssembly module metadata so
they can be symbolicated with the matching debug symbols.

## Setup

Register a plugin instance when initializing RUM, Logs, or both:

```js
import { wasmPlugin } from '@datadog/browser-plugin-wasm'
import { datadogRum } from '@datadog/browser-rum'
import { datadogLogs } from '@datadog/browser-logs'

datadogRum.init({
  // ...
  plugins: [wasmPlugin()],
})

datadogLogs.init({
  // ...
  plugins: [wasmPlugin()],
})
```

Use package versions that match the RUM and Logs SDK versions.

Create the plugin before the application loads its WebAssembly modules. Tracking starts when
`wasmPlugin()` is called; error enrichment starts when the SDK initializes with the plugin.

## CDN

The [RUM Slim cross-platform bundle](../browser-rum-slim/README.md#cross-platform-cdn-bundle)
registers this plugin automatically and exposes `DD_RUM.wasmPlugin()` for Logs. Load the bundle
before the application bootstrap so it can observe module creation.
