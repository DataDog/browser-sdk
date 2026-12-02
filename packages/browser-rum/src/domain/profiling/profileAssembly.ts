import type { ProfilerTrace } from '@datadog/js-core/util'
import { generateUUID, mockable } from '@datadog/js-core/util'
import type { ClocksState } from '@datadog/js-core/time'
import { elapsed, clocksOrigin, toRelativeTime } from '@datadog/js-core/time'
import type { LifeCycle, RumConfiguration, ViewHistory } from '@datadog/browser-rum-core'
import type { BrowserProfilerTrace } from '../../types'
import type { ProfilingPayload, RUMProfilerConfiguration } from './types'
import type { WorkerSourceCodeContextEntry } from './worker/workerProtocol'
import { createLongTaskHistory } from './contexts/longTaskHistory'
import { createActionHistory } from './contexts/actionHistory'
import { createVitalHistory } from './contexts/vitalHistory'
import { createProfilerViewHistory } from './contexts/profilerViewHistory'
import { buildProfilerDebugIds, buildWorkerProfilerDebugIds } from './profilerDebugIds'
import { buildProfileEvent } from './buildProfileEvent'

export interface WorkerTraceAssemblyParams {
  trace: ProfilerTrace
  startClocks: ClocksState
  endClocks: ClocksState
  timeOrigin: number
  sessionId: string | undefined
  workerId: string
  parentThreadId: string
  workerName?: string
  sourceCodeContext?: Record<string, WorkerSourceCodeContextEntry>
}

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

  function assemble(
    trace: ProfilerTrace,
    startClocks: ClocksState,
    endClocks: ClocksState,
    sessionId: string | undefined
  ) {
    const duration = elapsed(startClocks.relative, endClocks.relative)
    const views = profilerViewHistory.findAll(startClocks.relative, duration).reverse()
    const longTasks = longTaskHistory.findAll(startClocks.relative, duration)
    const actions = actionHistory.findAll(startClocks.relative, duration)
    const vitals = vitalHistory.findAll(startClocks.relative, duration).map((vital) => ({
      id: vital.id,
      label: vital.label,
      startClocks: vital.startClocks,
      duration: vital.duration,
    }))
    const isBelowDurationThreshold = duration < profilerConfiguration.minProfileDurationMs

    if (longTasks.length === 0 && isBelowDurationThreshold) {
      // Skip very short profiles to reduce noise and cost, but keep them if they contain long tasks.
      return
    }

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
      sampleInterval: profilerConfiguration.sampleIntervalMs,
      debugIds: buildProfilerDebugIds(trace.resources),
    }
    emitPayload({
      profile: buildProfileEvent(enrichedTrace, configuration, sessionId, {
        threadType: 'main',
        threadId: mainThreadId,
        mainThreadId,
      }),
      trace: enrichedTrace,
    })
  }

  function assembleWorker({
    trace,
    startClocks,
    endClocks,
    timeOrigin,
    sessionId,
    workerId,
    parentThreadId,
    workerName,
    sourceCodeContext,
  }: WorkerTraceAssemblyParams) {
    const duration = elapsed(startClocks.relative, endClocks.relative)
    const pageStartRelative = toRelativeTime(startClocks.timeStamp)
    const views = profilerViewHistory.findAll(pageStartRelative, duration).reverse()
    const actions = actionHistory.findAll(pageStartRelative, duration)
    const vitals = vitalHistory.findAll(pageStartRelative, duration).map((vital) => ({
      id: vital.id,
      label: vital.label,
      startClocks: vital.startClocks,
      duration: vital.duration,
    }))

    // Web-worker profiles have no minimum duration threshold and omit main-thread longTasks.
    const enrichedTrace: BrowserProfilerTrace = {
      ...trace,
      startClocks,
      endClocks,
      clocksOrigin: {
        relative: 0,
        timeStamp: Math.floor(timeOrigin),
      },
      longTasks: [],
      actions,
      vitals,
      views,
      sampleInterval: profilerConfiguration.sampleIntervalMs,
      debugIds: buildWorkerProfilerDebugIds(trace.resources, sourceCodeContext),
    }
    emitPayload({
      profile: buildProfileEvent(enrichedTrace, configuration, sessionId, {
        threadType: 'worker',
        threadId: workerId,
        mainThreadId,
        parentThreadId,
        workerName,
      }),
      trace: enrichedTrace,
    })
  }

  return { assemble, assembleWorker }
}
