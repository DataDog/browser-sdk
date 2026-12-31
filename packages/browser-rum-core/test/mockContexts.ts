import { noop } from '@datadog/js-core/util'
import type { UrlContexts } from '../src/domain/contexts/urlContexts'
import type { ViewHistory, ViewHistoryEntry } from '../src/domain/contexts/viewHistory'
import type { ActiveEvent, ActiveEvents } from '../src/domain/eventTracker'

export function mockUrlContexts(fakeLocation: Location = location): UrlContexts {
  return {
    findUrl: () => ({
      url: fakeLocation.href,
      referrer: document.referrer,
    }),
    stop: noop,
  }
}

export function mockActiveEvents({
  actions = [],
  vitals = [],
}: { actions?: ActiveEvent[]; vitals?: ActiveEvent[] } = {}): ActiveEvents {
  return {
    actions: () => actions,
    vitals: () => vitals,
  }
}

export function mockViewHistory(view?: Partial<ViewHistoryEntry>): ViewHistory {
  return {
    findView: () => view as ViewHistoryEntry,
    stop: noop,
  }
}
