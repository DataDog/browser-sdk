import { describe, expect, it, vi } from 'vitest'
import type { ComponentInternalInstance, ComponentPublicInstance } from 'vue'
import type { RumInitConfiguration, RumPluginOnInitOptions, RumPublicApi } from '@datadog/browser-rum-core'
import { createRouter, createMemoryHistory } from 'vue-router'
import { mockClock, registerCleanupTask } from '@datadog/browser-core/test'
import { nuxtRumPlugin, resetNuxtPlugin } from '../nuxtPlugin'
import { initializeNuxtPlugin } from '../../../test/initializeNuxtPlugin'
import { addNuxtError } from './addNuxtError'

describe('addNuxtError', () => {
  it('should preserve the capture time when reported before plugin initialization', () => {
    const clock = mockClock()
    registerCleanupTask(resetNuxtPlugin)
    const addError = vi.fn()
    const error = new Error('Render failed')

    addNuxtError(error, null, 'mounted hook')
    clock.tick(1000)
    const plugin = nuxtRumPlugin({ router: createRouter({ history: createMemoryHistory(), routes: [] }) })
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    plugin.onInit({
      publicApi: { addError } as unknown as RumPublicApi,
      initConfiguration: {} as RumInitConfiguration,
    } as RumPluginOnInitOptions)

    expect(addError).toHaveBeenCalledExactlyOnceWith(
      error,
      { framework: 'nuxt' },
      {
        startTime: clock.timeStamp(0),
        handlingStack: expect.stringContaining('HandlingStack: nuxt error'),
        componentStack: 'mounted hook',
      }
    )
  })

  it('reports the error to the SDK with info as first line of component_stack', () => {
    const addErrorSpy = vi.fn()
    initializeNuxtPlugin({ addError: addErrorSpy })

    const error = new Error('something broke')
    addNuxtError(error, null, 'mounted hook')

    expect(addErrorSpy).toHaveBeenCalledExactlyOnceWith(
      error,
      { framework: 'nuxt' },
      { handlingStack: expect.any(String), componentStack: 'mounted hook', startTime: expect.any(Number) }
    )
  })

  it('includes component hierarchy in component_stack when instance is provided', () => {
    const addErrorSpy = vi.fn()
    initializeNuxtPlugin({ addError: addErrorSpy })

    const parentInternal = { type: { name: 'ParentComponent' }, parent: null } as unknown as ComponentInternalInstance
    const childInternal = {
      type: { name: 'ChildComponent' },
      parent: parentInternal,
    } as unknown as ComponentInternalInstance
    const mockInstance = { $: childInternal } as unknown as ComponentPublicInstance

    addNuxtError(new Error('oops'), mockInstance, 'mounted hook')

    const componentStack = addErrorSpy.mock.lastCall![2].componentStack as string
    expect(componentStack).toContain('mounted hook')
    expect(componentStack).toContain('at <ChildComponent>')
    expect(componentStack).toContain('at <ParentComponent>')
  })

  it('handles empty info gracefully', () => {
    const addErrorSpy = vi.fn()
    initializeNuxtPlugin({ addError: addErrorSpy })
    addNuxtError(new Error('oops'), null, '')
    expect(addErrorSpy).toHaveBeenCalledTimes(1)
    expect(addErrorSpy.mock.lastCall![2].componentStack).toBeUndefined()
  })

  it('should merge dd_context from the original error with nuxt error context', () => {
    const addErrorSpy = vi.fn()
    initializeNuxtPlugin({ addError: addErrorSpy })
    const originalError = new Error('error message')
    ;(originalError as any).dd_context = { component: 'Menu', param: 123 }

    addNuxtError(originalError, null, 'mounted hook')

    expect(addErrorSpy.mock.lastCall![1]).toEqual({
      framework: 'nuxt',
      component: 'Menu',
      param: 123,
    })
  })
})
