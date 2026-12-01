import { globalObject, mockable } from '@datadog/js-core/util'
import { createValueHistory, SESSION_TIME_OUT_DELAY } from '@datadog/browser-core'
import type { LifeCycle, ViewHistory, ViewHistoryEntry } from '@datadog/browser-rum-core'
import { getCustomOrDefaultViewName, getDefaultViewName, LifeCycleEventType } from '@datadog/browser-rum-core'
import type { RumViewEntry } from '../../../types'

export { getCustomOrDefaultViewName, getDefaultViewName }

export function createProfilerViewHistory(lifeCycle: LifeCycle, viewHistory: ViewHistory) {
  const history = createValueHistory<RumViewEntry>({ expireDelay: SESSION_TIME_OUT_DELAY })
  const initialView = viewHistory.findView()
  if (initialView) {
    addView(initialView)
  }

  lifeCycle.subscribe(LifeCycleEventType.VIEW_CREATED, addView)
  lifeCycle.subscribe(LifeCycleEventType.AFTER_VIEW_ENDED, ({ endClocks }) => {
    history.closeActive(endClocks.relative)
  })

  function addView(view: ViewHistoryEntry) {
    history.add(
      {
        viewId: view.id,
        viewName: getCustomOrDefaultViewName(view.name, mockable(globalObject.location).pathname),
        startClocks: view.startClocks,
      },
      view.startClocks.relative
    )
  }

  return history
}
