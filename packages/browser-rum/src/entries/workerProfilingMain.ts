/**
 * Main-thread Web Worker Profiling API for the Datadog Browser RUM SDK.
 *
 * Import `profileWorker` (or `createWorkerProfilingPort` / `workerProfilingPlugin`) from
 * `@datadog/browser-rum/worker-profiling` on the main thread, and `startWorkerProfiling` from
 * `@datadog/browser-rum/worker-profiling/worker` inside your dedicated Web Worker.
 *
 * When loaded as a standalone bundle (`datadog-rum-worker-profiling.js`, e.g. from the CDN), the
 * same API is exposed on the `DD_RUM_WORKER_PROFILING` global.
 *
 * @packageDocumentation
 */

import { globalObject } from '@datadog/js-core/util'
import { defineGlobal } from '@datadog/browser-core'
import {
  profileWorker,
  createWorkerProfilingPort,
  workerProfilingPlugin,
} from '../domain/profiling/worker/workerProfilingPlugin'
import type {
  ProfileWorkerOptions,
  WorkerProfilerHandle,
  WorkerProfilingPortHandle,
} from '../domain/profiling/worker/workerProtocol'

export { profileWorker, createWorkerProfilingPort, workerProfilingPlugin }
export type { ProfileWorkerOptions, WorkerProfilerHandle, WorkerProfilingPortHandle }
export type { RumPlugin } from '@datadog/browser-rum-core'

interface BrowserWindowWithWorkerProfiling {
  DD_RUM_WORKER_PROFILING?: {
    profileWorker: typeof profileWorker
    createWorkerProfilingPort: typeof createWorkerProfilingPort
    workerProfilingPlugin: typeof workerProfilingPlugin
  }
}

defineGlobal(globalObject as BrowserWindowWithWorkerProfiling, 'DD_RUM_WORKER_PROFILING', {
  profileWorker,
  createWorkerProfilingPort,
  workerProfilingPlugin,
})
