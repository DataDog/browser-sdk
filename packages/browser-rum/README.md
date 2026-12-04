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

Worker profiling lives in dedicated subpath exports so applications that do not use it pay zero worker-profiling bundle overhead.

1. Enable profiling in `datadogRum.init`:

```javascript
import { datadogRum } from '@datadog/browser-rum'

datadogRum.init({
  // ...
  profilingSampleRate: 100,
})
```

2. Call `startWorkerProfiling()` at the top of your worker script (before registering `onmessage` handlers):

```javascript
import { startWorkerProfiling } from '@datadog/browser-rum/worker-profiling/worker'

const workerProfiler = startWorkerProfiling()

// When closing the worker from inside:
// await workerProfiler.close()

// For nested dedicated workers:
// const subHandle = workerProfiler.profileWorker(subWorker, { name: 'sub-worker' })
```

3. Attach the worker on the main thread (auto-registers with `DD_RUM` via `addPlugin`):

```javascript
import { profileWorker } from '@datadog/browser-rum/worker-profiling'

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'compute' })
const handle = profileWorker(worker)

// Flush and terminate cleanly:
// await handle.terminate()
```

_(If your app dynamically imports `@datadog/browser-rum` after spawning workers, or if you prefer explicit plugin registration, you can also pass `plugins: [workerProfilingPlugin()]` to `datadogRum.init(...)`.)_

When loading the SDK from the CDN, add the standalone bundles to the page and worker and use the `DD_RUM_WORKER_PROFILING` global they expose:

```html
<!-- Main thread -->
<script src="https://www.datadoghq-browser-agent.com/eu/v7/datadog-rum.js" crossorigin></script>
<script>
  window.DD_RUM.init({ ... })
</script>
<script src="https://www.datadoghq-browser-agent.com/eu/v7/datadog-rum-worker-profiling.js" crossorigin></script>
<script>
  const worker = new Worker('/my-worker.js')
  window.DD_RUM_WORKER_PROFILING.profileWorker(worker)
</script>
```

```javascript
// Inside the worker (my-worker.js)
importScripts('https://www.datadoghq-browser-agent.com/eu/v7/datadog-rum-worker-profiling-worker.js')
const workerProfiler = self.DD_RUM_WORKER_PROFILING.startWorkerProfiling()
```

If your application uses a strict message protocol or wrapper (such as Comlink) where the worker cannot accept a one-time handshake message on `onmessage`, transfer a dedicated `MessagePort` instead:

```javascript
// Main thread
import { createWorkerProfilingPort } from '@datadog/browser-rum/worker-profiling'

const { port, stop } = createWorkerProfilingPort({ name: 'compute' })
worker.postMessage({ type: 'INIT', ddPort: port }, [port])

// Worker
import { startWorkerProfiling } from '@datadog/browser-rum/worker-profiling/worker'

const workerProfiler = startWorkerProfiling()
// inside your message handler:
workerProfiler.connect(event.data.ddPort)
```

<!-- Note: all URLs should be absolute -->

[1]: https://docs.datadoghq.com/real_user_monitoring/browser
[2]: https://www.npmjs.com/package/@datadog/browser-rum
