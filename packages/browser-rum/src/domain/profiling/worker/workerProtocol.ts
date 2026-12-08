import type { ClocksState } from '@datadog/js-core/time'
import type { ProfilerTrace } from '@datadog/js-core/util'

/**
 * Property key used to recognize the one-time `MessagePort` handshake message
 * sent via `worker.postMessage(...)`.
 */
export const WORKER_PROFILING_HANDSHAKE_KEY = '__dd_worker_profiling_handshake'

export const WORKER_PROFILING_PROTOCOL_VERSION = 1

/** Default timeout when waiting for a worker to flush before calling `worker.terminate()`. */
export const DEFAULT_WORKER_TERMINATE_TIMEOUT_MS = 500

/**
 * Default safety timeout inside the worker: if no `MessagePort` connects within this period,
 * the eagerly started `self.Profiler` is stopped and discarded to prevent leaks.
 */
export const DEFAULT_WORKER_ORPHAN_TIMEOUT_MS = 30_000

/** Maximum number of completed traces buffered inside a worker before the main thread allows emission. */
export const MAX_BUFFERED_WORKER_TRACES = 2

export type WorkerProfilerErrorReason =
  'not-supported-by-browser' | 'missing-document-policy-header' | 'unexpected-exception'

export type WorkerTraceReason = 'interval' | 'buffer_full' | 'flush' | 'stop' | 'close'

export interface ProfileWorkerOptions {
  /**
   * Optional human-readable name for the worker, used in the `worker_name` profile tag.
   * Overrides `self.name` reported by the worker.
   */
  name?: string
}

export interface WorkerProfilerHandle {
  /**
   * Stop profiling this worker and flush any collected samples.
   */
  stop: () => Promise<void>

  /**
   * Flush any collected samples (bounded by `timeoutMs`) and then terminate the worker.
   */
  terminate: (timeoutMs?: number) => Promise<void>
}

export interface WorkerProfilingPortHandle {
  /**
   * `MessagePort` to transfer to the worker and pass to `workerProfiler.connect(port)`.
   */
  port: MessagePort

  /**
   * Stop profiling this worker and flush any collected samples.
   */
  stop: () => Promise<void>
}

export interface WorkerPortRegistration {
  readonly workerId: string
  readonly port: MessagePort
  readonly worker?: Worker
  readonly name?: string
  readonly parentThreadId?: string
}

export interface WorkerSourceCodeContextEntry {
  service?: string
  version?: string
  ddDebugId?: string
}

export interface WorkerProfilingHandshakeMessage {
  readonly [WORKER_PROFILING_HANDSHAKE_KEY]: typeof WORKER_PROFILING_PROTOCOL_VERSION
  readonly workerId: string
  readonly name?: string
}

export interface WorkerHelloMessage {
  readonly type: 'hello'
  readonly workerId: string
  readonly parentThreadId?: string
  readonly name?: string
  readonly url?: string
  readonly timeOrigin: number
  readonly status: 'running' | 'error'
  readonly errorReason?: WorkerProfilerErrorReason
}

export interface WorkerTraceMessage {
  readonly type: 'trace'
  readonly workerId: string
  readonly trace: ProfilerTrace
  readonly startClocks: ClocksState
  readonly endClocks: ClocksState
  readonly timeOrigin: number
  readonly sampleInterval?: number
  readonly sourceCodeContext?: Record<string, WorkerSourceCodeContextEntry>
  readonly reason: WorkerTraceReason
  readonly requestId?: string
}

/**
 * Sent by a parent worker to register a nested dedicated worker directly with the main thread.
 * Accompanied by a transferred `MessagePort` in `event.ports[0]`.
 */
export interface WorkerRegisterSubWorkerMessage {
  readonly type: 'register_worker'
  readonly workerId: string
  readonly parentThreadId: string
  readonly name?: string
}

/**
 * Sent by a parent worker when calling `subHandle.stop()` or `subHandle.terminate()` on a nested
 * worker, asking the main thread to flush and stop that nested worker over its direct port.
 */
export interface WorkerStopSubWorkerMessage {
  readonly type: 'stop_worker'
  readonly workerId: string
  readonly requestId: string
  readonly flush: boolean
  readonly timeoutMs?: number
}

export interface WorkerClosedMessage {
  readonly type: 'closed'
  readonly workerId: string
  readonly requestId?: string
}

export type WorkerToMainMessage =
  | WorkerHelloMessage
  | WorkerTraceMessage
  | WorkerRegisterSubWorkerMessage
  | WorkerStopSubWorkerMessage
  | WorkerClosedMessage

export interface MainStartWorkerMessage {
  readonly type: 'start'
  readonly config: {
    readonly sampleIntervalMs: number
    readonly collectIntervalMs: number
  }
}

export interface MainStopWorkerMessage {
  readonly type: 'stop'
  readonly discard: boolean
}

export interface MainFlushWorkerMessage {
  readonly type: 'flush'
  readonly requestId?: string
}

export interface MainFlushAndStopWorkerMessage {
  readonly type: 'flush_and_stop'
  readonly requestId: string
}

export interface MainSubWorkerStoppedMessage {
  readonly type: 'worker_stopped'
  readonly requestId: string
}

export type MainToWorkerMessage =
  | MainStartWorkerMessage
  | MainStopWorkerMessage
  | MainFlushWorkerMessage
  | MainFlushAndStopWorkerMessage
  | MainSubWorkerStoppedMessage

export function isWorkerProfilingHandshake(data: unknown): data is WorkerProfilingHandshakeMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as Record<string, unknown>)[WORKER_PROFILING_HANDSHAKE_KEY] === WORKER_PROFILING_PROTOCOL_VERSION &&
    typeof (data as Record<string, unknown>).workerId === 'string'
  )
}
