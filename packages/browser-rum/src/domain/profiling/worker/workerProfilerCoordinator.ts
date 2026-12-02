import { display } from '@datadog/browser-core'
import { clearTimeout, generateUUID, globalObject, setTimeout } from '@datadog/js-core/util'
import type { ProfilerTrace, TimeoutId } from '@datadog/js-core/util'
import type { ClocksState } from '@datadog/js-core/time'
import type { RUMProfilerConfiguration } from '../types'
import { DEFAULT_WORKER_TERMINATE_TIMEOUT_MS } from './workerProtocol'
import type {
  MainToWorkerMessage,
  WorkerHelloMessage,
  WorkerPortRegistration,
  WorkerRegisterSubWorkerMessage,
  WorkerSourceCodeContextEntry,
  WorkerStopSubWorkerMessage,
  WorkerToMainMessage,
  WorkerTraceMessage,
} from './workerProtocol'

export interface WorkerTraceAssemblyParams {
  readonly trace: ProfilerTrace
  readonly startClocks: ClocksState
  readonly endClocks: ClocksState
  readonly timeOrigin: number
  readonly sampleInterval?: number
  readonly sessionId: string | undefined
  readonly workerId: string
  readonly parentThreadId: string
  readonly workerName?: string
  readonly sourceCodeContext?: Record<string, WorkerSourceCodeContextEntry>
}

interface PendingStopRequest {
  readonly resolve: () => void
  readonly timeoutId: TimeoutId
}

interface ManagedWorker {
  readonly workerId: string
  parentThreadId: string
  readonly port: MessagePort
  readonly stopListening: () => void
  explicitName?: string
  helloName?: string
  url?: string
  sourceCodeContext?: Record<string, WorkerSourceCodeContextEntry>
  readonly pendingStopRequests: Map<string, PendingStopRequest>
}

export interface WorkerProfilerCoordinator {
  attachWorkerPort: (registration: WorkerPortRegistration) => void
  start: () => void
  stop: (options?: { discard?: boolean; closePorts?: boolean }) => void
  flush: () => void
  stopWorker: (workerId: string, options?: { flush?: boolean; timeoutMs?: number }) => Promise<void>
  getActiveWorkerCount: () => number
}

interface FinalizationRegistryLike<T> {
  register(target: object, heldValue: T, unregisterToken?: object): void
  unregister(unregisterToken: object): boolean
}

type FinalizationRegistryConstructor = new <T>(cleanupCallback: (heldValue: T) => void) => FinalizationRegistryLike<T>

export function createWorkerProfilerCoordinator(
  assembleWorker: (params: WorkerTraceAssemblyParams) => void,
  profilerConfiguration: RUMProfilerConfiguration,
  getSessionId: () => string | undefined,
  mainThreadId: string
): WorkerProfilerCoordinator {
  const workers = new Map<string, ManagedWorker>()
  let state: 'initializing' | 'running' | 'stopped' = 'initializing'
  let discardTraces = false
  let activeSessionId: string | undefined

  const FinalizationRegistryCtor = (
    globalObject as unknown as { FinalizationRegistry?: FinalizationRegistryConstructor }
  ).FinalizationRegistry
  const finalizationRegistry = FinalizationRegistryCtor
    ? new FinalizationRegistryCtor<string>((workerId) => {
        cleanupWorker(workerId)
      })
    : undefined

  function postToPort(port: MessagePort, message: MainToWorkerMessage) {
    try {
      port.postMessage(message)
    } catch {
      // Ignore posting errors on already-closed or detached ports
    }
  }

  function attachWorkerPort(registration: WorkerPortRegistration): void {
    const { workerId, port, worker, name, parentThreadId } = registration

    // Avoid duplicate attachment for the same workerId
    if (workers.has(workerId)) {
      cleanupWorker(workerId)
    }

    const managed: ManagedWorker = {
      workerId,
      parentThreadId: parentThreadId ?? mainThreadId,
      port,
      stopListening: () => undefined,
      explicitName: name,
      pendingStopRequests: new Map(),
    }

    const onMessage = (event: MessageEvent) => {
      handleWorkerMessage(managed, event)
    }
    // eslint-disable-next-line local-rules/disallow-zone-js-patched-values
    port.addEventListener('message', onMessage)
    ;(managed as { stopListening: () => void }).stopListening = () => {
      // eslint-disable-next-line local-rules/disallow-zone-js-patched-values
      port.removeEventListener('message', onMessage)
    }
    port.start()

    workers.set(workerId, managed)

    if (worker && finalizationRegistry) {
      finalizationRegistry.register(worker, workerId, port)
    }

    if (state === 'running') {
      postToPort(port, {
        type: 'start',
        config: {
          sampleIntervalMs: profilerConfiguration.sampleIntervalMs,
          collectIntervalMs: profilerConfiguration.collectIntervalMs,
        },
      })
    } else if (state === 'stopped') {
      postToPort(port, {
        type: 'stop',
        discard: discardTraces,
      })
    }
  }

  function handleWorkerMessage(managed: ManagedWorker, event: MessageEvent): void {
    const data = event.data as WorkerToMainMessage | undefined
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
      return
    }

    switch (data.type) {
      case 'hello':
        handleHello(managed, data)
        break
      case 'trace':
        handleTrace(managed, data)
        break
      case 'register_worker':
        handleRegisterSubWorker(managed, data, event.ports[0])
        break
      case 'stop_worker':
        handleStopSubWorker(managed, data)
        break
      case 'closed':
        cleanupWorker(managed.workerId)
        break
    }
  }

  function handleHello(managed: ManagedWorker, message: WorkerHelloMessage): void {
    if (message.name) {
      managed.helloName = message.name
    }
    if (message.url) {
      managed.url = message.url
    }
    if (message.parentThreadId) {
      managed.parentThreadId = message.parentThreadId
    }

    if (message.status === 'error' && message.errorReason === 'missing-document-policy-header') {
      display.warn(
        '[DD_RUM] Web Worker profiler startup failed. Ensure your server includes the `Document-Policy: js-profiling` response header when serving the worker script.'
      )
    }
  }

  function handleTrace(managed: ManagedWorker, message: WorkerTraceMessage): void {
    if (discardTraces) {
      return
    }

    if (message.sourceCodeContext) {
      managed.sourceCodeContext = {
        ...managed.sourceCodeContext,
        ...message.sourceCodeContext,
      }
    }

    assembleWorker({
      trace: message.trace,
      startClocks: message.startClocks,
      endClocks: message.endClocks,
      timeOrigin: message.timeOrigin,
      sampleInterval: message.sampleInterval,
      sessionId: activeSessionId ?? getSessionId(),
      workerId: managed.workerId,
      parentThreadId: managed.parentThreadId,
      workerName: resolveWorkerName(managed),
      sourceCodeContext: managed.sourceCodeContext,
    })
  }

  function handleRegisterSubWorker(
    parent: ManagedWorker,
    message: WorkerRegisterSubWorkerMessage,
    childPort: MessagePort | undefined
  ): void {
    if (!childPort) {
      return
    }
    attachWorkerPort({
      workerId: message.workerId,
      // Always use the coordinator's authoritative parent workerId so child `parent_thread_id`
      // matches parent `thread_id` even when parent connected via `createWorkerProfilingPort()`.
      parentThreadId: parent.workerId,
      name: message.name,
      port: childPort,
    })
  }

  function handleStopSubWorker(parent: ManagedWorker, message: WorkerStopSubWorkerMessage): void {
    void stopWorker(message.workerId, {
      flush: message.flush,
      timeoutMs: message.timeoutMs,
    }).then(() => {
      if (workers.has(parent.workerId)) {
        postToPort(parent.port, {
          type: 'worker_stopped',
          requestId: message.requestId,
        })
      }
    })
  }

  function start(): void {
    state = 'running'
    discardTraces = false
    activeSessionId = getSessionId()

    const startMessage: MainToWorkerMessage = {
      type: 'start',
      config: {
        sampleIntervalMs: profilerConfiguration.sampleIntervalMs,
        collectIntervalMs: profilerConfiguration.collectIntervalMs,
      },
    }

    workers.forEach((managed) => {
      postToPort(managed.port, startMessage)
    })
  }

  function stop({ discard = false, closePorts = false } = {}): void {
    const wasRunning = state === 'running'
    state = 'stopped'
    discardTraces = discard

    const workerIds = Array.from(workers.keys())
    if (closePorts && !discard && wasRunning) {
      // Flush each running worker and close its port once the final trace + `closed` arrive
      // (bounded by DEFAULT_WORKER_TERMINATE_TIMEOUT_MS so unresponsive workers don't leak ports).
      workerIds.forEach((workerId) => {
        const managed = workers.get(workerId)
        if (!managed) {
          return
        }
        const requestId = generateUUID()
        const timeoutId = setTimeout(() => {
          managed.pendingStopRequests.delete(requestId)
          cleanupWorker(workerId)
        }, DEFAULT_WORKER_TERMINATE_TIMEOUT_MS)

        managed.pendingStopRequests.set(requestId, {
          resolve: () => {
            clearTimeout(timeoutId)
          },
          timeoutId,
        })

        postToPort(managed.port, {
          type: 'flush_and_stop',
          requestId,
        })
      })
      return
    }

    const stopMessage: MainToWorkerMessage = {
      type: 'stop',
      discard,
    }

    workerIds.forEach((workerId) => {
      const managed = workers.get(workerId)
      if (!managed) {
        return
      }
      postToPort(managed.port, stopMessage)
      if (closePorts) {
        cleanupWorker(workerId)
      }
    })
  }

  function flush(): void {
    if (state !== 'running') {
      return
    }
    const flushMessage: MainToWorkerMessage = { type: 'flush' }
    workers.forEach((managed) => {
      postToPort(managed.port, flushMessage)
    })
  }

  function stopWorker(
    workerId: string,
    { flush: shouldFlush = true, timeoutMs = DEFAULT_WORKER_TERMINATE_TIMEOUT_MS } = {}
  ): Promise<void> {
    const managed = workers.get(workerId)
    if (!managed) {
      return Promise.resolve()
    }

    if (!shouldFlush || state === 'stopped') {
      postToPort(managed.port, { type: 'stop', discard: true })
      cleanupWorker(workerId)
      return Promise.resolve()
    }

    return new Promise<void>((resolve) => {
      const requestId = generateUUID()
      const timeoutId = setTimeout(() => {
        managed.pendingStopRequests.delete(requestId)
        cleanupWorker(workerId)
        resolve()
      }, timeoutMs)

      managed.pendingStopRequests.set(requestId, {
        resolve: () => {
          clearTimeout(timeoutId)
          resolve()
        },
        timeoutId,
      })

      postToPort(managed.port, {
        type: 'flush_and_stop',
        requestId,
      })
    })
  }

  function cleanupWorker(workerId: string): void {
    const managed = workers.get(workerId)
    if (!managed) {
      return
    }

    workers.delete(workerId)
    managed.stopListening()

    if (finalizationRegistry) {
      try {
        finalizationRegistry.unregister(managed.port)
      } catch {
        // Ignore if not registered (e.g. port-only or nested worker registration)
      }
    }

    managed.pendingStopRequests.forEach((pending) => {
      clearTimeout(pending.timeoutId)
      pending.resolve()
    })
    managed.pendingStopRequests.clear()

    try {
      managed.port.close()
    } catch {
      // Ignore close errors
    }
  }

  return {
    attachWorkerPort,
    start,
    stop,
    flush,
    stopWorker,
    getActiveWorkerCount: () => workers.size,
  }
}

function resolveWorkerName(managed: ManagedWorker): string | undefined {
  if (managed.explicitName) {
    return managed.explicitName
  }
  if (managed.helloName) {
    return managed.helloName
  }
  return extractScriptBasename(managed.url)
}

function extractScriptBasename(url: string | undefined): string | undefined {
  if (!url || url.startsWith('blob:') || url.startsWith('data:')) {
    return undefined
  }
  const withoutHashOrQuery = url.split(/[?#]/)[0]
  const lastSlashIndex = withoutHashOrQuery.lastIndexOf('/')
  const basename = lastSlashIndex === -1 ? withoutHashOrQuery : withoutHashOrQuery.slice(lastSlashIndex + 1)
  return basename || undefined
}
