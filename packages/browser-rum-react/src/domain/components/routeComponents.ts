import { getStampId } from './componentPath'

interface RouteLike {
  Component?: unknown
  element?: unknown
}

// The route objects matched for each view, keyed by the view's pathname. IDs are read when events
// are assembled: lazy routes only get their `Component` once their module has loaded.
const routesByPathname = new Map<string, RouteLike[]>()

export function recordViewRoutes(pathname: string, routes: RouteLike[]) {
  routesByPathname.set(pathname, routes)
}

// Stamped component IDs of a view's route chain, outer layout first. react-router renders
// `route.Component`, or `route.element` when there is no `Component`.
export function getViewRouteComponentIds(pathname: string): string[] | undefined {
  const routes = routesByPathname.get(pathname)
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

export function resetViewRoutes() {
  routesByPathname.clear()
}
