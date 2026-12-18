import { describe, expect, it, vi } from 'vitest'
import type { RumInitConfiguration, RumPluginOnInitOptions, RumPublicApi } from '@datadog/browser-rum-core'
import { mockClock, registerCleanupTask } from '@datadog/browser-core/test'
import { reactPlugin, resetReactPlugin } from '../reactPlugin'
import { initializeReactPlugin } from '../../../test/initializeReactPlugin'
import { addReactError } from './addReactError'

describe('addReactError', () => {
  it('should preserve the capture time when reported before plugin initialization', () => {
    const clock = mockClock()
    resetReactPlugin()
    registerCleanupTask(resetReactPlugin)
    const addError = vi.fn()
    const error = new Error('Render failed')

    addReactError(error, { componentStack: 'at Checkout' })
    clock.tick(1000)
    const plugin = reactPlugin()
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    plugin.onInit({
      publicApi: { addError } as unknown as RumPublicApi,
      initConfiguration: {} as RumInitConfiguration,
    } as RumPluginOnInitOptions)

    expect(addError).toHaveBeenCalledExactlyOnceWith(
      error,
      { framework: 'react' },
      {
        startTime: clock.timeStamp(0),
        handlingStack: expect.stringContaining('HandlingStack: react error'),
        componentStack: 'at Checkout',
      }
    )
  })

  it('delegates the error to addError', () => {
    const addErrorSpy = vi.fn()
    initializeReactPlugin({
      addError: addErrorSpy,
    })
    const originalError = new Error('error message')

    addReactError(originalError, { componentStack: 'at ComponentSpy toto.js' })

    expect(addErrorSpy).toHaveBeenCalledExactlyOnceWith(
      originalError,
      { framework: 'react' },
      {
        handlingStack: expect.any(String),
        componentStack: 'at ComponentSpy toto.js',
        startTime: expect.any(Number),
      }
    )
  })

  it('should merge dd_context from the original error with react error context', () => {
    const addErrorSpy = vi.fn()
    initializeReactPlugin({
      addError: addErrorSpy,
    })
    const originalError = new Error('error message')
    ;(originalError as any).dd_context = { component: 'Menu', param: 123 }

    addReactError(originalError, {})

    expect(addErrorSpy).toHaveBeenCalledWith(
      originalError,
      { framework: 'react', component: 'Menu', param: 123 },
      expect.any(Object)
    )
  })
})
