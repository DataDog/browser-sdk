/**
 * Minimal interface matching the shape of Angular's ActivatedRouteSnapshot
 * that we need for view name computation. Avoids importing @angular/router at runtime.
 */
export interface RouteSnapshot {
  routeConfig: { path?: string | null } | null
  children: RouteSnapshot[]
  outlet: string
  /** Path parameters, or `posParams` for matcher routes */
  params: { [paramName: string]: string }
  url: Array<{ path: string }>
}
