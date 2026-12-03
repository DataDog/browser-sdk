import type { Duration, RelativeTime } from '@datadog/js-core/time'
import type { RumViewEventDomainContext } from '@datadog/browser-rum-core'
import { createMemoryRouter } from 'react-router-dom'
import type { RouteObject } from 'react-router-dom'
import { initializeReactPlugin } from '../../../test/initializeReactPlugin'
import { startReactRouterView } from '../reactRouter'
import { getReactEventAttributes } from './reactEventAttributes'
import { getViewRouteComponentIds } from './routeComponents'
import { stamp } from './reactRuntime.specHelper'

const ROUTES: RouteObject[] = [
  {
    path: '/',
    Component: stamp(() => null, 'rtlay001'),
    children: [
      { index: true, Component: stamp(() => null, 'homepg01') },
      { path: 'items/:id', Component: stamp(() => null, 'itempg01') },
      { path: 'files/*', Component: stamp(() => null, 'filepg01') },
    ],
  },
]

function navigate(url: string) {
  const router = createMemoryRouter(ROUTES, { initialEntries: [url] })
  startReactRouterView(router.state.matches)
  router.dispose()
}

// The `_dd.react.route` of a view event, as assembled.
function viewRoute(viewName: string, pathname: string) {
  const domainContext = { location: { pathname } as Location } as RumViewEventDomainContext
  return getReactEventAttributes('view', domainContext, 0 as RelativeTime, 0 as Duration, undefined, viewName)?.route
}

describe('route component chains', () => {
  beforeEach(() => {
    initializeReactPlugin({ configuration: { router: true }, publicApi: { startView: () => undefined } })
  })

  it('reads the chain of a param route by its view name, whatever the URL', () => {
    navigate('/items/1')
    navigate('/items/2')

    expect(viewRoute('/items/:id', '/items/1')).toEqual(['rtlay001', 'itempg01'])
    expect(viewRoute('/items/:id', '/items/2')).toEqual(['rtlay001', 'itempg01'])
  })

  it('keeps one entry per param route, however many URLs it matched', () => {
    navigate('/')
    for (let id = 0; id < 100; id += 1) {
      navigate(`/items/${id}`)
    }

    expect(getViewRouteComponentIds('/')).toEqual(['rtlay001', 'homepg01'])
  })

  it('keeps the most recent views only, since splat view names carry the matched path', () => {
    for (let index = 0; index < 25; index += 1) {
      navigate(`/files/${index}`)
    }

    expect(getViewRouteComponentIds('/files/0')).toBeUndefined()
    expect(getViewRouteComponentIds('/files/24')).toEqual(['rtlay001', 'filepg01'])
  })

  it('sends no chain for a view name the router integration did not start', () => {
    navigate('/items/1')

    expect(viewRoute('/items/1', '/items/1')).toBeUndefined()
  })
})
