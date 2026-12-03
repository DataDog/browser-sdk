/**
 * Web Worker Profiling helper for the Datadog Browser RUM SDK.
 *
 * Import from `@datadog/browser-rum/worker-profiling/worker` at the top of your dedicated Web Worker
 * script before registering `onmessage` handlers, and call `startWorkerProfiling()`.
 *
 * When loaded as a standalone bundle (`datadog-rum-worker-profiling-worker.js`, e.g. via
 * `importScripts()` from the CDN), the same API is exposed on the `DD_RUM_WORKER_PROFILING` global.
 *
 * @packageDocumentation
 */

import { startWorkerProfiling } from '../domain/profiling/worker/workerProfiler'
import type { StartWorkerProfilingOptions, WorkerProfiler } from '../domain/profiling/worker/workerProfiler'
import type {
  ProfileWorkerOptions,
  WorkerProfilerHandle,
  WorkerProfilingPortHandle,
} from '../domain/profiling/worker/workerProtocol'

export { startWorkerProfiling }
export type { StartWorkerProfilingOptions, WorkerProfiler }
export type { ProfileWorkerOptions, WorkerProfilerHandle, WorkerProfilingPortHandle }

// Expose the standalone-bundle API without pulling any runtime dependency: the worker bundle is
// self-contained on purpose (no `@datadog/js-core`, no `@datadog/browser-core`). Guarded so
// importing the subpath in a non-worker environment (e.g. Node SSR) stays harmless.
const workerProfilingApi = { startWorkerProfiling }

if (typeof self !== 'undefined') {
  ;(self as typeof self & { DD_RUM_WORKER_PROFILING?: typeof workerProfilingApi }).DD_RUM_WORKER_PROFILING =
    workerProfilingApi
}
