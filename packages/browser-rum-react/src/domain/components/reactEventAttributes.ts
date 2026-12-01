import type { RumActionEventDomainContext, RumViewEventDomainContext } from '@datadog/browser-rum-core'
import type { ReactTargetDescription } from './describeReactElement'
import { getReactTargetDescription } from './describeReactElement'
import { getViewRouteComponentIds } from './routeComponents'

// Wire format, under `_dd.react`. Only component IDs leave the browser: the backend resolves
// them to names against the build's catalogue.
export interface ReactEventAttributes {
  // Click action target.
  t?: ReactTargetDescription
  // View: route component chain, outer layout first, and the vitals' target paths.
  route?: string[]
  lcp?: ReactTargetDescription
  cls?: ReactTargetDescription
  inp?: ReactTargetDescription
}

export function getReactEventAttributes(eventType: string, domainContext: unknown): ReactEventAttributes | undefined {
  if (eventType === 'action') {
    const target = getReactTargetDescription((domainContext as RumActionEventDomainContext).targetDescription)
    return target && { t: target }
  }

  if (eventType === 'view') {
    const { location, targetDescriptions } = domainContext as RumViewEventDomainContext
    const attributes: ReactEventAttributes = {}
    const route = getViewRouteComponentIds(location.pathname)
    if (route) {
      attributes.route = route
    }
    for (const vital of ['lcp', 'cls', 'inp'] as const) {
      const target = getReactTargetDescription(targetDescriptions?.[vital])
      if (target) {
        attributes[vital] = target
      }
    }
    return Object.keys(attributes).length ? attributes : undefined
  }
}
