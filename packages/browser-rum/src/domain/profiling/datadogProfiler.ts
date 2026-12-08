import { globalObject, mockable, clearTimeout, setTimeout, generateUUID } from '@datadog/js-core/util'
import { addEventListener, DOM_EVENT } from '@datadog/js-core/dom'
import type { Profiler } from '@datadog/js-core/util'
import { clocksNow } from '@datadog/js-core/time'
import type { ClocksState } from '@datadog/js-core/time'
import type { SessionManager, DeflateEncoderStreamId, Encoder } from '@datadog/browser-core'
import { canUseEventBridge, display, isSampled, correctedChildSampleRate } from '@datadog/browser-core'
import { monitorError } from '@datadog/js-core/monitor'

import type {
  LifeCycle,
  ProfilerExtension,
  ProfilerHost,
  RumConfiguration,
  ViewHistory,
} from '@datadog/browser-rum-core'
import { LifeCycleEventType } from '@datadog/browser-rum-core'
import type { RumProfilerInstance, RumProfilerRunningInstance, RUMProfiler, RUMProfilerConfiguration } from './types'
import type { ProfilingContextManager } from './profilingContext'
import { takeEarlyCollectionProfiler } from './earlyCollectionProfiler'
import type { EarlyCollectionProfiler } from './earlyCollectionProfiler'
import { checkProfilingQuota } from './quotaCheck'
import type { QuotaResult } from './quotaCheck'
import { createProfileAssembly } from './profileAssembly'
import { createBridgeEmitter } from './transport/profilingBridge'
import { createFormDataEmitter } from './transport/formDataEmitter'

export const DEFAULT_RUM_PROFILER_CONFIGURATION: RUMProfilerConfiguration = {
  sampleIntervalMs: 10, // Sample stack trace every 10ms
  collectIntervalMs: 60000, // Collect data every minute
  minProfileDurationMs: 5000, // Require at least 5 seconds of profile data to reduce noise and cost
}

export function createRumProfiler(
  configuration: RumConfiguration,
  lifeCycle: LifeCycle,
  session: SessionManager,
  profilingContextManager: ProfilingContextManager,
  createEncoder: (streamId: DeflateEncoderStreamId) => Encoder,
  viewHistory: ViewHistory,
  profilerConfiguration: RUMProfilerConfiguration = DEFAULT_RUM_PROFILER_CONFIGURATION
): RUMProfiler {
  const mainThreadId = generateUUID()
  const emitPayload = canUseEventBridge()
    ? mockable(createBridgeEmitter)()
    : mockable(createFormDataEmitter)(configuration, lifeCycle, createEncoder)
  const profileAssembly = createProfileAssembly(
    configuration,
    lifeCycle,
    viewHistory,
    profilerConfiguration,
    emitPayload,
    mainThreadId
  )

  // Extensions (e.g. the Web Worker Profiling subpath plugin) attach to the profiler through the
  // `registerProfilerExtension` seam and emit their traces via `host`.
  const extensions = new Set<ProfilerExtension>()
  let hasStarted = false
  const host: ProfilerHost = {
    mainThreadId,
    sampleIntervalMs: profilerConfiguration.sampleIntervalMs,
    collectIntervalMs: profilerConfiguration.collectIntervalMs,
    getSessionId: () => session.findTrackedSession()?.id,
    emitTrace: profileAssembly.emitExtensionTrace,
  }

  const cleanupTasks: Array<() => void> = []

  let instance: RumProfilerInstance = { state: 'stopped' }
  let quotaCheckGeneration = 0

  function start() {
    startProfiling()

    if (instance.state === 'running' && !cleanupTasks.length) {
      cleanupTasks.push(
        addEventListener(window, DOM_EVENT.VISIBILITY_CHANGE, () => {
          if (document.visibilityState === 'hidden') {
            pauseProfilerInstance()
          } else if (instance.state === 'paused' && document.visibilityState === 'visible') {
            startNextProfilerInstance()
          }
        }).stop,
        addEventListener(window, DOM_EVENT.BEFORE_UNLOAD, () => {
          if (instance.state === 'running') {
            startNextProfilerInstance()
          }
          extensions.forEach((extension) => extension.onFlush())
        }).stop,
        lifeCycle.subscribe(LifeCycleEventType.SESSION_EXPIRED, () => {
          stopProfiling()
        }).unsubscribe,
        lifeCycle.subscribe(LifeCycleEventType.SESSION_RENEWED, () => {
          if (instance.state === 'stopped' && isCurrentSessionSampled()) {
            startProfiling()
          }
        }).unsubscribe
      )
    }
  }

  function stop() {
    cleanupTasks.forEach((task) => task())
    cleanupTasks.length = 0
    stopProfiling(undefined, true)
  }

  function isCurrentSessionSampled(): boolean {
    const currentSession = session.findTrackedSession()

    return (
      currentSession !== undefined &&
      isSampled(
        currentSession.id,
        correctedChildSampleRate(configuration.sessionSampleRate, configuration.profilingSampleRate)
      )
    )
  }

  function startProfiling(): void {
    if (instance.state === 'running') {
      return
    }

    // Start profiler instance. When collection was started by the early
    // collection package (a standalone snippet evaluated before the SDK
    // bundle), adopt its running Profiler instance as the first instance, so
    // the first collected profile covers the early collection period.
    startNextProfilerInstance(takeEarlyCollectionProfiler())
    hasStarted = true
    extensions.forEach((extension) => extension.onStart(host))
    triggerQuotaCheck()
  }

  function triggerQuotaCheck() {
    if (canUseEventBridge()) {
      // Quota check only in non-bridge mode.
      return
    }
    // Optimistic: profiler already recording, only gates sending.
    // Generation counter invalidates results from a prior session (incremented on each start() call).
    // State guard handles cancellation within the session (cleanup, session expiry, etc.).
    const checkGeneration = ++quotaCheckGeneration
    const sessionId = session.findTrackedSession()?.id
    if (sessionId) {
      mockable(checkProfilingQuota)(configuration, sessionId)
        .then((result) => {
          if (
            checkGeneration === quotaCheckGeneration &&
            (instance.state === 'running' || instance.state === 'paused') &&
            result.decision === 'quota_ko'
          ) {
            stopProfiling(result)
          }
        })
        .catch(monitorError)
    }
  }

  function stopProfiling(quotaResult?: QuotaResult, stoppedByUser = false) {
    const previousInstance = instance

    // Update state synchronously so SESSION_RENEWED check works immediately
    instance = { state: 'stopped' }

    if (previousInstance.state === 'running') {
      stopRunningProfiler(previousInstance, { assemble: quotaResult?.decision !== 'quota_ko' })
    }

    hasStarted = false
    extensions.forEach((extension) =>
      extension.onStop({
        discard: quotaResult?.decision === 'quota_ko',
        closePorts: stoppedByUser,
      })
    )

    // Update Profiling status once the Profiler has been stopped.
    profilingContextManager.set({ status: 'stopped', error_reason: undefined, quota_reason: quotaResult?.reason })
  }

  function startNextProfilerInstance(earlyProfiler?: EarlyCollectionProfiler): void {
    // These APIs might be unavailable in some browsers. When adopting an
    // early collection Profiler instance, the constructor was necessarily
    // available (the early collection package used it), so the check holds.
    const profilerConstructor = globalObject.Profiler

    if (!profilerConstructor) {
      profilingContextManager.set({ status: 'error', error_reason: 'not-supported-by-browser' })
      throw new Error('RUM Profiler is not supported in this browser.')
    }

    // Collect data from previous running instance (fire-and-forget)
    if (instance.state === 'running') {
      stopRunningProfiler(instance)
    }

    let profiler: Profiler
    let startClocks: ClocksState
    if (earlyProfiler) {
      // Adopt the Profiler instance started by the early collection package,
      // so the first collected profile covers the early collection period.
      profiler = earlyProfiler.profiler
      startClocks = earlyProfiler.startClocks
    } else {
      try {
        // We have to create new Profiler each time we start a new instance
        profiler = new profilerConstructor({
          sampleInterval: profilerConfiguration.sampleIntervalMs,
          // Keep buffer size at 1.5 times of minimum required to collect data for a profiling instance
          maxBufferSize: Math.round(
            (profilerConfiguration.collectIntervalMs * 1.5) / profilerConfiguration.sampleIntervalMs
          ),
        })
      } catch (e) {
        if (e instanceof Error && e.message.includes('disabled by Document Policy')) {
          // Missing Response Header (`js-profiling`) that is required to enable the profiler.
          // We should suggest the user to enable the Response Header in their server configuration.
          display.warn(
            '[DD_RUM] Profiler startup failed. Ensure your server includes the `Document-Policy: js-profiling` response header when serving HTML pages.',
            e
          )
          profilingContextManager.set({ status: 'error', error_reason: 'missing-document-policy-header' })
        } else {
          profilingContextManager.set({ status: 'error', error_reason: 'unexpected-exception' })
        }
        return
      }
      startClocks = clocksNow()
    }

    profilingContextManager.set({
      status: 'running',
      error_reason: undefined,
      // `early` when adopting the Profiler instance started by the early
      // collection package: the first profile covers the early collection
      // period. The field is absent for instances the SDK starts itself, so
      // only early collection is reported in `_dd.profiling`.
      ...(earlyProfiler ? { collection_type: 'early' as const } : {}),
    })

    // Kick-off the new instance. Caveat for the early collection adoption: the
    // early Profiler's buffer (~9,000 samples, ~90 s at the 10 ms interval,
    // ~144 s if the browser clamps to a coarser one) can fill before the SDK
    // takes over. An exhausted instance is undetectable at adoption: it keeps
    // `stopped: false` and nothing in its API surface reveals it. We do not
    // track buffer exhaustion in the early collection contract; the instance
    // is adopted as running and the normal collection interval does the
    // rollover. In that rare case (the SDK evaluated more than ~90 s after
    // page load), the buffered samples are preserved and emitted, but no new
    // sample is taken until adoption + collectIntervalMs (~60 s later).
    instance = {
      state: 'running',
      startClocks,
      profiler,
      timeoutId: setTimeout(startNextProfilerInstance, profilerConfiguration.collectIntervalMs),
      sessionId: session.findTrackedSession()?.id,
    }

    // Add event handler case we overflow the buffer
    // eslint-disable-next-line local-rules/disallow-zone-js-patched-values -- FIXME use the `addEventListener` helper
    profiler.addEventListener('samplebufferfull', handleSampleBufferFull)
  }

  function stopRunningProfiler(runningInstance: RumProfilerRunningInstance, { assemble = true } = {}) {
    // Cleanup instance
    clearTimeout(runningInstance.timeoutId)
    // eslint-disable-next-line local-rules/disallow-zone-js-patched-values -- FIXME use the `addEventListener` helper
    runningInstance.profiler.removeEventListener('samplebufferfull', handleSampleBufferFull)

    const { startClocks, sessionId } = runningInstance
    const endClocks = clocksNow()
    runningInstance.profiler
      .stop()
      .then((trace) => {
        if (assemble) {
          profileAssembly.assemble(trace, startClocks, endClocks, sessionId)
        }
      })
      .catch(monitorError)
  }

  function pauseProfilerInstance() {
    if (instance.state !== 'running') {
      return
    }

    // Capture the running instance before changing state
    const runningInstance = instance

    // Update state synchronously
    instance = { state: 'paused' }

    // Collect and send profile data in background
    stopRunningProfiler(runningInstance)
  }

  function handleSampleBufferFull(): void {
    startNextProfilerInstance()
  }

  function isStopped() {
    return instance.state === 'stopped'
  }

  function isRunning() {
    return instance.state === 'running'
  }

  function isPaused() {
    return instance.state === 'paused'
  }

  function attachExtension(extension: ProfilerExtension) {
    extensions.add(extension)
    if (hasStarted) {
      extension.onStart(host)
    }
  }

  return { start, stop, isStopped, isRunning, isPaused, attachExtension }
}
