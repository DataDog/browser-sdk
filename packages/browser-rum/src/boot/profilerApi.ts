import type {
  Hooks,
  LifeCycle,
  ProfilerApi,
  ProfileWorkerOptions,
  RumConfiguration,
  ViewHistory,
  WorkerProfilerHandle,
  WorkerProfilingPortHandle,
} from '@datadog/browser-rum-core'
import type { DeflateEncoderStreamId, Encoder, SessionContext, SessionManager } from '@datadog/browser-core'
import {
  BridgeCapability,
  bridgeSupports,
  canUseEventBridge,
  correctedChildSampleRate,
  ExperimentalFeature,
  isExperimentalFeatureEnabled,
  isSampled,
} from '@datadog/browser-core'
import { generateUUID, mockable } from '@datadog/js-core/util'
import { monitorError } from '@datadog/js-core/monitor'
import type { RUMProfiler, WorkerPortRegistration } from '../domain/profiling/types'
import { stopEarlyCollectionProfiler } from '../domain/profiling/earlyCollectionProfiler'
import { isProfilingSupported } from '../domain/profiling/profilingSupported'
import { startProfilingContext } from '../domain/profiling/profilingContext'
import {
  WORKER_PROFILING_HANDSHAKE_KEY,
  WORKER_PROFILING_PROTOCOL_VERSION,
} from '../domain/profiling/worker/workerProtocol'
import { lazyLoadProfiler } from './lazyLoadProfiler'

export function makeProfilerApi(): ProfilerApi {
  let profiler: RUMProfiler | undefined
  let state: 'pre-start' | 'loading' | 'running' | 'not-sampled' | 'stopped' = 'pre-start'
  let workerProfilingEnabled: boolean | undefined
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
      // Ignore errors on already-closed ports
    }
  }

  function registerWorkerPort(
    workerId: string,
    port1: MessagePort,
    worker: Worker | undefined,
    options?: ProfileWorkerOptions
  ): void {
    if (state === 'not-sampled' || state === 'stopped' || workerProfilingEnabled === false) {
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

    if (profiler && state === 'running') {
      profiler.attachWorkerPort(registration)
    } else {
      pendingWorkers.set(workerId, registration)
    }
  }

  function stopRegisteredWorker(workerId: string, options?: { flush?: boolean; timeoutMs?: number }): Promise<void> {
    if (pendingWorkers.has(workerId)) {
      discardSinglePendingWorker(workerId)
      return Promise.resolve()
    }
    if (profiler) {
      return profiler.stopWorker(workerId, options)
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

  function onRumStart(
    lifeCycle: LifeCycle,
    hooks: Hooks,
    configuration: RumConfiguration,
    sessionManager: SessionManager,
    viewHistory: ViewHistory,
    createEncoder: (streamId: DeflateEncoderStreamId) => Encoder
  ) {
    workerProfilingEnabled = isExperimentalFeatureEnabled(ExperimentalFeature.WORKER_PROFILING)
    if (!workerProfilingEnabled) {
      discardPendingWorkers()
    }

    const session = sessionManager.findTrackedSession() // Check if the session is tracked.

    if (!session) {
      // No session tracked, no profiling.
      // Note: No Profiling context is set at this stage.
      state = 'not-sampled'
      discardPendingWorkers()
      stopEarlyCollectionProfiler()
      return
    }

    if (!isProfilingSampled(configuration, session)) {
      state = 'not-sampled'
      discardPendingWorkers()
      stopEarlyCollectionProfiler()
      return
    }

    // Listen to events and add the profiling context to them.
    const profilingContextManager = startProfilingContext(hooks)

    // Browser support check. This also avoids downloading the profiler chunk
    // on browsers that don't support the Profiler API. Other startup errors
    // (e.g. missing `Document-Policy: js-profiling` header) are only detectable
    // when constructing a Profiler instance, and are handled by the chunk.
    if (!mockable(isProfilingSupported)()) {
      profilingContextManager.set({
        status: 'error',
        error_reason: 'not-supported-by-browser',
      })
      state = 'not-sampled'
      discardPendingWorkers()
      stopEarlyCollectionProfiler()
      return
    }

    state = 'loading'
    mockable(lazyLoadProfiler)()
      .then((createRumProfiler) => {
        if (state === 'stopped') {
          discardPendingWorkers()
          stopEarlyCollectionProfiler()
          return
        }

        if (!createRumProfiler) {
          profilingContextManager.set({ status: 'error', error_reason: 'failed-to-lazy-load' })
          state = 'not-sampled'
          discardPendingWorkers()
          stopEarlyCollectionProfiler()
          return
        }

        profiler = createRumProfiler(
          configuration,
          lifeCycle,
          sessionManager,
          profilingContextManager,
          createEncoder,
          viewHistory
        )
        state = 'running'

        if (workerProfilingEnabled) {
          pendingWorkers.forEach((registration) => {
            profiler?.attachWorkerPort(registration)
          })
          pendingWorkers.clear()
        } else {
          discardPendingWorkers()
        }

        profiler.start()
      })
      .catch((e: unknown) => {
        state = 'not-sampled'
        discardPendingWorkers()
        stopEarlyCollectionProfiler()
        monitorError(e)
      })
  }

  return {
    onRumStart,
    stop: () => {
      state = 'stopped'
      discardPendingWorkers()
      profiler?.stop()
      // In case the profiler chunk has not been loaded yet, also stop the
      // Profiler instance started by the early collection package. When the
      // chunk has already adopted it, this is a no-op (adoption clears the
      // takeover state).
      stopEarlyCollectionProfiler()
    },
    profileWorker,
    createWorkerProfilingPort,
  }
}

function isProfilingSampled(configuration: RumConfiguration, session: SessionContext) {
  if (canUseEventBridge()) {
    // In bridge mode, native SDK owns the sampling decision, skip the rate check
    return bridgeSupports(BridgeCapability.PROFILES)
  }
  return isSampled(
    session.id,
    correctedChildSampleRate(configuration.sessionSampleRate, configuration.profilingSampleRate)
  )
}
