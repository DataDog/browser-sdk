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

Use package versions that match the RUM SDK version. Don't load the standalone Logs SDK
(`DD_LOGS`) on the same page, as logs would be sent twice.
