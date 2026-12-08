# RUM Browser Monitoring - slim package

## Overview

This package is equivalent to the [RUM package](../rum), but without support for Session Replay
recording and the [`compressIntakeRequests`][1] initialization parameter.

## Setup

See the [RUM package](../rum/README.md) documentation.

[1]: https://docs.datadoghq.com/real_user_monitoring/browser/setup/client/?tab=rum#initialization-parameters:~:text=compressIntakeRequests

## Cross-platform CDN bundle

For Flutter Web and other cross-platform applications, load `datadog-rum-cross-platform.js` in place
of `datadog-rum-slim.js`, before the application bootstrap:

```html
<script
  src="https://www.datadoghq-browser-agent.com/us1/v7/datadog-rum-cross-platform.js"
  crossorigin="anonymous"
></script>
```

This bundle includes RUM Slim and automatically tracks WebAssembly modules as soon as the script
loads. Initialize `DD_RUM` from your application as usual. Errors with Wasm frames receive module
metadata for symbolication, including modules loaded before SDK initialization.

The bundle also exposes `DD_RUM.wasmPlugin()` for use with the Logs SDK:

```javascript
DD_LOGS.init({
  // ...
  plugins: [DD_RUM.wasmPlugin()],
})
```

See [cross-platform error reporting](../../docs/CROSS_PLATFORM_ERRORS.md) for forwarding errors.
