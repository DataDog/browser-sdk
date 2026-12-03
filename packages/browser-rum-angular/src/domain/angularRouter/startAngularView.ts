import type { RouteSnapshot } from './types'

const PRIMARY_OUTLET = 'primary'

export function computeViewName(root: RouteSnapshot): string {
  const segments: string[] = []
  let current: RouteSnapshot | undefined = root

  while (current) {
    const path = current.routeConfig?.path

    if (path === '**') {
      for (const segment of current.url) {
        segments.push(segment.path)
      }
      break
    }

    if (current.routeConfig && (path === undefined || path === null)) {
      // Matcher route (https://angular.dev/api/router/UrlMatcher): parametrize the matched segments
      // equal to a param value, e.g. `/foo/p/42` -> `/:name/p/:code`, and keep the others as is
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
