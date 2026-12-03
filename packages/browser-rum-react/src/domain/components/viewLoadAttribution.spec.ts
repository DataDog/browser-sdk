import type { RelativeTime } from '@datadog/js-core/time'
import type { RequestStartHook, RumPluginOnInitOptions, RumPublicApi } from '@datadog/browser-rum-core'
import { registerCleanupTask } from '@datadog/browser-core/test'
import { createMemoryRouter } from 'react-router-dom'
import type { RouteObject } from 'react-router-dom'
import { initializeReactPlugin } from '../../../test/initializeReactPlugin'
import { startReactRouterView } from '../reactRouter'
import { reactPlugin, resetReactPlugin } from '../reactPlugin'
import type { FindActionTargetDescriptions } from './reactEventAttributes'
import { getReactEventAttributes, getReactRequestStartContext } from './reactEventAttributes'
import { installFakeReactRuntime, stamp } from './reactRuntime.specHelper'

const ROUTES: RouteObject[] = [
  {
    path: '/',
    Component: stamp(() => null, 'rtlay001'),
    children: [
      { index: true, Component: stamp(() => null, 'homepg01') },
      { path: 'items/:id', Component: stamp(() => null, 'itempg01') },
      { path: 'lazy' },
    ],
  },
]

function navigate(url: string) {
  const router = createMemoryRouter(ROUTES, { initialEntries: [url] })
  const matches = router.state.matches
  startReactRouterView(matches)
  router.dispose()
  return matches
}

// Starts a request now, and returns its attribution as assembled later.
function startRequest(isViewLoading: boolean) {
  const requestStartContext = getReactRequestStartContext(() => isViewLoading)
  return (findActionTargetDescriptions?: FindActionTargetDescriptions) =>
    getReactEventAttributes(
      'resource',
      { requestStartContext },
      0 as RelativeTime,
      undefined,
      findActionTargetDescriptions
    )?.a
}

describe('view_load attribution', () => {
  beforeEach(() => {
    initializeReactPlugin({ configuration: { router: true }, publicApi: { startView: () => undefined } })
  })

  it("attributes a request started while its view loads to the view's route components", () => {
    navigate('/items/1')

    expect(startRequest(true)()).toEqual({ c: ['rtlay001', 'itempg01'], m: 'view_load', q: 'probable' })
  })

  it('leaves a request started after the loading unattributed', () => {
    navigate('/items/1')

    expect(startRequest(false)()).toBeUndefined()
  })

  it('comes after a component context and a click in progress', () => {
    const fake = installFakeReactRuntime()
    navigate('/')
    const fromEffect = fake.runAs(
      () => fake.runtime.i('trendin1'),
      () => startRequest(true)
    )
    const duringClick = startRequest(true)

    expect(fromEffect()).toEqual({ c: ['trendin1'], m: 'captured', q: 'exact' })
    expect(duringClick(() => [{ react: { c: ['rtlay001', 'navlink1'] } }])).toEqual({
      c: ['rtlay001', 'navlink1'],
      m: 'action_window',
      q: 'probable',
    })
  })

  it('keeps the view the request started in', () => {
    navigate('/')
    const request = startRequest(true)
    navigate('/items/1')

    expect(request()?.c).toEqual(['rtlay001', 'homepg01'])
  })

  it("reads a lazy route's component once its module has loaded", () => {
    const matches = navigate('/lazy')
    const request = startRequest(true)
    // What react-router does with the result of `route.lazy`.
    matches[matches.length - 1].route.Component = stamp(() => null, 'lazypg01')

    expect(request()?.c).toEqual(['rtlay001', 'lazypg01'])
  })
})

describe('view_load attribution without the router integration', () => {
  it('leaves the request unattributed', () => {
    initializeReactPlugin()

    expect(startRequest(true)()).toBeUndefined()
  })
})

describe('view loading state of the react plugin', () => {
  let requestStartHook: RequestStartHook
  let plugin: ReturnType<typeof reactPlugin>

  beforeEach(() => {
    plugin = reactPlugin({ router: true })
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    plugin.onInit({
      publicApi: { startView: () => undefined } as unknown as RumPublicApi,
      initConfiguration: {},
      registerAssembleEventHook: () => ({ unregister: () => undefined }),
      registerElementDescriber: () => ({ unregister: () => undefined }),
      registerRequestStartHook: (hook: RequestStartHook) => {
        requestStartHook = hook
        return { unregister: () => undefined }
      },
    } as unknown as RumPluginOnInitOptions)
    registerCleanupTask(resetReactPlugin)
    navigate('/items/1')
  })

  it("counts requests started before RUM starts in the initial view's loading", () => {
    expect(requestStartHook()).toEqual({ reactLoadingView: '/items/:id' })
  })

  it("follows RUM's view loading state once started", () => {
    let isLoading = true
    plugin.onRumStart({ isViewLoading: () => isLoading })

    expect(requestStartHook()).toEqual({ reactLoadingView: '/items/:id' })
    isLoading = false
    expect(requestStartHook()).toBeUndefined()
  })
})
