import type { RouteSnapshot } from './types'

const PRIMARY_OUTLET = 'primary'

export function computeViewName(root: RouteSnapshot): string {
  const segments: string[] = []
  let current: RouteSnapshot | undefined = root

  while (current) {
    const path = current.routeConfig?.path

    if (path === '**') {
      // `**` routes have no static `path` to derive a name from: use the URL segments they
      // actually matched instead (stored on the snapshot's `url` property).
      for (const segment of current.url) {
        segments.push(segment.path)
      }
      // `**` consumes all the remaining segments: children would only duplicate them
      break
    }

    if (current.routeConfig && (path === undefined || path === null)) {
      // Matcher routes have no static `path` either (see https://angular.dev/api/router/UrlMatcher).
      // Reconstruct a route pattern from the matched segments, parametrizing the ones named
      // through `posParams`, so `/foo/p/42` names the view `/:name/p/:code` like a
      // `path` route would.
      const paramEntries = Object.entries(current.params)
      const claimedParams = new Set<string>()
      for (const segment of current.url) {
        const param = paramEntries.find(
          ([paramName, paramValue]) => paramValue === segment.path && !claimedParams.has(paramName)
        )
        if (param) {
          claimedParams.add(param[0])
          segments.push(`:${param[0]}`)
        } else {
          segments.push(segment.path)
        }
      }
    } else if (path) {
      segments.push(path)
    }

    // Follow primary outlet only — named outlets (e.g. sidebar) are excluded
    current = current.children.find((child) => child.outlet === PRIMARY_OUTLET)
  }

  return `/${segments.join('/')}`
}
