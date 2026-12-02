import type { ProfilerTrace } from '@datadog/js-core/util'
import { generateUUID, mockable } from '@datadog/js-core/util'
import type { ClocksState } from '@datadog/js-core/time'
import { elapsed, clocksOrigin } from '@datadog/js-core/time'
import type { LifeCycle, ProfilerExtensionTraceParams, RumConfiguration, ViewHistory } from '@datadog/browser-rum-core'
import type { BrowserProfilerTrace, ResourceDebugId } from '../../types'
import type { ProfilingPayload, RUMProfilerConfiguration } from './types'
import { createLongTaskHistory } from './contexts/longTaskHistory'
import { createActionHistory } from './contexts/actionHistory'
import { createVitalHistory } from './contexts/vitalHistory'
import { createProfilerViewHistory } from './contexts/profilerViewHistory'
import { buildProfilerDebugIds } from './profilerDebugIds'
import { buildProfileEvent } from './buildProfileEvent'

export function createProfileAssembly(
  configuration: RumConfiguration,
  lifeCycle: LifeCycle,
  viewHistory: ViewHistory,
  profilerConfiguration: RUMProfilerConfiguration,
  emitPayload: (payload: ProfilingPayload) => void,
  mainThreadId: string = generateUUID()
) {
  const longTaskHistory = mockable(createLongTaskHistory)(lifeCycle)
  const actionHistory = mockable(createActionHistory)(lifeCycle)
  const vitalHistory = mockable(createVitalHistory)(lifeCycle)
  const profilerViewHistory = mockable(createProfilerViewHistory)(lifeCycle, viewHistory)

  function emitEnrichedTrace(
    trace: ProfilerTrace,
    startClocks: ClocksState,
    endClocks: ClocksState,
    sessionId: string | undefined,
    options: {
      includeLongTasks: boolean
      enforceMinDuration: boolean
      sampleInterval: number
      debugIds?: ResourceDebugId[]
      extraTags?: string[]
    }
  ) {
    const duration = elapsed(startClocks.relative, endClocks.relative)
    const longTasks = options.includeLongTasks ? longTaskHistory.findAll(startClocks.relative, duration) : []

    if (options.enforceMinDuration && longTasks.length === 0 && duration < profilerConfiguration.minProfileDurationMs) {
      // Skip very short main-thread profiles to reduce noise and cost, unless they contain long tasks.
      return
    }

    const views = profilerViewHistory.findAll(startClocks.relative, duration).reverse()
    const actions = actionHistory.findAll(startClocks.relative, duration)
    const vitals = vitalHistory.findAll(startClocks.relative, duration).map((vital) => ({
      id: vital.id,
      label: vital.label,
      startClocks: vital.startClocks,
      duration: vital.duration,
    }))

    // Enrich trace with time and instance data — create new object to avoid mutating the raw trace
    const enrichedTrace: BrowserProfilerTrace = {
      ...trace,
      startClocks,
      endClocks,
      clocksOrigin: clocksOrigin(),
      longTasks,
      actions,
      vitals,
      views,
      sampleInterval: options.sampleInterval,
      debugIds: options.debugIds,
    }
    emitPayload({
      profile: buildProfileEvent(enrichedTrace, configuration, sessionId, options.extraTags),
      trace: enrichedTrace,
    })
  }

  function assemble(
    trace: ProfilerTrace,
    startClocks: ClocksState,
    endClocks: ClocksState,
    sessionId: string | undefined
  ) {
    emitEnrichedTrace(trace, startClocks, endClocks, sessionId, {
      includeLongTasks: true,
      enforceMinDuration: true,
      sampleInterval: profilerConfiguration.sampleIntervalMs,
      debugIds: buildProfilerDebugIds(trace.resources),
      extraTags: ['thread_type:main', `thread_id:${mainThreadId}`, `main_thread_id:${mainThreadId}`],
    })
  }

  function emitExtensionTrace({
    trace,
    startClocks,
    endClocks,
    sampleInterval,
    sessionId,
    debugIds,
    extraTags,
  }: ProfilerExtensionTraceParams) {
    emitEnrichedTrace(trace, startClocks, endClocks, sessionId, {
      includeLongTasks: false,
      enforceMinDuration: false,
      sampleInterval: sampleInterval ?? profilerConfiguration.sampleIntervalMs,
      debugIds,
      extraTags,
    })
  }

  return { assemble, emitExtensionTrace }
}
