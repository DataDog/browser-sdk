import type { ClocksState, Duration } from '@datadog/js-core/time'
import { ONE_MINUTE, elapsed, addDuration } from '@datadog/js-core/time'
import { createValueHistory } from '@datadog/browser-core'
import type { LifeCycle } from '@datadog/browser-rum-core'
import { LifeCycleEventType, VitalType } from '@datadog/browser-rum-core'

// Profiles are collected every 60 s (or up to ~3.5 min with early collection), so closed entries
// only need to be retained for a few minutes rather than the full 4-hour session timeout.
export const VITAL_ID_HISTORY_TIME_OUT_DELAY = 10 * ONE_MINUTE

export interface VitalContext {
  id: string
  type: VitalType
  label: string
  operationKey?: string
  duration?: Duration
  startClocks: ClocksState
}

export function createVitalHistory(lifeCycle: LifeCycle) {
  const history = createValueHistory<VitalContext>({
    expireDelay: VITAL_ID_HISTORY_TIME_OUT_DELAY,
  })

  lifeCycle.subscribe(LifeCycleEventType.DURATION_VITAL_STARTED, (vitalStart) => {
    history.add(
      {
        id: vitalStart.id,
        type: VitalType.DURATION,
        startClocks: vitalStart.startClocks,
        duration: undefined,
        label: vitalStart.name,
      },
      vitalStart.startClocks.relative
    )
  })

  lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, ({ rawRumEvent, startClocks, duration }) => {
    if (rawRumEvent.type !== 'vital') {
      return
    }

    if (rawRumEvent.vital.type === VitalType.WEBSOCKET) {
      return
    }

    const vital = rawRumEvent.vital

    // For operation step vitals, we only tag profiles with the start step's id.
    // This means that if we receive an end step vital, we need to look for the
    // corresponding start one and update its duration. If we receive a start step vital
    // however, we just store it and wait for the end step.
    if (vital.type === VitalType.OPERATION_STEP) {
      if (vital.step_type === 'start') {
        history.add(
          {
            id: vital.id,
            type: vital.type,
            operationKey: vital.operation_key,
            startClocks,
            label: vital.name,
          },
          startClocks.relative
        )
      } else if (vital.step_type === 'end') {
        const historyEntry = history
          .findAllEntries()
          .find(
            (entry) =>
              entry.value.type === VitalType.OPERATION_STEP &&
              entry.value.label === vital.name &&
              entry.value.operationKey === vital.operation_key
          )

        if (!historyEntry) {
          return
        }

        historyEntry.value.duration = elapsed(historyEntry.value.startClocks.relative, startClocks.relative)
        historyEntry.close(startClocks.relative)
      }

      return
    }

    // All the other vital types are handled normally (i.e. stored in the
    // history and tagged on the profiles)
    const historyEntry = history.getEntries(startClocks.relative).find((entry) => entry.value.id === vital.id)

    if (historyEntry) {
      historyEntry.value.duration = duration!
      historyEntry.close(addDuration(startClocks.relative, duration!))
      return
    }

    history
      .add(
        {
          id: vital.id,
          type: vital.type,
          operationKey: vital.operation_key,
          startClocks,
          duration,
          label: vital.name,
        },
        startClocks.relative
      )
      .close(addDuration(startClocks.relative, duration!))
  })

  return history
}
