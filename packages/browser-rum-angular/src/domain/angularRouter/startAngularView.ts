import type { RouteSnapshot } from './types'

const PRIMARY_OUTLET = 'primary'

export function computeViewName(root: RouteSnapshot): string {
  const segments: string[] = []
  let parent: RouteSnapshot | undefined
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
      segments.push(...computeMatcherRouteSegments(current, parent))
    } else if (path) {
      segments.push(path)
    }

    // Follow primary outlet only — named outlets (e.g. sidebar) are excluded
    parent = current
    current = current.children.find((child) => child.outlet === PRIMARY_OUTLET)
  }

  return `/${segments.join('/')}`
}

/**
 * Matcher routes have no static `path` either (see https://angular.dev/api/router/UrlMatcher).
 * Reconstruct a route pattern from the matched segments, parametrizing the ones named through
 * `posParams`, so `/foo/p/42` names the view `/:name/p/:code` like a `path` route would.
 *
 * Angular only keeps the `posParams` values, merged into `params`, so params are mapped back to
 * segments by value. A matrix parameter of the last segment with the same name as a `posParams`
 * entry overwrites it: that segment is then kept as is.
 */
function computeMatcherRouteSegments(route: RouteSnapshot, parent: RouteSnapshot | undefined): string[] {
  const lastSegment = route.url[route.url.length - 1]
  // `params` also holds the params inherited from the parent route and the matrix params of the
  // last segment: ignore them, they aren't named by the matcher
  const unclaimedParams = new Map(
    Object.entries(route.params).filter(
      ([name, value]) => parent?.params[name] !== value && lastSegment?.parameters?.[name] !== value
    )
  )
  const names = route.url.map((segment) => segment.path)
  const parametrized = new Set<number>()

  // Match whole segments first, so a partial match can't take the param of a later segment. Partial
  // matches handle matchers that strip part of the segment, e.g. `@alice` named `username: 'alice'`.
  for (const isPartial of [false, true]) {
    names.forEach((name, index) => {
      for (const [paramName, value] of unclaimedParams) {
        if (!parametrized.has(index) && (isPartial ? value !== '' && name.includes(value) : name === value)) {
          names[index] = name.replace(value, `:${paramName}`)
          unclaimedParams.delete(paramName)
          parametrized.add(index)
        }
      }
    })
  }

  return names
}
