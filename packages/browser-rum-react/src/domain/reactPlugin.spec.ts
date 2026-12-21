import { afterEach, describe, expect, it, vi } from 'vitest'
import { version as reactVersion } from 'react'
import { display, toMajorVersionIntegration } from '@datadog/browser-core'
import { waitNextMicrotask } from '@datadog/browser-core/test'
import type {
  OnRumStartOptions,
  RumInitConfiguration,
  RumPluginOnInitOptions,
  RumPublicApi,
} from '@datadog/browser-rum-core'
import {
  addReactErrorWhenReady,
  addReactInitItemWhenReady,
  reactPlugin,
  resetReactPlugin,
  setReactRouterType,
} from './reactPlugin'
import type { ReactErrorPayload } from './reactPlugin'

const PUBLIC_API = {} as RumPublicApi
const INIT_CONFIGURATION = {} as RumInitConfiguration

describe('reactPlugin', () => {
  afterEach(() => {
    resetReactPlugin()
  })

  it('returns a plugin object', () => {
    const plugin = reactPlugin()
    expect(plugin).toEqual(
      expect.objectContaining({
        name: 'react',
        onInit: expect.any(Function),
        onRumStart: expect.any(Function),
      })
    )
  })

  it('enforce manual view tracking when router is enabled', () => {
    const initConfiguration = { ...INIT_CONFIGURATION }
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    reactPlugin({ router: true }).onInit({ publicApi: PUBLIC_API, initConfiguration } as RumPluginOnInitOptions)

    expect(initConfiguration.trackViewsManually).toBe(true)
  })

  it('does not enforce manual view tracking when router is disabled', () => {
    const initConfiguration = { ...INIT_CONFIGURATION }
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    reactPlugin({ router: false }).onInit({ publicApi: PUBLIC_API, initConfiguration } as RumPluginOnInitOptions)

    expect(initConfiguration.trackViewsManually).toBeUndefined()
  })

  it('returns the configuration telemetry', () => {
    const pluginConfiguration = { router: true }
    const plugin = reactPlugin(pluginConfiguration)

    setReactRouterType('react-router-v7')

    expect(plugin.getConfigurationTelemetry()).toEqual({
      router: true,
      integrations: [toMajorVersionIntegration('react', reactVersion), 'react-router-v7'],
    })
  })

  it('does not return integrations when router tracking is disabled', () => {
    setReactRouterType('react-router-v7')

    expect(reactPlugin().getConfigurationTelemetry()).toEqual({
      router: false,
      integrations: [toMajorVersionIntegration('react', reactVersion)],
    })
  })

  describe('data reported before the plugin is ready', () => {
    function createPublicApi() {
      return { startView: vi.fn(), addDurationVital: vi.fn() }
    }

    function callOnInit(plugin: ReturnType<typeof reactPlugin>, publicApi: ReturnType<typeof createPublicApi>) {
      // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
      plugin.onInit({
        publicApi: publicApi as unknown as RumPublicApi,
        initConfiguration: { ...INIT_CONFIGURATION },
      } as RumPluginOnInitOptions)
    }

    it('delivers views and vitals once onInit runs, in order', async () => {
      const publicApi = createPublicApi()
      addReactInitItemWhenReady({ type: 'view', name: '/a' })
      addReactInitItemWhenReady({ type: 'durationVital', args: ['vital', { startTime: 0, duration: 1 }] })

      callOnInit(reactPlugin({ router: true }), publicApi)
      await waitNextMicrotask()

      expect(publicApi.startView).toHaveBeenCalledExactlyOnceWith('/a')
      expect(publicApi.addDurationVital).toHaveBeenCalledExactlyOnceWith('vital', { startTime: 0, duration: 1 })
    })

    it('delivers views added after onInit right away', async () => {
      const publicApi = createPublicApi()
      callOnInit(reactPlugin({ router: true }), publicApi)
      await waitNextMicrotask()

      addReactInitItemWhenReady({ type: 'view', name: '/a' })

      expect(publicApi.startView).toHaveBeenCalledExactlyOnceWith('/a')
    })

    it('delivers views once when onInit runs again', async () => {
      const publicApi = createPublicApi()
      const plugin = reactPlugin({ router: true })
      addReactInitItemWhenReady({ type: 'view', name: '/before' })

      callOnInit(plugin, publicApi)
      await waitNextMicrotask()
      addReactInitItemWhenReady({ type: 'view', name: '/between' })
      callOnInit(plugin, publicApi)
      await waitNextMicrotask()

      expect(publicApi.startView.mock.calls).toEqual([['/before'], ['/between']])
    })

    it('keeps only the 500 most recent views before onInit', async () => {
      const publicApi = createPublicApi()
      for (let i = 0; i < 501; i++) {
        addReactInitItemWhenReady({ type: 'view', name: `/${i}` })
      }

      callOnInit(reactPlugin({ router: true }), publicApi)
      await waitNextMicrotask()

      expect(publicApi.startView).toHaveBeenCalledTimes(500)
      expect(publicApi.startView.mock.calls[0][0]).toBe('/1')
    })

    it('delivers views once when onInit runs again in the same task', async () => {
      const publicApi = createPublicApi()
      const plugin = reactPlugin({ router: true })
      addReactInitItemWhenReady({ type: 'view', name: '/before' })

      callOnInit(plugin, publicApi)
      callOnInit(plugin, publicApi)
      await waitNextMicrotask()

      expect(publicApi.startView.mock.calls).toEqual([['/before']])
    })

    it('warns instead of starting a view when the router option is missing', async () => {
      const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
      const publicApi = createPublicApi()
      addReactInitItemWhenReady({ type: 'view', name: '/a' })

      callOnInit(reactPlugin(), publicApi)
      await waitNextMicrotask()

      expect(publicApi.startView).not.toHaveBeenCalled()
      expect(displaySpy).toHaveBeenCalledOnce()
    })

    it('delivers errors once RUM starts', async () => {
      const addErrorSpy = vi.fn()
      const error = { error: new Error('error') } as ReactErrorPayload
      addReactErrorWhenReady(error)

      reactPlugin().onRumStart({ addError: addErrorSpy } as unknown as OnRumStartOptions)
      await waitNextMicrotask()

      expect(addErrorSpy).toHaveBeenCalledExactlyOnceWith(error)
    })
  })
})
