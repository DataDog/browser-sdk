import { getStampId } from './componentPath'

interface RouteLike {
  Component?: unknown
  element?: unknown
}

// Views keep their name across URLs of the same route (`/items/:id`), but splat segments carry the
// matched path (`/files/a/b`), so the most recent names only are kept.
const MAX_RECORDED_VIEWS = 20

// The route objects matched for each view, keyed by view name. IDs are read when events are
// assembled: lazy routes only get their `Component` once their module has loaded.
const routesByViewName = new Map<string, RouteLike[]>()
let currentViewName: string | undefined

export function recordViewRoutes(viewName: string, routes: RouteLike[]) {
  currentViewName = viewName
  routesByViewName.delete(viewName)
  routesByViewName.set(viewName, routes)
  if (routesByViewName.size > MAX_RECORDED_VIEWS) {
    routesByViewName.delete(routesByViewName.keys().next().value!)
  }
}

// Stamped component IDs of a view's route chain, outer layout first. react-router renders
// `route.Component`, or `route.element` when there is no `Component`.
export function getViewRouteComponentIds(viewName: string | undefined): string[] | undefined {
  const routes = viewName !== undefined ? routesByViewName.get(viewName) : undefined
  if (!routes) {
    return
  }
  const ids: string[] = []
  for (const route of routes) {
    const id = getStampId(route.Component) ?? getStampId((route.element as { type?: unknown } | undefined)?.type)
    if (id) {
      ids.push(id)
    }
  }
  return ids.length ? ids : undefined
}

// The view the router integration started last.
export function getCurrentViewName() {
  return currentViewName
}

export function resetViewRoutes() {
  routesByViewName.clear()
  currentViewName = undefined
}
