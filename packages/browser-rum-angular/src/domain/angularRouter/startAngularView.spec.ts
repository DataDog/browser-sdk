import { computeViewName } from './startAngularView'
import type { RouteSnapshot } from './types'

function createSnapshot(
  path: string | undefined,
  children: RouteSnapshot[] = [],
  outlet: string = 'primary',
  url: Array<{ path: string }> = []
): RouteSnapshot {
  return {
    routeConfig: path !== undefined ? { path } : null,
    children,
    outlet,
    params: {},
    url,
  }
}

/**
 * Create a snapshot for a matcher route: a route config without `path`
 * (see https://angular.dev/api/router/UrlMatcher), whose matched segments are stored on the snapshot's
 * `url` property and whose named parameters (`posParams`) are stored in `params`.
 */
function createMatcherSnapshot(
  url: RouteSnapshot['url'],
  params: { [paramName: string]: string } = {},
  children: RouteSnapshot[] = []
): RouteSnapshot {
  return {
    routeConfig: {},
    children,
    outlet: 'primary',
    params,
    url,
  }
}

/**
 * Build a RouteSnapshot tree from a compact route string and an actual path.
 *
 * Route string format mirrors the React Router test convention:
 * 'foo > bar > :id' represents nested routes { path: 'foo', children: [{ path: 'bar', children: [{ path: ':id' }] }] }
 *
 * The actualPath is used to compute the URL segments matched by '**' wildcards,
 * since Angular stores the matched segments on the wildcard node's `url` property.
 */
function buildSnapshot(routePaths: string, actualPath: string): RouteSnapshot {
  const paths = routePaths.split(' > ')

  // Compute prefix consumed before the wildcard to derive matched URL segments
  const wildcardIndex = paths.indexOf('**')
  let wildcardUrl: Array<{ path: string }> = []
  if (wildcardIndex !== -1) {
    const prefixSegments = paths.slice(0, wildcardIndex).filter((p) => p !== '')
    let remaining = actualPath.startsWith('/') ? actualPath.slice(1) : actualPath
    for (const prefix of prefixSegments) {
      if (remaining.startsWith(prefix)) {
        remaining = remaining.slice(prefix.length)
        if (remaining.startsWith('/')) {
          remaining = remaining.slice(1)
        }
      }
    }
    wildcardUrl = remaining ? remaining.split('/').map((s) => ({ path: s })) : []
  }

  // Build snapshot chain from right to left
  let current: RouteSnapshot | undefined
  for (let i = paths.length - 1; i >= 0; i--) {
    const path = paths[i]
    const url = path === '**' ? wildcardUrl : []
    current = createSnapshot(path, current ? [current] : [], 'primary', url)
  }

  // Wrap in root node (null routeConfig), matching Angular's ActivatedRouteSnapshot tree
  return createSnapshot(undefined, current ? [current] : [])
}

describe('computeViewName', () => {
  it('returns / when root has no children', () => {
    expect(computeViewName(createSnapshot(undefined))).toBe('/')
  })

  it('follows primary outlet only, ignoring named outlets', () => {
    const primaryChild = createSnapshot('users', [], 'primary')
    const namedChild = createSnapshot('sidebar', [], 'sidebar')
    const root = createSnapshot(undefined, [namedChild, primaryChild])
    expect(computeViewName(root)).toBe('/users')
  })

  it('derives a route pattern from named params for matcher routes, then appends child paths', () => {
    const matcher = createMatcherSnapshot(
      [{ path: 'foo' }, { path: 'bar' }, { path: 'p' }, { path: '42' }],
      { category: 'foo', name: 'bar', code: '42' },
      [createSnapshot('details')]
    )
    const root = createSnapshot(undefined, [matcher])
    expect(computeViewName(root)).toBe('/:category/:name/p/:code/details')
  })

  it('derives a route pattern for matcher routes declared with a null path', () => {
    const matcher = { ...createMatcherSnapshot([{ path: 'foo' }], { name: 'foo' }), routeConfig: { path: null } }
    const root = createSnapshot(undefined, [matcher])
    expect(computeViewName(root)).toBe('/:name')
  })

  it('keeps static segments that collide with a param value', () => {
    // `/p/p/42`: the `name` param value equals the static `p` segment. The first unclaimed
    // occurrence wins, so the first `p` is parametrized and the second one is kept as is.
    const matcher = createMatcherSnapshot([{ path: 'p' }, { path: 'p' }, { path: '42' }], { name: 'p', code: '42' })
    const root = createSnapshot(undefined, [matcher])
    expect(computeViewName(root)).toBe('/:name/p/:code')
  })

  it('uses the matched segments when a matcher route has no named params', () => {
    const matcher = createMatcherSnapshot([{ path: 'foo' }, { path: 'p' }, { path: '42' }])
    const root = createSnapshot(undefined, [matcher])
    expect(computeViewName(root)).toBe('/foo/p/42')
  })

  it('parametrizes the part of a segment a matcher param was extracted from', () => {
    const matcher = createMatcherSnapshot([{ path: '@alice' }], { username: 'alice' })
    const root = createSnapshot(undefined, [matcher])
    expect(computeViewName(root)).toBe('/@:username')
  })

  it('prefers whole-segment matches over partial ones', () => {
    const matcher = createMatcherSnapshot([{ path: 'x42' }, { path: '42' }], { code: '42' })
    const root = createSnapshot(undefined, [matcher])
    expect(computeViewName(root)).toBe('/x42/:code')
  })

  it('ignores params inherited from the parent route', () => {
    const matcher = createMatcherSnapshot([{ path: 'en' }, { path: 'p' }, { path: '42' }], { lang: 'en', code: '42' })
    const parent: RouteSnapshot = { ...createSnapshot(':lang', [matcher]), params: { lang: 'en' } }
    const root = createSnapshot(undefined, [parent])
    expect(computeViewName(root)).toBe('/:lang/en/p/:code')
  })

  it('ignores matrix params', () => {
    const matcher = createMatcherSnapshot(
      [{ path: 'foo' }, { path: 'p' }, { path: '42', parameters: { color: 'p' } }],
      {
        name: 'foo',
        code: '42',
        color: 'p',
      }
    )
    const root = createSnapshot(undefined, [matcher])
    expect(computeViewName(root)).toBe('/:name/p/:code')
  })

  // prettier-ignore
  const cases = [
    // route paths,                  actual path,        expected view name

    // Simple paths
    ['',                             '/',                '/'],
    ['users',                        '/users',           '/users'],
    ['users > :id',                  '/users/42',        '/users/:id'],
    ['users > :id > posts > :postId','/users/1/posts/2', '/users/:id/posts/:postId'],
    ['users/list',                   '/users/list',      '/users/list'],

    // Empty-path wrappers (layout routes)
    [' > users > :id',              '/users/42',         '/users/:id'],
    [' >  > users',                 '/users',            '/users'],

    // Lazy-loaded routes (same shape post-resolution)
    ['admin > settings',            '/admin/settings',   '/admin/settings'],

    // Wildcards
    ['**',                          '/foo/bar',          '/foo/bar'],
    ['**',                          '/',                 '/'],
    ['admin > **',                  '/admin/foo',        '/admin/foo'],
  ] as const

  cases.forEach(([routePaths, path, expectedViewName]) => {
    it(`returns "${expectedViewName}" for path "${path}" with routes "${routePaths}"`, () => {
      const root = buildSnapshot(routePaths, path)
      expect(computeViewName(root)).toBe(expectedViewName)
    })
  })
})
