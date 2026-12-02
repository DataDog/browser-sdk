/**
 * Minimal interface matching the shape of Angular's ActivatedRouteSnapshot
 * that we need for view name computation. Avoids importing @angular/router at runtime.
 */
export interface RouteSnapshot {
  routeConfig: { path?: string | null } | null
  children: RouteSnapshot[]
  outlet: string
  /** Route parameters matched by this route level: path parameters, or `posParams` for matcher routes. */
  params: { [paramName: string]: string }
  /** Matched URL segments, with their matrix parameters (e.g. `;color=red`). */
  url: Array<{ path: string; parameters?: { [paramName: string]: string } }>
}
