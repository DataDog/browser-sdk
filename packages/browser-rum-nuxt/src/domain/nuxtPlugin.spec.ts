import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'
import { createRouter, createMemoryHistory } from 'vue-router'
import type { App } from 'vue'
import type {
  OnRumStartOptions,
  RumInitConfiguration,
  RumPluginOnInitOptions,
  RumPublicApi,
} from '@datadog/browser-rum-core'
import { registerCleanupTask, waitNextMicrotask } from '../../../browser-core/test'
import type { NuxtApp } from './error/setupNuxtErrorHandling'
import { nuxtRumPlugin, resetNuxtPlugin } from './nuxtPlugin'

const PUBLIC_API = { startView: vi.fn() } as unknown as RumPublicApi
const INIT_CONFIGURATION = {} as RumInitConfiguration

function makeRouter(): Router {
  return createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: {} }] })
}

describe('nuxtRumPlugin', () => {
  beforeEach(() => {
    registerCleanupTask(() => resetNuxtPlugin())
  })

  it('returns a plugin object with name "nuxt"', () => {
    expect(nuxtRumPlugin({ router: makeRouter() })).toEqual(expect.objectContaining({ name: 'nuxt' }))
  })

  it('sets trackViewsManually to true', () => {
    const initConfiguration = { ...INIT_CONFIGURATION }

    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    nuxtRumPlugin({ router: makeRouter() }).onInit({
      publicApi: PUBLIC_API,
      initConfiguration,
    } as RumPluginOnInitOptions)

    expect(initConfiguration.trackViewsManually).toBe(true)
  })

  it('returns configuration telemetry', () => {
    const nuxtApp = { versions: { nuxt: '4.2.0' } } as NuxtApp

    expect(nuxtRumPlugin({ router: makeRouter(), nuxtApp }).getConfigurationTelemetry()).toEqual({
      router: true,
      integrations: ['nuxt-v4', 'nuxt-router'],
    })
  })

  it('does not return a Nuxt version when the Nuxt app is not provided', () => {
    expect(nuxtRumPlugin({ router: makeRouter() }).getConfigurationTelemetry()).toEqual({
      router: true,
      integrations: ['nuxt', 'nuxt-router'],
    })
  })

  describe('when init() is called again', () => {
    function callOnInit(plugin: ReturnType<typeof nuxtRumPlugin>, publicApi: RumPublicApi) {
      const initConfiguration = { ...INIT_CONFIGURATION }
      // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
      plugin.onInit({ publicApi, initConfiguration } as RumPluginOnInitOptions)
      return initConfiguration
    }

    it('still sets trackViewsManually to true', () => {
      const plugin = nuxtRumPlugin({ router: makeRouter() })
      callOnInit(plugin, PUBLIC_API)

      expect(callOnInit(plugin, PUBLIC_API).trackViewsManually).toBe(true)
    })

    it('starts the initial view once', async () => {
      const router = makeRouter()
      await router.push('/')
      const startViewSpy = vi.fn()
      const publicApi = { startView: startViewSpy } as unknown as RumPublicApi
      const plugin = nuxtRumPlugin({ router })

      callOnInit(plugin, publicApi)
      callOnInit(plugin, publicApi)

      expect(startViewSpy).toHaveBeenCalledOnce()
    })

    it('reports automatic errors once', async () => {
      const nuxtApp = { vueApp: { config: {} }, hook: vi.fn() } as unknown as NuxtApp
      const addErrorSpy = vi.fn()
      const plugin = nuxtRumPlugin({ router: makeRouter(), nuxtApp })
      callOnInit(plugin, PUBLIC_API)
      callOnInit(plugin, PUBLIC_API)
      plugin.onRumStart({ addError: addErrorSpy } as unknown as OnRumStartOptions)
      await waitNextMicrotask()

      const errorHandler = nuxtApp.vueApp.config.errorHandler as NonNullable<App['config']['errorHandler']>
      errorHandler(new Error('error'), null, 'mounted hook')

      expect(addErrorSpy).toHaveBeenCalledOnce()
    })
  })
})
