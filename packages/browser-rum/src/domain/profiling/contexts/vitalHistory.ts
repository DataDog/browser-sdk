import type { ClocksState, Duration, RelativeTime } from '@datadog/js-core/time'
import { elapsed, addDuration, relativeNow } from '@datadog/js-core/time'
import { createValueHistory, SESSION_TIME_OUT_DELAY } from '@datadog/browser-core'
import type { LifeCycle } from '@datadog/browser-rum-core'
import { LifeCycleEventType, VitalType } from '@datadog/browser-rum-core'

export const VITAL_ID_HISTORY_TIME_OUT_DELAY = SESSION_TIME_OUT_DELAY
// Bound the operations started but never ended (e.g. the customer never calls succeedOperation)
export const MAX_OPEN_OPERATIONS = 100

export interface VitalContext {
  id: string
  type: VitalType
  label: string
  operationKey?: string
  duration?: Duration
  startClocks: ClocksState
}

export interface VitalHistory {
  findAll: (startTime: RelativeTime, duration: Duration) => VitalContext[]
  getOpenOperations?: () => VitalContext[]
}

/**
 * History of the completed vitals that were sent, plus the operations whose start step was sent
 * but not their end step yet. Duration vitals still running when a profile ends are read from
 * their tracker (see profileAssembly).
 */
export function createVitalHistory(lifeCycle: LifeCycle): VitalHistory {
  const history = createValueHistory<VitalContext>({
    expireDelay: VITAL_ID_HISTORY_TIME_OUT_DELAY,
  })
  // For operation step vitals, we only tag profiles with the start step's id: keep the start step
  // until its end step arrives, keyed by name and operation key.
  const openOperations = new Map<string, VitalContext>()

  lifeCycle.subscribe(LifeCycleEventType.SESSION_RENEWED, () => {
    openOperations.clear()
  })

  lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, ({ rawRumEvent, startClocks, duration }) => {
    if (rawRumEvent.type !== 'vital' || rawRumEvent.vital.type === VitalType.WEBSOCKET) {
      return
    }

    const vital = rawRumEvent.vital

    if (vital.type === VitalType.OPERATION_STEP) {
      // An undefined operation key and an empty one are different keys
      const key = JSON.stringify([vital.name, vital.operation_key])
      if (vital.step_type === 'start') {
        // A new start step with the same name and key replaces the previous one, which can't be
        // ended anymore
        openOperations.delete(key)
        if (openOperations.size >= MAX_OPEN_OPERATIONS) {
          openOperations.delete(openOperations.keys().next().value!)
        }
        openOperations.set(key, {
          id: vital.id,
          type: vital.type,
          operationKey: vital.operation_key,
          startClocks,
          label: vital.name,
        })
      } else if (vital.step_type === 'end') {
        const start = openOperations.get(key)
        if (start) {
          openOperations.delete(key)
          addCompletedVital(start, elapsed(start.startClocks.relative, startClocks.relative))
        }
      }
      return
    }

    addCompletedVital(
      { id: vital.id, type: vital.type, operationKey: vital.operation_key, startClocks, label: vital.name },
      duration!
    )
  })

  function addCompletedVital(vital: VitalContext, duration: Duration) {
    const endTime = addDuration(vital.startClocks.relative, duration)
    // addDurationVital accepts any duration from the customer: never store an entry that can't expire
    if (isFinite(endTime)) {
      history.add({ ...vital, duration }, vital.startClocks.relative).close(endTime)
    }
  }

  function pruneAndCollectOpenOperations(endTime?: RelativeTime): VitalContext[] {
    const runningOperations: VitalContext[] = []
    openOperations.forEach((operation, key) => {
      // A session can't last longer than SESSION_TIME_OUT_DELAY: such an operation was abandoned
      if (elapsed(operation.startClocks.relative, relativeNow()) > SESSION_TIME_OUT_DELAY) {
        openOperations.delete(key)
      } else if (endTime === undefined || operation.startClocks.relative <= endTime) {
        runningOperations.push(operation)
      }
    })
    return runningOperations
  }

  return {
    findAll(startTime: RelativeTime, duration: Duration): VitalContext[] {
      const endTime = addDuration(startTime, duration)
      return history.findAll(startTime, duration).concat(pruneAndCollectOpenOperations(endTime))
    },
    getOpenOperations: () => pruneAndCollectOpenOperations(),
  }
}
