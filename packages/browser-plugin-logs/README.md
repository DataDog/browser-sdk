# Logs Browser SDK plugin

The Datadog Logs plugin collects logs through the RUM Browser SDK, so one SDK and one init cover
both products.

## Setup

Register a plugin instance when initializing RUM:

```js
import { datadogRum } from '@datadog/browser-rum'
import { logsPlugin } from '@datadog/browser-plugin-logs'

const logs = logsPlugin({ forwardConsoleLogs: ['error'] })

datadogRum.init({
  // ...
  plugins: [logs],
})

logs.logger.info('Hello from the Logs plugin')
const checkoutLogger = logs.createLogger('checkout')
```

Logs reuse RUM's init configuration. `service` defaults to RUM's `service`, then its
`applicationId`, and `sessionSampleRate` defaults to RUM's, not to 100. RUM's `beforeSend` doesn't
run on logs, so pass a `beforeSend` option to the plugin instead.

Use package versions that match the RUM SDK version. Don't load the standalone Logs SDK
(`DD_LOGS`) on the same page, as logs would be sent twice.
