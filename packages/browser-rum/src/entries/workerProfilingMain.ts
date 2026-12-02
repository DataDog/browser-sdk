/**
 * Main-thread Web Worker Profiling API for the Datadog Browser RUM SDK.
 *
 * Import `profileWorker` (or `createWorkerProfilingPort` / `workerProfilingPlugin`) from
 * `@datadog/browser-rum/worker-profiling` on the main thread, and `startWorkerProfiling` from
 * `@datadog/browser-rum/worker-profiling/worker` inside your dedicated Web Worker.
 *
 * @packageDocumentation
 */

export {
  profileWorker,
  createWorkerProfilingPort,
  workerProfilingPlugin,
} from '../domain/profiling/worker/workerProfilingPlugin'
export type {
  ProfileWorkerOptions,
  WorkerProfilerHandle,
  WorkerProfilingPortHandle,
} from '../domain/profiling/worker/workerProtocol'
export type { RumPlugin } from '@datadog/browser-rum-core'
