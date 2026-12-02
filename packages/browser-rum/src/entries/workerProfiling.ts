/**
 * Web Worker Profiling helper for the Datadog Browser RUM SDK.
 *
 * Import from `@datadog/browser-rum/worker-profiling/worker` at the top of your dedicated Web Worker
 * script before registering `onmessage` handlers, and call `startWorkerProfiling()`.
 *
 * @packageDocumentation
 */

export { startWorkerProfiling } from '../domain/profiling/worker/workerProfiler'
export type { StartWorkerProfilingOptions, WorkerProfiler } from '../domain/profiling/worker/workerProfiler'
export type {
  ProfileWorkerOptions,
  WorkerProfilerHandle,
  WorkerProfilingPortHandle,
} from '../domain/profiling/worker/workerProtocol'
