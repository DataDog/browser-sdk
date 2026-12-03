import type { Profiler, ProfilerConstructor, ProfilerTrace } from '@datadog/js-core/util'
import type { ClocksState, RelativeTime, TimeStamp } from '@datadog/js-core/time'
import type { ProfileWorkerOptions, WorkerProfilerHandle, WorkerProfilingPortHandle } from '@datadog/browser-rum-core'
import type {
  MainToWorkerMessage,
  WorkerProfilerErrorReason,
  WorkerSourceCodeContextEntry,
  WorkerToMainMessage,
  WorkerTraceReason,
} from './workerProtocol'
import {
  DEFAULT_WORKER_ORPHAN_TIMEOUT_MS,
  DEFAULT_WORKER_TERMINATE_TIMEOUT_MS,
  isWorkerProfilingHandshake,
  MAX_BUFFERED_WORKER_TRACES,
  WORKER_PROFILING_HANDSHAKE_KEY,
  WORKER_PROFILING_PROTOCOL_VERSION,
} from './workerProtocol'

const DEFAULT_SAMPLE_INTERVAL_MS = 10
const DEFAULT_COLLECT_INTERVAL_MS = 60_000

type WorkerTimeoutId = ReturnType<typeof setTimeout>

export interface StartWorkerProfilingOptions {
  /**
   * Optional human-readable name for this worker (overrides `self.name`).
   */
  name?: string

  /**
   * Safety timeout (ms) after which an eager profiler that has not received a main-thread
   * `start`/`stop` decision stops and discards its buffer.
   * Defaults to 30000ms.
   */
  orphanTimeoutMs?: number
}

export interface WorkerProfiler {
  /**
   * Explicitly connect a `MessagePort` created by `datadogRum.createWorkerProfilingPort()` or a
   * parent worker's `workerProfiler.createWorkerProfilingPort()`.
   */
  connect: (port: MessagePort) => void

  /**
   * Attach a nested dedicated Web Worker so it reports profiles directly to the main thread.
   */
  profileWorker: (worker: Worker, options?: ProfileWorkerOptions) => WorkerProfilerHandle

  /**
   * Create a `MessagePort` for a nested dedicated Web Worker using a custom message protocol.
   */
  createWorkerProfilingPort: (options?: ProfileWorkerOptions) => WorkerProfilingPortHandle

  /**
   * Stop profiling this worker and flush any collected samples to the main thread.
   */
  stop: () => Promise<void>

  /**
   * Flush any collected samples to the main thread, close the profiling port, and call `self.close()`.
   */
  close: () => Promise<void>
}

export interface WorkerGlobalTarget {
  Profiler?: ProfilerConstructor
  name?: string
  location?: { href?: string }
  DD_SOURCE_CODE_CONTEXT?: Record<string, WorkerSourceCodeContextEntry>
  addEventListener?: (type: string, listener: (event: MessageEvent) => void) => void
  removeEventListener?: (type: string, listener: (event: MessageEvent) => void) => void
  close?: () => void
}

interface BufferedTrace {
  readonly trace: ProfilerTrace
  readonly startClocks: ClocksState
  readonly endClocks: ClocksState
  readonly sampleInterval: number
  readonly reason: WorkerTraceReason
  readonly requestId?: string
}

interface PendingSubWorker {
  readonly workerId: string
  readonly name?: string
  readonly portToMain: MessagePort
}

interface PendingSubWorkerStop {
  readonly resolve: () => void
  readonly timeoutId: WorkerTimeoutId
}

let activeWorkerProfiler: WorkerProfiler | undefined

function workerClocksNow(): ClocksState {
  return {
    relative: performance.now() as RelativeTime,
    timeStamp: new Date().getTime() as TimeStamp,
  }
}

function workerGenerateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16)
    const value = char === 'x' ? random : (random % 4) + 8
    return value.toString(16)
  })
}

function workerSetTimeout(callback: () => void, delayMs: number): WorkerTimeoutId {
  // Zone.js does not run in Web Workers; using native timers keeps the worker bundle dependency-free.
  // eslint-disable-next-line local-rules/disallow-zone-js-patched-values
  return setTimeout(callback, delayMs)
}

function workerClearTimeout(timeoutId: WorkerTimeoutId | undefined): void {
  if (timeoutId !== undefined) {
    // eslint-disable-next-line local-rules/disallow-zone-js-patched-values
    clearTimeout(timeoutId)
  }
}

/**
 * Start profiling inside a dedicated Web Worker.
 *
 * Call this at the top of your worker script before registering `onmessage` handlers.
 * Profiling begins immediately (eagerly) so worker startup work is captured; if the RUM
 * session is not sampled or no main-thread decision arrives, the profiler stops and discards its buffer.
 */
export function startWorkerProfiling(options?: StartWorkerProfilingOptions): WorkerProfiler {
  if (activeWorkerProfiler) {
    return activeWorkerProfiler
  }
  activeWorkerProfiler = createWorkerProfiler(options)
  return activeWorkerProfiler
}

/**
 * Resets the singleton worker profiler instance. Intended for unit tests.
 *
 * @internal
 */
export function resetWorkerProfiler(): void {
  activeWorkerProfiler = undefined
}

/**
 * Creates a worker profiler bound to the given worker global target.
 *
 * @internal
 */
export function createWorkerProfiler(
  options: StartWorkerProfilingOptions = {},
  // eslint-disable-next-line no-restricted-syntax
  target: WorkerGlobalTarget = globalThis
): WorkerProfiler {
  let workerId = workerGenerateUUID()
  let explicitName = options.name
  let sampleIntervalMs = DEFAULT_SAMPLE_INTERVAL_MS
  let collectIntervalMs = DEFAULT_COLLECT_INTERVAL_MS
  const timeOrigin =
    typeof performance !== 'undefined' && typeof performance.timeOrigin === 'number'
      ? performance.timeOrigin
      : new Date().getTime()

  // Lifecycle state:
  // - 'pending': eagerly sampling while awaiting main-thread `start` / `stop` decision
  // - 'running': approved by main thread; emitting traces directly over `port`
  // - 'stopped': stopped by main thread (e.g. SESSION_EXPIRED / quota_ko / not sampled); port stays open for restart
  // - 'closed': permanently shut down (close() / stop() / flush_and_stop / orphan timeout)
  let state: 'pending' | 'running' | 'stopped' | 'closed' = 'pending'
  let errorReason: WorkerProfilerErrorReason | undefined
  let currentProfiler: Profiler | undefined
  let currentStartClocks: ClocksState | undefined
  let collectTimeoutId: WorkerTimeoutId | undefined

  let port: MessagePort | undefined
  let pendingTraces: BufferedTrace[] = []
  let pendingSubWorkers: PendingSubWorker[] = []
  const pendingSubWorkerStops = new Map<string, PendingSubWorkerStop>()
  const attachedSubWorkers = new WeakMap<Worker, WorkerProfilerHandle>()
  let lastSentContextKeyCount = 0

  // Keep the orphan timeout armed until the main thread explicitly sends `start` or `stop`
  // (not cleared on `connect()`), so workers on pages that never call `datadogRum.init()`
  // still stop and discard their eager profiler.
  let orphanTimeoutId: WorkerTimeoutId | undefined = workerSetTimeout(() => {
    orphanTimeoutId = undefined
    if (state === 'pending') {
      shutdownLocal(true)
    }
  }, options.orphanTimeoutMs ?? DEFAULT_WORKER_ORPHAN_TIMEOUT_MS)

  const handleHandshakeMessage = (event: MessageEvent) => {
    if (!isWorkerProfilingHandshake(event.data)) {
      return
    }
    const receivedPort = event.ports[0]
    if (!receivedPort) {
      return
    }
    if (typeof event.stopImmediatePropagation === 'function') {
      event.stopImmediatePropagation()
    }
    workerId = event.data.workerId
    if (event.data.name && !explicitName) {
      explicitName = event.data.name
    }
    connect(receivedPort)
  }

  target.addEventListener?.('message', handleHandshakeMessage)

  // Eagerly start profiling immediately so worker initialization work is captured.
  startNextProfilerInstance()

  function removeHandshakeListener(): void {
    target.removeEventListener?.('message', handleHandshakeMessage)
  }

  function clearOrphanTimeout(): void {
    if (orphanTimeoutId !== undefined) {
      workerClearTimeout(orphanTimeoutId)
      orphanTimeoutId = undefined
    }
  }

  function startNextProfilerInstance(): void {
    if (state !== 'pending' && state !== 'running') {
      return
    }

    const ProfilerCtor = target.Profiler
    if (!ProfilerCtor) {
      errorReason = 'not-supported-by-browser'
      return
    }

    let nextProfiler: Profiler
    try {
      nextProfiler = new ProfilerCtor({
        sampleInterval: sampleIntervalMs,
        maxBufferSize: Math.round((collectIntervalMs * 1.5) / sampleIntervalMs),
      })
    } catch (e) {
      if (e instanceof Error && (e.message.includes('disabled by Document Policy') || e.name === 'NotAllowedError')) {
        errorReason = 'missing-document-policy-header'
      } else {
        errorReason = 'unexpected-exception'
      }
      return
    }

    errorReason = undefined
    currentProfiler = nextProfiler
    currentStartClocks = workerClocksNow()
    collectTimeoutId = workerSetTimeout(() => {
      void rolloverProfiler('interval')
    }, collectIntervalMs)

    // eslint-disable-next-line local-rules/disallow-zone-js-patched-values
    nextProfiler.addEventListener('samplebufferfull', handleSampleBufferFull)
  }

  function handleSampleBufferFull(): void {
    void rolloverProfiler('buffer_full')
  }

  function stopCurrentProfilerInstance(
    reason: WorkerTraceReason,
    {
      discard = false,
      forceEmit = false,
      requestId,
    }: { discard?: boolean; forceEmit?: boolean; requestId?: string } = {}
  ): Promise<void> {
    if (collectTimeoutId !== undefined) {
      workerClearTimeout(collectTimeoutId)
      collectTimeoutId = undefined
    }

    const runningProfiler = currentProfiler
    const startClocks = currentStartClocks
    currentProfiler = undefined
    currentStartClocks = undefined

    if (!runningProfiler || !startClocks) {
      return Promise.resolve()
    }

    // eslint-disable-next-line local-rules/disallow-zone-js-patched-values
    runningProfiler.removeEventListener('samplebufferfull', handleSampleBufferFull)
    const endClocks = workerClocksNow()
    const actualSampleInterval =
      typeof runningProfiler.sampleInterval === 'number' ? runningProfiler.sampleInterval : sampleIntervalMs

    return runningProfiler
      .stop()
      .then((trace) => {
        if (discard) {
          return
        }
        const completed: BufferedTrace = {
          trace,
          startClocks,
          endClocks,
          sampleInterval: actualSampleInterval,
          reason,
          requestId,
        }
        if (forceEmit && port) {
          sendTrace(completed)
        } else {
          handleCompletedTrace(completed)
        }
      })
      .catch(() => {
        // Swallow stop errors inside worker so user code is never affected
      })
  }

  function rolloverProfiler(reason: WorkerTraceReason, requestId?: string): Promise<void> {
    const stopPromise = stopCurrentProfilerInstance(reason, { discard: false, requestId })
    if (state === 'pending' || state === 'running') {
      startNextProfilerInstance()
    }
    return stopPromise
  }

  function handleCompletedTrace(completed: BufferedTrace): void {
    if (state === 'running' && port) {
      sendTrace(completed)
      return
    }

    if (state === 'pending') {
      if (pendingTraces.length >= MAX_BUFFERED_WORKER_TRACES) {
        pendingTraces.shift()
      }
      pendingTraces.push(completed)
    }
  }

  function readUpdatedSourceCodeContext(): Record<string, WorkerSourceCodeContextEntry> | undefined {
    const sourceCodeContext = target.DD_SOURCE_CODE_CONTEXT
    if (!sourceCodeContext || typeof sourceCodeContext !== 'object') {
      return undefined
    }
    const keys = Object.keys(sourceCodeContext)
    if (keys.length === 0 || keys.length === lastSentContextKeyCount) {
      return undefined
    }
    lastSentContextKeyCount = keys.length
    return sourceCodeContext
  }

  function sendTrace(completed: BufferedTrace): void {
    if (!port) {
      return
    }
    const message: WorkerToMainMessage = {
      type: 'trace',
      workerId,
      trace: completed.trace,
      startClocks: completed.startClocks,
      endClocks: completed.endClocks,
      timeOrigin,
      sampleInterval: completed.sampleInterval,
      sourceCodeContext: readUpdatedSourceCodeContext(),
      reason: completed.reason,
      requestId: completed.requestId,
    }
    postToMain(message)
  }

  function postToMain(message: WorkerToMainMessage, transfer?: Transferable[]): void {
    if (!port) {
      return
    }
    try {
      if (transfer) {
        port.postMessage(message, transfer)
      } else {
        port.postMessage(message)
      }
    } catch {
      // Ignore posting errors if port was closed
    }
  }

  function handleMainMessage(event: MessageEvent): void {
    const data = event.data as MainToWorkerMessage | undefined
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
      return
    }

    switch (data.type) {
      case 'start': {
        if (state === 'closed') {
          return
        }
        clearOrphanTimeout()
        const configChanged =
          data.config.sampleIntervalMs !== sampleIntervalMs || data.config.collectIntervalMs !== collectIntervalMs
        sampleIntervalMs = data.config.sampleIntervalMs
        collectIntervalMs = data.config.collectIntervalMs

        state = 'running'

        // Flush any traces captured while eagerly profiling before `start` arrived
        const tracesToFlush = pendingTraces
        pendingTraces = []
        tracesToFlush.forEach(sendTrace)

        if (!currentProfiler) {
          startNextProfilerInstance()
        } else if (configChanged) {
          // Reschedule timer if collectIntervalMs differs from default
          workerClearTimeout(collectTimeoutId)
          collectTimeoutId = workerSetTimeout(() => {
            void rolloverProfiler('interval')
          }, collectIntervalMs)
        }
        break
      }
      case 'stop': {
        if (state === 'closed') {
          return
        }
        clearOrphanTimeout()
        const wasRunning = state === 'running'
        state = 'stopped'
        if (data.discard) {
          pendingTraces = []
          void stopCurrentProfilerInstance('stop', { discard: true })
        } else if (wasRunning) {
          // Flush active trace before stopping (e.g. SESSION_EXPIRED)
          void stopCurrentProfilerInstance('stop', { discard: false, forceEmit: true })
        } else {
          pendingTraces = []
          void stopCurrentProfilerInstance('stop', { discard: true })
        }
        break
      }
      case 'flush': {
        if (state === 'running') {
          void rolloverProfiler('flush', data.requestId)
        }
        break
      }
      case 'flush_and_stop': {
        void finishAndClosePort('stop', data.requestId)
        break
      }
      case 'worker_stopped': {
        const pending = pendingSubWorkerStops.get(data.requestId)
        if (pending) {
          pendingSubWorkerStops.delete(data.requestId)
          workerClearTimeout(pending.timeoutId)
          pending.resolve()
        }
        break
      }
    }
  }

  function finishAndClosePort(reason: WorkerTraceReason, requestId?: string): Promise<void> {
    if (state === 'closed') {
      return Promise.resolve()
    }

    const shouldEmit = state === 'running' && Boolean(port)
    state = 'closed'
    clearOrphanTimeout()
    removeHandshakeListener()
    pendingTraces = []

    // Capture current profiler and emit directly even though state transitioned to 'closed'
    if (collectTimeoutId !== undefined) {
      workerClearTimeout(collectTimeoutId)
      collectTimeoutId = undefined
    }
    const runningProfiler = currentProfiler
    const startClocks = currentStartClocks
    currentProfiler = undefined
    currentStartClocks = undefined

    const finalize = () => {
      if (port) {
        postToMain({ type: 'closed', workerId, requestId })
        closePort()
      }
      // Clean up any pending sub-workers that were never transferred
      pendingSubWorkers.forEach((sub) => {
        try {
          sub.portToMain.postMessage({ type: 'stop', discard: true })
          sub.portToMain.close()
        } catch {
          // Ignore
        }
      })
      pendingSubWorkers = []
      pendingSubWorkerStops.forEach((pending) => {
        workerClearTimeout(pending.timeoutId)
        pending.resolve()
      })
      pendingSubWorkerStops.clear()
    }

    if (!runningProfiler || !startClocks) {
      finalize()
      return Promise.resolve()
    }

    // eslint-disable-next-line local-rules/disallow-zone-js-patched-values
    runningProfiler.removeEventListener('samplebufferfull', handleSampleBufferFull)
    const endClocks = workerClocksNow()
    const actualSampleInterval =
      typeof runningProfiler.sampleInterval === 'number' ? runningProfiler.sampleInterval : sampleIntervalMs

    return runningProfiler
      .stop()
      .then((trace) => {
        if (shouldEmit && port) {
          sendTrace({ trace, startClocks, endClocks, sampleInterval: actualSampleInterval, reason, requestId })
        }
      })
      .catch(() => {
        // Ignore stop errors
      })
      .then(finalize)
  }

  function shutdownLocal(discard: boolean): void {
    state = 'closed'
    clearOrphanTimeout()
    removeHandshakeListener()
    pendingTraces = []
    void stopCurrentProfilerInstance('stop', { discard })
    if (port) {
      postToMain({ type: 'closed', workerId })
      closePort()
    }
  }

  function closePort(): void {
    if (!port) {
      return
    }
    const closingPort = port
    port = undefined
    // eslint-disable-next-line local-rules/disallow-zone-js-patched-values
    closingPort.removeEventListener('message', handleMainMessage)
    try {
      closingPort.close()
    } catch {
      // Ignore
    }
  }

  function connect(receivedPort: MessagePort): void {
    if (state === 'closed') {
      try {
        receivedPort.postMessage({ type: 'closed', workerId })
        receivedPort.close()
      } catch {
        // Ignore
      }
      return
    }

    if (port) {
      // Already connected; close duplicate port
      try {
        receivedPort.close()
      } catch {
        // Ignore
      }
      return
    }

    removeHandshakeListener()
    port = receivedPort
    // eslint-disable-next-line local-rules/disallow-zone-js-patched-values
    port.addEventListener('message', handleMainMessage)
    port.start()

    postToMain({
      type: 'hello',
      workerId,
      name: explicitName || target.name || undefined,
      url: target.location?.href,
      timeOrigin,
      status: errorReason ? 'error' : 'running',
      errorReason,
    })

    // Forward any nested workers created before this parent connected
    if (pendingSubWorkers.length > 0) {
      const queued = pendingSubWorkers
      pendingSubWorkers = []
      queued.forEach((sub) => {
        postToMain(
          {
            type: 'register_worker',
            workerId: sub.workerId,
            parentThreadId: workerId,
            name: sub.name,
          },
          [sub.portToMain]
        )
      })
    }
  }

  function stopSubWorker(subWorkerId: string, timeoutMs = DEFAULT_WORKER_TERMINATE_TIMEOUT_MS): Promise<void> {
    // If parent hasn't connected yet, we still hold portToMain directly
    const queuedIndex = pendingSubWorkers.findIndex((sub) => sub.workerId === subWorkerId)
    if (queuedIndex !== -1) {
      const [sub] = pendingSubWorkers.splice(queuedIndex, 1)
      try {
        sub.portToMain.postMessage({ type: 'stop', discard: true })
        sub.portToMain.close()
      } catch {
        // Ignore
      }
      return Promise.resolve()
    }

    if (!port) {
      return Promise.resolve()
    }

    return new Promise<void>((resolve) => {
      const requestId = workerGenerateUUID()
      // Add a small buffer over main-thread timeout so main thread's own timeout resolves first
      const timeoutId = workerSetTimeout(() => {
        pendingSubWorkerStops.delete(requestId)
        resolve()
      }, timeoutMs + 100)

      pendingSubWorkerStops.set(requestId, { resolve, timeoutId })
      postToMain({
        type: 'stop_worker',
        workerId: subWorkerId,
        requestId,
        flush: true,
        timeoutMs,
      })
    })
  }

  function createWorkerProfilingPort(subOptions?: ProfileWorkerOptions): WorkerProfilingPortHandle {
    const channel = new MessageChannel()
    const subWorkerId = workerGenerateUUID()

    if (state === 'closed') {
      channel.port1.postMessage({ type: 'stop', discard: true })
      channel.port1.close()
      return {
        port: channel.port2,
        stop: () => Promise.resolve(),
      }
    }

    if (port) {
      postToMain(
        {
          type: 'register_worker',
          workerId: subWorkerId,
          parentThreadId: workerId,
          name: subOptions?.name,
        },
        [channel.port1]
      )
    } else {
      pendingSubWorkers.push({
        workerId: subWorkerId,
        name: subOptions?.name,
        portToMain: channel.port1,
      })
    }

    return {
      port: channel.port2,
      stop: () => stopSubWorker(subWorkerId),
    }
  }

  function profileWorker(subWorker: Worker, subOptions?: ProfileWorkerOptions): WorkerProfilerHandle {
    const existingHandle = attachedSubWorkers.get(subWorker)
    if (existingHandle) {
      return existingHandle
    }

    const subWorkerId = workerGenerateUUID()
    const channel = new MessageChannel()

    if (state === 'closed') {
      channel.port1.postMessage({ type: 'stop', discard: true })
      channel.port1.close()
      subWorker.postMessage(
        {
          [WORKER_PROFILING_HANDSHAKE_KEY]: WORKER_PROFILING_PROTOCOL_VERSION,
          workerId: subWorkerId,
          name: subOptions?.name,
        },
        [channel.port2]
      )
      const handle: WorkerProfilerHandle = {
        stop: () => Promise.resolve(),
        terminate: () => {
          subWorker.terminate()
          return Promise.resolve()
        },
      }
      attachedSubWorkers.set(subWorker, handle)
      return handle
    }

    if (port) {
      postToMain(
        {
          type: 'register_worker',
          workerId: subWorkerId,
          parentThreadId: workerId,
          name: subOptions?.name,
        },
        [channel.port1]
      )
    } else {
      pendingSubWorkers.push({
        workerId: subWorkerId,
        name: subOptions?.name,
        portToMain: channel.port1,
      })
    }

    subWorker.postMessage(
      {
        [WORKER_PROFILING_HANDSHAKE_KEY]: WORKER_PROFILING_PROTOCOL_VERSION,
        workerId: subWorkerId,
        name: subOptions?.name,
      },
      [channel.port2]
    )

    const handle: WorkerProfilerHandle = {
      stop: () => stopSubWorker(subWorkerId),
      terminate: (timeoutMs?: number) =>
        stopSubWorker(subWorkerId, timeoutMs).then(() => {
          subWorker.terminate()
        }),
    }
    attachedSubWorkers.set(subWorker, handle)
    return handle
  }

  function stop(): Promise<void> {
    return finishAndClosePort('stop')
  }

  function close(): Promise<void> {
    return finishAndClosePort('close').then(() => {
      target.close?.()
    })
  }

  return {
    connect,
    profileWorker,
    createWorkerProfilingPort,
    stop,
    close,
  }
}
