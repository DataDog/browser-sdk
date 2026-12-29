import type { ClocksState, Duration } from '@datadog/js-core/time'
import { addDuration } from '@datadog/js-core/time'
import type { ValueHistoryEntry } from '@datadog/browser-core'
import { createValueHistory, SESSION_TIME_OUT_DELAY } from '@datadog/browser-core'
import type { LifeCycle } from '@datadog/browser-rum-core'
import { LifeCycleEventType } from '@datadog/browser-rum-core'

export const ACTION_ID_HISTORY_TIME_OUT_DELAY = SESSION_TIME_OUT_DELAY

export interface ActionContext {
  id: string
  label: string
  duration?: Duration
  startClocks: ClocksState
}

export function createActionHistory(lifeCycle: LifeCycle) {
  const history = createValueHistory<ActionContext>({
    expireDelay: ACTION_ID_HISTORY_TIME_OUT_DELAY,
  })
  // Entries of the started actions that have not ended yet, to find them without scanning the history
  const startedEntries = new Map<string, ValueHistoryEntry<ActionContext>>()

  lifeCycle.subscribe(LifeCycleEventType.ACTION_STARTED, (actionStart) => {
    const entry = history.add(
      {
        id: actionStart.id,
        // The label is temporarily empty since we need to account for customers that might
        // redact the action name in the beforeSend callback. We will either try to do patch this
        // behavior, or remove the label field entirely.
        label: '',
        startClocks: actionStart.startClocks,
        duration: undefined,
      },
      actionStart.startClocks.relative
    )
    startedEntries.set(actionStart.id, entry)
  })

  // A discarded action is never collected, so its entry would stay open forever: it would be added
  // to every later profile and prevent the history from expiring its old entries.
  lifeCycle.subscribe(LifeCycleEventType.ACTION_DISCARDED, ({ id }) => {
    startedEntries.get(id)?.remove()
    startedEntries.delete(id)
  })

  lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, ({ rawRumEvent, startClocks, duration }) => {
    if (rawRumEvent.type === 'action') {
      const historyEntry = startedEntries.get(rawRumEvent.action.id)
      startedEntries.delete(rawRumEvent.action.id)
      const durationForEntry = duration ?? (0 as Duration)

      if (historyEntry) {
        historyEntry.value.duration = durationForEntry
        historyEntry.close(addDuration(startClocks.relative, durationForEntry))
      } else {
        history
          .add(
            {
              id: rawRumEvent.action.id,
              // The label is temporarily empty since we need to account for customers that might
              // redact the action name in the beforeSend callback. We will either try to do patch this
              // behavior, or remove the label field entirely.
              label: '',
              startClocks,
              // Instant actions (e.g. addAction) have no duration. Store 0 rather than undefined,
              // otherwise they would be read as actions still running when the profile is collected.
              duration: durationForEntry,
            },
            startClocks.relative
          )
          .close(addDuration(startClocks.relative, durationForEntry))
      }
    }
  })

  return history
}
