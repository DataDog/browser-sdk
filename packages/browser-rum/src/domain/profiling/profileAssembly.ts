import type { ProfilerTrace } from '@datadog/js-core/util'
import { mockable } from '@datadog/js-core/util'
import type { ClocksState } from '@datadog/js-core/time'
import { elapsed, clocksOrigin } from '@datadog/js-core/time'
import type { ActiveEvents, LifeCycle, RumConfiguration, ViewHistory } from '@datadog/browser-rum-core'
import type { BrowserProfilerTrace, RumProfilerActionEntry, RumProfilerVitalEntry } from '../../types'
import type { ProfilingPayload, RUMProfilerConfiguration } from './types'
import { createLongTaskHistory } from './contexts/longTaskHistory'
import { createActionHistory } from './contexts/actionHistory'
import { createVitalHistory } from './contexts/vitalHistory'
import { createProfilerViewHistory } from './contexts/profilerViewHistory'
import { buildProfilerDebugIds } from './profilerDebugIds'
import { buildProfileEvent } from './buildProfileEvent'

/**
 * Actions and vitals that were started but not stopped yet when a profile ended.
 */
export interface ActiveContext {
  actions: RumProfilerActionEntry[]
  vitals: RumProfilerVitalEntry[]
}

export function createProfileAssembly(
  configuration: RumConfiguration,
  lifeCycle: LifeCycle,
  viewHistory: ViewHistory,
  activeEvents: ActiveEvents,
  profilerConfiguration: RUMProfilerConfiguration,
  emitPayload: (payload: ProfilingPayload) => void
) {
  const longTaskHistory = mockable(createLongTaskHistory)(lifeCycle)
  const actionHistory = mockable(createActionHistory)(lifeCycle)
  const vitalHistory = mockable(createVitalHistory)(lifeCycle)
  const profilerViewHistory = mockable(createProfilerViewHistory)(lifeCycle, viewHistory)

  /**
   * Read the actions, vitals and operations that are still running. Their stores clear them on
   * session renewal, so this has to be called when the profile ends, before waiting for the trace.
   */
  function captureActiveContext(endClocks: ClocksState): ActiveContext {
    const isStartedBeforeEnd = (event: { startClocks: ClocksState }) => event.startClocks.relative <= endClocks.relative
    const activeOperations = (vitalHistory.getOpenOperations?.() ?? [])
      .filter(isStartedBeforeEnd)
      .map(({ id, label, startClocks }) => ({ id, label, startClocks }))
    return {
      // The label is empty for the same reason as in actionHistory
      actions: activeEvents
        .actions()
        .filter(isStartedBeforeEnd)
        .map(({ id, startClocks }) => ({ id, label: '', startClocks })),
      vitals: activeEvents
        .vitals()
        .filter(isStartedBeforeEnd)
        .map(({ id, startClocks, data }) => ({ id, label: data.name, startClocks }))
        .concat(activeOperations),
    }
  }

  function assemble(
    trace: ProfilerTrace,
    startClocks: ClocksState,
    endClocks: ClocksState,
    sessionId: string | undefined,
    activeContext = captureActiveContext(endClocks)
  ) {
    const duration = elapsed(startClocks.relative, endClocks.relative)
    const views = profilerViewHistory.findAll(startClocks.relative, duration).reverse()
    // Completed events are read as late as possible, so events reported with a delay (e.g. long
    // tasks) are still included
    const longTasks = longTaskHistory.findAll(startClocks.relative, duration)
    const actions = mergeById(actionHistory.findAll(startClocks.relative, duration), activeContext.actions)
    const vitals = mergeById(
      vitalHistory.findAll(startClocks.relative, duration).map((vital) => ({
        id: vital.id,
        label: vital.label,
        startClocks: vital.startClocks,
        duration: vital.duration,
      })),
      activeContext.vitals
    )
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
      profile: buildProfileEvent(enrichedTrace, configuration, sessionId),
      trace: enrichedTrace,
    })
  }

  return { assemble, captureActiveContext }
}

/**
 * An event can complete between the end of the profile and its assembly: keep the completed entry,
 * which has a duration.
 */
function mergeById<T extends { id: string }>(completed: T[], active: T[]): T[] {
  const completedIds = new Set(completed.map(({ id }) => id))
  return completed.concat(active.filter(({ id }) => !completedIds.has(id)))
}
