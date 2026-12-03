# RUM Browser Monitoring

Datadog Real User Monitoring (RUM) enables you to visualize and analyze the real-time performance and user journeys of your application's individual users.

See the [dedicated datadog documentation][1] for more details.

## Usage

To start collecting events, add [`@datadog/browser-rum`][2] to your `package.json` file, then initialize it with:

```javascript
import { datadogRum } from '@datadog/browser-rum'

datadogRum.init({
  applicationId: '<DATADOG_APPLICATION_ID>',
  clientToken: '<DATADOG_CLIENT_TOKEN>',
  site: '<DATADOG_SITE>',
  //  service: 'my-web-application',
  //  env: 'production',
  //  version: '1.0.0',
  sessionSampleRate: 100,
  sessionReplaySampleRate: 100,
  trackResources: true,
  trackLongTasks: true,
  trackUserInteractions: true,
})
```

**Note**: The `trackUserInteractions` parameter enables the automatic collection of user clicks in your application. **Sensitive and private data** contained in your pages may be included to identify the elements interacted with.

## Web Worker Profiling (Experimental)

Dedicated Web Worker profiling uses Chromium's JS Self-Profiling API inside workers (`self.Profiler`, currently behind `--enable-blink-features=DocumentPolicyInDedicatedWorker,ProfilerAPIForDedicatedWorker`) and requires the `Document-Policy: js-profiling` HTTP response header on worker scripts (or on the document for `blob:`/`data:` workers where inherited).

1. Enable the experimental feature flag during RUM initialization:

```javascript
import { datadogRum } from '@datadog/browser-rum'

datadogRum.init({
  // ...
  profilingSampleRate: 100,
  enableExperimentalFeatures: ['worker_profiling'],
})
```

2. Call `startWorkerProfiling()` at the top of your worker script (before registering `onmessage` handlers):

```javascript
import { startWorkerProfiling } from '@datadog/browser-rum/worker-profiling'

const workerProfiler = startWorkerProfiling()

// When closing the worker from inside:
// await workerProfiler.close()

// For nested dedicated workers:
// const subHandle = workerProfiler.profileWorker(subWorker, { name: 'sub-worker' })
```

3. Attach the worker on the main thread:

```javascript
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'compute' })
const handle = datadogRum.profileWorker(worker)

// Flush and terminate cleanly:
// await handle.terminate()
```

If your application uses a strict message protocol or wrapper (such as Comlink) where the worker cannot accept a one-time handshake message on `onmessage`, transfer a dedicated `MessagePort` instead:

```javascript
// Main thread
const { port, stop } = datadogRum.createWorkerProfilingPort({ name: 'compute' })
worker.postMessage({ type: 'INIT', ddPort: port }, [port])

// Worker
const workerProfiler = startWorkerProfiling()
// inside your message handler:
workerProfiler.connect(event.data.ddPort)
```

<!-- Note: all URLs should be absolute -->

[1]: https://docs.datadoghq.com/real_user_monitoring/browser
[2]: https://www.npmjs.com/package/@datadog/browser-rum
