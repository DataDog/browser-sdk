import { beforeEach, describe, expect, it, vi } from 'vitest'
import { globalObject } from '@datadog/js-core/util'
import type {
  OnRumStartOptions,
  RumInitConfiguration,
  RumPublicApi,
  RumPluginOnInitOptions,
} from '@datadog/browser-rum-core'
import { registerCleanupTask, waitNextMicrotask } from '../../../browser-core/test'
import { appendElement } from '../../../browser-rum-core/test'
import {
  nextjsPlugin,
  startNextjsView,
  startAppRouterView,
  addNextjsErrorWhenReady,
  onRouterTransitionStart,
  resetNextjsPlugin,
} from './nextjsPlugin'

const INIT_CONFIGURATION = {} as RumInitConfiguration

interface NextjsGlobalObject {
  next?: { version?: string }
}

function createPublicApi() {
  const startViewSpy = vi.fn()
  return { publicApi: { startView: startViewSpy } as unknown as RumPublicApi, startViewSpy }
}

async function initPlugin() {
  const { publicApi, startViewSpy } = createPublicApi()
  const plugin = nextjsPlugin()
  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
  plugin.onInit({ publicApi, initConfiguration: { ...INIT_CONFIGURATION } } as RumPluginOnInitOptions)
  // Buffered views are replayed, and new views delivered, after a microtask
  await waitNextMicrotask()
  return { plugin, publicApi, startViewSpy }
}

describe('nextjsPlugin', () => {
  beforeEach(() => {
    const nextjsGlobalObject = globalObject as NextjsGlobalObject
    const originalNext = nextjsGlobalObject.next
    nextjsGlobalObject.next = { version: '16.2.0' }

    registerCleanupTask(() => {
      resetNextjsPlugin()
      nextjsGlobalObject.next = originalNext
    })
  })

  it('returns a plugin object', () => {
    const plugin = nextjsPlugin()

    expect(plugin).toEqual(
      expect.objectContaining({
        name: 'nextjs',
        onInit: expect.any(Function),
        onRumStart: expect.any(Function),
        getConfigurationTelemetry: expect.any(Function),
      })
    )
  })

  it('sets trackViewsManually to true', () => {
    const initConfiguration = { ...INIT_CONFIGURATION }
    const { publicApi } = createPublicApi()

    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    nextjsPlugin().onInit({ publicApi, initConfiguration } as RumPluginOnInitOptions)

    expect(initConfiguration.trackViewsManually).toBe(true)
  })

  it('does not start a view on init', async () => {
    const { startViewSpy } = await initPlugin()

    expect(startViewSpy).not.toHaveBeenCalled()
  })

  it('delegates startNextjsView to publicApi.startView with name', async () => {
    const { startViewSpy } = await initPlugin()

    startNextjsView('/about')

    expect(startViewSpy).toHaveBeenCalledExactlyOnceWith({ name: '/about', url: undefined })
  })

  it('uses onRouterTransitionStart URL when available', async () => {
    const { startViewSpy } = await initPlugin()

    onRouterTransitionStart('/about?foo=bar')
    startNextjsView('/about')

    expect(startViewSpy).toHaveBeenCalledExactlyOnceWith({
      name: '/about',
      url: `${window.location.origin}/about?foo=bar`,
    })
  })

  it('deduplicates successive App Router renders of the same pathname', async () => {
    const { startViewSpy } = await initPlugin()

    startAppRouterView('/user/42', '/user/[id]')
    startAppRouterView('/user/42', '/user/[id]')

    expect(startViewSpy).toHaveBeenCalledExactlyOnceWith({ name: '/user/[id]', url: undefined })
  })

  it('tracks different concrete pathnames and returning to a previous pathname', async () => {
    const { startViewSpy } = await initPlugin()

    startAppRouterView('/user/42', '/user/[id]')
    startAppRouterView('/user/99', '/user/[id]')
    startAppRouterView('/user/42', '/user/[id]')

    expect(startViewSpy).toHaveBeenCalledTimes(3)
  })

  it('delivers an App Router view rendered before init once', async () => {
    startAppRouterView('/user/42', '/user/[id]')
    const { startViewSpy } = await initPlugin()

    startAppRouterView('/user/42', '/user/[id]')

    expect(startViewSpy).toHaveBeenCalledExactlyOnceWith({ name: '/user/[id]', url: undefined })
  })

  it('delivers views started before init, in order', async () => {
    startNextjsView('/a')
    onRouterTransitionStart('/b?foo=bar')
    startNextjsView('/b')

    const { startViewSpy } = await initPlugin()

    expect(startViewSpy.mock.calls).toEqual([
      [{ name: '/a', url: undefined }],
      [{ name: '/b', url: `${window.location.origin}/b?foo=bar` }],
    ])
  })

  it('delivers views started before init only once when onInit runs again', async () => {
    startNextjsView('/a')
    const { startViewSpy: firstStartViewSpy } = await initPlugin()

    const { startViewSpy: secondStartViewSpy } = await initPlugin()
    startNextjsView('/b')

    expect(firstStartViewSpy).toHaveBeenCalledExactlyOnceWith({ name: '/a', url: undefined })
    expect(secondStartViewSpy).toHaveBeenCalledExactlyOnceWith({ name: '/b', url: undefined })
  })

  it('delivers views started before init once when onInit runs again in the same task', async () => {
    startNextjsView('/a')
    const { publicApi, startViewSpy } = createPublicApi()
    const plugin = nextjsPlugin()

    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    plugin.onInit({ publicApi, initConfiguration: { ...INIT_CONFIGURATION } } as RumPluginOnInitOptions)
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    plugin.onInit({ publicApi, initConfiguration: { ...INIT_CONFIGURATION } } as RumPluginOnInitOptions)
    await waitNextMicrotask()

    expect(startViewSpy).toHaveBeenCalledExactlyOnceWith({ name: '/a', url: undefined })
  })

  it('keeps only the 500 most recent views before onInit', async () => {
    for (let i = 0; i < 501; i++) {
      startNextjsView(`/${i}`)
    }

    const { startViewSpy } = await initPlugin()

    expect(startViewSpy).toHaveBeenCalledTimes(500)
    expect(startViewSpy.mock.calls[0][0]).toEqual({ name: '/1', url: undefined })
  })

  it('clears App Router deduplication when the plugin resets', async () => {
    await initPlugin()
    startAppRouterView('/user/42', '/user/[id]')
    resetNextjsPlugin()
    const { startViewSpy } = await initPlugin()

    startAppRouterView('/user/42', '/user/[id]')

    expect(startViewSpy).toHaveBeenCalledExactlyOnceWith({ name: '/user/[id]', url: undefined })
  })

  it('clears onRouterTransitionStart URL after startNextjsView consumes it', async () => {
    const { startViewSpy } = await initPlugin()

    onRouterTransitionStart('/about')
    startNextjsView('/about')
    startNextjsView('/other')

    expect(startViewSpy.mock.lastCall![0]).toEqual({ name: '/other', url: undefined })
  })

  it('reports app-router when no __NEXT_DATA__ script is present', async () => {
    const { plugin } = await initPlugin()

    expect(plugin.getConfigurationTelemetry()).toEqual({
      router: true,
      integrations: ['nextjs-v16', 'app-router'],
    })
  })

  it('reports pages-router when a __NEXT_DATA__ script is present', async () => {
    appendElement('<script id="__NEXT_DATA__"></script>')

    const { plugin } = await initPlugin()

    expect(plugin.getConfigurationTelemetry()).toEqual({
      router: true,
      integrations: ['nextjs-v16', 'pages-router'],
    })
  })

  it('does not return the router integration before onInit is called', () => {
    const plugin = nextjsPlugin()

    expect(plugin.getConfigurationTelemetry()).toEqual({ router: true, integrations: ['nextjs-v16'] })
  })

  describe('errors', () => {
    it('delivers errors reported before RUM starts', async () => {
      const addErrorSpy = vi.fn()
      const error = { error: new Error('error') } as Parameters<typeof addNextjsErrorWhenReady>[0]
      addNextjsErrorWhenReady(error)

      nextjsPlugin().onRumStart({ addError: addErrorSpy } as unknown as OnRumStartOptions)
      await waitNextMicrotask()

      expect(addErrorSpy).toHaveBeenCalledExactlyOnceWith(error)
    })

    it('delivers errors reported after RUM starts right away', async () => {
      const addErrorSpy = vi.fn()
      nextjsPlugin().onRumStart({ addError: addErrorSpy } as unknown as OnRumStartOptions)
      await waitNextMicrotask()
      const error = { error: new Error('error') } as Parameters<typeof addNextjsErrorWhenReady>[0]

      addNextjsErrorWhenReady(error)

      expect(addErrorSpy).toHaveBeenCalledExactlyOnceWith(error)
    })
  })
})
