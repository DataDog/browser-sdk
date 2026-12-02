import type { Profiler, TimeoutId } from '@datadog/js-core/util'
import type { ClocksState } from '@datadog/js-core/time'
import type { BrowserProfileEvent, BrowserProfilerTrace } from '../../types'

/**
 * Describes profiler session state when it's stopped
 */
export interface RumProfilerStoppedInstance {
  readonly state: 'stopped'
  readonly stateReason: 'session-expired' | 'stopped-by-user' | 'initializing' | 'quota_ko'
}

/**
 * Describes profiler session state when it's paused
 * (this happens when user focuses on a different tab)
 */
export interface RumProfilerPausedInstance {
  readonly state: 'paused'
}

/**
 * Describes profiler session state when it's running
 */
export interface RumProfilerRunningInstance {
  readonly state: 'running'
  /** Current profiler instance */
  readonly profiler: Profiler
  /** High resolution time when profiler session started */
  readonly startClocks: ClocksState
  /** Timeout id to stop current session */
  readonly timeoutId: TimeoutId
  /** Session ID */
  readonly sessionId: string | undefined
}

export type RumProfilerInstance = RumProfilerStoppedInstance | RumProfilerPausedInstance | RumProfilerRunningInstance

export interface MainThreadProfileContext {
  readonly threadType: 'main'
  readonly threadId: string
  readonly mainThreadId: string
}

export interface WorkerThreadProfileContext {
  readonly threadType: 'worker'
  readonly threadId: string
  readonly mainThreadId: string
  readonly parentThreadId: string
  readonly workerName?: string
}

export type ProfileThreadContext = MainThreadProfileContext | WorkerThreadProfileContext

export interface WorkerPortRegistration {
  readonly workerId: string
  readonly port: MessagePort
  readonly worker?: Worker
  readonly name?: string
  readonly parentThreadId?: string
}

export interface RUMProfiler {
  start: () => void
  stop: () => void
  isStopped: () => boolean
  isRunning: () => boolean
  isPaused: () => boolean
  attachWorkerPort: (registration: WorkerPortRegistration) => void
  stopWorker: (workerId: string, options?: { flush?: boolean; timeoutMs?: number }) => Promise<void>
}

export interface ProfilingPayload {
  profile: BrowserProfileEvent
  trace: BrowserProfilerTrace
}

export interface RUMProfilerConfiguration {
  sampleIntervalMs: number // Sample stack trace every x milliseconds (defaults to 10ms for Unix, 16ms on Windows)
  collectIntervalMs: number // Interval for collecting RUM Profiles (defaults to 1min)
  minProfileDurationMs: number // Minimum duration of a profile for it be sent (defaults to 5s). Profiles shorter than this duration are discarded.
}
