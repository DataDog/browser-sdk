import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { App } from 'vue'
import type { Router } from 'vue-router'
import { createRouter, createMemoryHistory } from 'vue-router'
import type {
  OnRumStartOptions,
  RumInitConfiguration,
  RumPluginOnInitOptions,
  RumPublicApi,
} from '@datadog/browser-rum-core'
import { mockClock, registerCleanupTask } from '../../../browser-core/test'
import type { NuxtApp } from './error/setupNuxtErrorHandling'
import { addNuxtError } from './error/addNuxtError'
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

  it.each(['before', 'after'])(
    'should report automatic and manual errors through the same path %s RUM starts',
    (timing) => {
      const clock = mockClock()
      const addError = vi.fn()
      const originalErrorHandler = vi.fn()
      let appErrorCallback!: (error: unknown) => void
      const nuxtApp = {
        vueApp: { config: { errorHandler: originalErrorHandler } },
        hook: vi.fn().mockImplementation((name: string, callback: (error: unknown) => void) => {
          if (name === 'app:error') {
            appErrorCallback = callback
          }
        }),
      } as unknown as NuxtApp
      const plugin = nuxtRumPlugin({ router: makeRouter(), nuxtApp })
      // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
      plugin.onInit({ publicApi: PUBLIC_API, initConfiguration: {} } as RumPluginOnInitOptions)
      if (timing === 'after') {
        plugin.onRumStart({ addError } as unknown as OnRumStartOptions)
      }
      const automaticError = Object.assign(new Error('Automatic failure'), { dd_context: { screen: 'checkout' } })
      const manualError = new Error('Manual failure')
      const vueErrorHandler = nuxtApp.vueApp.config.errorHandler as NonNullable<App['config']['errorHandler']>

      vueErrorHandler(automaticError, null, 'mounted hook')
      appErrorCallback(automaticError)
      addNuxtError(manualError, null, 'manual report')
      if (timing === 'before') {
        expect(addError).not.toHaveBeenCalled()
        clock.tick(100)
        plugin.onRumStart({ addError } as unknown as OnRumStartOptions)
      }

      expect(addError.mock.calls).toEqual([
        [
          expect.objectContaining({
            error: automaticError,
            context: { framework: 'nuxt', screen: 'checkout' },
            componentStack: 'mounted hook',
            handlingStack: expect.stringContaining('HandlingStack: nuxt error'),
            startClocks: {
              relative: clock.relative(timing === 'before' ? 100 : 0),
              timeStamp: clock.timeStamp(timing === 'before' ? 100 : 0),
            },
          }),
        ],
        [
          expect.objectContaining({
            error: manualError,
            context: { framework: 'nuxt' },
            componentStack: 'manual report',
          }),
        ],
      ])
      expect(originalErrorHandler).toHaveBeenCalledExactlyOnceWith(automaticError, null, 'mounted hook')
    }
  )

  it('does not return a Nuxt version when the Nuxt app is not provided', () => {
    expect(nuxtRumPlugin({ router: makeRouter() }).getConfigurationTelemetry()).toEqual({
      router: true,
      integrations: ['nuxt', 'nuxt-router'],
    })
  })
})
