import type { ClocksState, Duration } from '@datadog/js-core/time'
import { addDuration } from '@datadog/js-core/time'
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

/**
 * History of the completed actions that were sent. Actions still running when a profile ends are
 * read from their trackers (see profileAssembly), so every entry here is closed.
 */
export function createActionHistory(lifeCycle: LifeCycle) {
  const history = createValueHistory<ActionContext>({
    expireDelay: ACTION_ID_HISTORY_TIME_OUT_DELAY,
  })

  lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, ({ rawRumEvent, startClocks, duration }) => {
    if (rawRumEvent.type === 'action') {
      // Instant actions (e.g. addAction) have no duration. Store 0 rather than undefined,
      // otherwise they would be read as actions still running when the profile is collected.
      const durationForEntry = duration ?? (0 as Duration)
      history
        .add(
          {
            id: rawRumEvent.action.id,
            // The label is temporarily empty since we need to account for customers that might
            // redact the action name in the beforeSend callback. We will either try to do patch this
            // behavior, or remove the label field entirely.
            label: '',
            startClocks,
            duration: durationForEntry,
          },
          startClocks.relative
        )
        .close(addDuration(startClocks.relative, durationForEntry))
    }
  })

  return history
}
