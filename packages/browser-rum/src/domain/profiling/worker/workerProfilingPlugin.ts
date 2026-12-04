import { generateUUID, globalObject } from '@datadog/js-core/util'
import { getTimeOrigin } from '@datadog/js-core/time'
import type { ClocksState, RelativeTime } from '@datadog/js-core/time'
import type { OnRumStartOptions, ProfilerExtension, ProfilerHost, RumPlugin } from '@datadog/browser-rum-core'
import { buildWorkerProfilerDebugIds } from './workerDebugIds'
import type { WorkerProfilerCoordinator, WorkerTraceAssemblyParams } from './workerProfilerCoordinator'
import { createWorkerProfilerCoordinator } from './workerProfilerCoordinator'
import type {
  ProfileWorkerOptions,
  WorkerPortRegistration,
  WorkerProfilerHandle,
  WorkerProfilingPortHandle,
} from './workerProtocol'
import { WORKER_PROFILING_HANDSHAKE_KEY, WORKER_PROFILING_PROTOCOL_VERSION } from './workerProtocol'

interface RumGlobalWithPlugins {
  onReady?: (callback: () => void) => void
  addPlugin?: (plugin: RumPlugin) => void
}

interface BrowserWindowWithRum {
  DD_RUM?: RumGlobalWithPlugins
}

interface WorkerProfilingRuntime {
  profileWorker: (worker: Worker, options?: ProfileWorkerOptions) => WorkerProfilerHandle
  createWorkerProfilingPort: (options?: ProfileWorkerOptions) => WorkerProfilingPortHandle
  createPlugin: () => RumPlugin
}

function sanitizeTagValue(value: string | undefined): string | undefined {
  if (!value) {
    return undefined
  }
  const sanitized = value.trim().replace(/[\s,]+/g, '_')
  return sanitized || undefined
}

function buildWorkerTags(
  mainThreadId: string,
  workerId: string,
  parentThreadId: string,
  workerName?: string
): string[] {
  const tags = [
    'thread_type:worker',
    `thread_id:${workerId}`,
    `main_thread_id:${mainThreadId}`,
    `parent_thread_id:${parentThreadId}`,
  ]
  const sanitizedWorkerName = sanitizeTagValue(workerName)
  if (sanitizedWorkerName) {
    tags.push(`worker_name:${sanitizedWorkerName}`)
  }
  return tags
}

function emitNormalizedWorkerTrace(host: ProfilerHost, params: WorkerTraceAssemblyParams): void {
  const workerOriginOffsetMs = params.timeOrigin - getTimeOrigin()
  const pageStartClocks: ClocksState = {
    relative: (params.startClocks.relative + workerOriginOffsetMs) as RelativeTime,
    timeStamp: params.startClocks.timeStamp,
  }
  const pageEndClocks: ClocksState = {
    relative: (params.endClocks.relative + workerOriginOffsetMs) as RelativeTime,
    timeStamp: params.endClocks.timeStamp,
  }

  // Shift worker sample timestamps onto the page's clocksOrigin so samples and RUM markers
  // (views, actions, vitals) share one non-negative timeline.
  const normalizedTrace = {
    ...params.trace,
    samples: params.trace.samples.map((sample) => ({
      ...sample,
      timestamp: sample.timestamp + workerOriginOffsetMs,
    })),
  }

  host.emitTrace({
    trace: normalizedTrace,
    startClocks: pageStartClocks,
    endClocks: pageEndClocks,
    sampleInterval: params.sampleInterval,
    sessionId: params.sessionId,
    debugIds: buildWorkerProfilerDebugIds(params.trace.resources, params.sourceCodeContext),
    extraTags: buildWorkerTags(host.mainThreadId, params.workerId, params.parentThreadId, params.workerName),
  })
}

function createWorkerProfilingRuntime(): WorkerProfilingRuntime {
  let state: 'pre-start' | 'running' | 'not-sampled' | 'stopped' = 'pre-start'
  let coordinator: WorkerProfilerCoordinator | undefined
  let pluginRegistered = false
  const pendingWorkers = new Map<string, WorkerPortRegistration>()
  const attachedWorkers = new WeakMap<Worker, WorkerProfilerHandle>()

  function discardPendingWorkers(): void {
    pendingWorkers.forEach((registration) => {
      try {
        registration.port.postMessage({ type: 'stop', discard: true })
        registration.port.close()
      } catch {
        // Ignore errors on already-closed ports
      }
    })
    pendingWorkers.clear()
  }

  function discardSinglePendingWorker(workerId: string): void {
    const registration = pendingWorkers.get(workerId)
    if (!registration) {
      return
    }
    pendingWorkers.delete(workerId)
    try {
      registration.port.postMessage({ type: 'stop', discard: true })
      registration.port.close()
    } catch {
      // Ignore
    }
  }

  const extension: ProfilerExtension = {
    onNotSampled: () => {
      state = 'not-sampled'
      discardPendingWorkers()
      coordinator?.stop({ discard: true, closePorts: true })
      coordinator = undefined
    },

    onStart: (host: ProfilerHost) => {
      state = 'running'
      if (!coordinator) {
        coordinator = createWorkerProfilerCoordinator(
          (params) => emitNormalizedWorkerTrace(host, params),
          {
            sampleIntervalMs: host.sampleIntervalMs,
            collectIntervalMs: host.collectIntervalMs,
            minProfileDurationMs: 0,
          },
          host.getSessionId,
          host.mainThreadId
        )
      }

      pendingWorkers.forEach((registration) => {
        coordinator?.attachWorkerPort(registration)
      })
      pendingWorkers.clear()

      coordinator.start()
    },

    onStop: ({ discard, closePorts }) => {
      if (closePorts) {
        state = 'stopped'
        discardPendingWorkers()
      }
      coordinator?.stop({ discard, closePorts })
      if (closePorts) {
        coordinator = undefined
      }
    },

    onFlush: () => {
      coordinator?.flush()
    },
  }

  let singletonPlugin: RumPlugin | undefined

  function createPlugin(): RumPlugin {
    pluginRegistered = true
    if (!singletonPlugin) {
      singletonPlugin = {
        name: 'worker-profiling',
        onRumStart: ({ registerProfilerExtension }: OnRumStartOptions) => {
          if (!registerProfilerExtension) {
            // Running on a build without profiling (e.g. `@datadog/browser-rum-slim`)
            extension.onNotSampled()
            return
          }
          registerProfilerExtension(extension)
        },
      }
    }
    return singletonPlugin
  }

  function ensurePluginRegistered(): void {
    if (pluginRegistered) {
      return
    }
    const rum = (globalObject as BrowserWindowWithRum).DD_RUM
    if (rum?.onReady) {
      pluginRegistered = true
      rum.onReady(() => {
        const readyRum = (globalObject as BrowserWindowWithRum).DD_RUM
        readyRum?.addPlugin?.(createPlugin())
      })
    } else if (rum?.addPlugin) {
      pluginRegistered = true
      rum.addPlugin(createPlugin())
    }
  }

  function registerWorkerPort(
    workerId: string,
    port1: MessagePort,
    worker: Worker | undefined,
    options?: ProfileWorkerOptions
  ): void {
    ensurePluginRegistered()

    if (state === 'not-sampled' || state === 'stopped') {
      try {
        port1.postMessage({ type: 'stop', discard: true })
        port1.close()
      } catch {
        // Ignore
      }
      return
    }

    const registration: WorkerPortRegistration = {
      workerId,
      port: port1,
      worker,
      name: options?.name,
    }

    if (coordinator && state === 'running') {
      coordinator.attachWorkerPort(registration)
    } else {
      pendingWorkers.set(workerId, registration)
    }
  }

  function stopRegisteredWorker(workerId: string, options?: { flush?: boolean; timeoutMs?: number }): Promise<void> {
    if (pendingWorkers.has(workerId)) {
      discardSinglePendingWorker(workerId)
      return Promise.resolve()
    }
    if (coordinator) {
      return coordinator.stopWorker(workerId, options)
    }
    return Promise.resolve()
  }

  function profileWorker(worker: Worker, options?: ProfileWorkerOptions): WorkerProfilerHandle {
    const existingHandle = attachedWorkers.get(worker)
    if (existingHandle) {
      return existingHandle
    }

    const workerId = generateUUID()
    const channel = new MessageChannel()

    registerWorkerPort(workerId, channel.port1, worker, options)

    worker.postMessage(
      {
        [WORKER_PROFILING_HANDSHAKE_KEY]: WORKER_PROFILING_PROTOCOL_VERSION,
        workerId,
        name: options?.name,
      },
      [channel.port2]
    )

    const handle: WorkerProfilerHandle = {
      stop: () => stopRegisteredWorker(workerId, { flush: true }),
      terminate: (timeoutMs?: number) =>
        stopRegisteredWorker(workerId, { flush: true, timeoutMs }).then(() => {
          worker.terminate()
        }),
    }
    attachedWorkers.set(worker, handle)
    return handle
  }

  function createWorkerProfilingPort(options?: ProfileWorkerOptions): WorkerProfilingPortHandle {
    const workerId = generateUUID()
    const channel = new MessageChannel()

    registerWorkerPort(workerId, channel.port1, undefined, options)

    return {
      port: channel.port2,
      stop: () => stopRegisteredWorker(workerId, { flush: true }),
    }
  }

  return {
    profileWorker,
    createWorkerProfilingPort,
    createPlugin,
  }
}

let activeRuntime: WorkerProfilingRuntime | undefined

function getRuntime(): WorkerProfilingRuntime {
  activeRuntime ??= createWorkerProfilingRuntime()
  return activeRuntime
}

/**
 * Attach a dedicated Web Worker to RUM Profiling.
 *
 * Automatically registers the worker profiling plugin with `DD_RUM` on the page.
 * The worker must call `startWorkerProfiling()` from `@datadog/browser-rum/worker-profiling/worker`
 * at the top of the worker script before registering `onmessage` handlers.
 *
 * @experimental
 */
export function profileWorker(worker: Worker, options?: ProfileWorkerOptions): WorkerProfilerHandle {
  return getRuntime().profileWorker(worker, options)
}

/**
 * Create a dedicated `MessagePort` for attaching a Web Worker to RUM Profiling without sending
 * a handshake message on the worker's main `onmessage` channel.
 *
 * Transfer `port` to the worker in your own message and pass it to `workerProfiler.connect(port)`.
 *
 * @experimental
 */
export function createWorkerProfilingPort(options?: ProfileWorkerOptions): WorkerProfilingPortHandle {
  return getRuntime().createWorkerProfilingPort(options)
}

/**
 * Creates the Web Worker Profiling plugin for `datadogRum.init({ plugins: [workerProfilingPlugin()] })`.
 *
 * Optional for standard setups (`profileWorker()` auto-registers via `DD_RUM.addPlugin`),
 * useful when `@datadog/browser-rum` is loaded dynamically after workers are created or when
 * explicit plugin registration is preferred.
 *
 * @experimental
 */
export function workerProfilingPlugin(): RumPlugin {
  return getRuntime().createPlugin()
}

/**
 * Resets the singleton worker profiling runtime. Intended for unit tests.
 *
 * @internal
 */
export function resetWorkerProfilingPlugin(): void {
  activeRuntime = undefined
}
