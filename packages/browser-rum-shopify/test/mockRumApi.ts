import { vi } from 'vitest'
import { createHooks } from '@datadog/browser-rum-core'
import type { RumPublicApi } from '@datadog/browser-rum-core'

export function createFakeRumPublicApi() {
  const startView = vi.fn()
  const addAction = vi.fn()
  const addError = vi.fn()
  const startAction = vi.fn()
  const stopAction = vi.fn()
  const rumPublicApi = { startView, addAction, addError, startAction, stopAction } as unknown as RumPublicApi
  return { rumPublicApi, startView, addAction, addError, startAction, stopAction }
}

export function createFakeAssembleEvent() {
  const hooks = createHooks()
  return {
    registerAssembleEventHook: hooks.assembleEvent.register,
    assembleEvent: (eventType: 'view' | 'action') => hooks.assembleEvent.trigger({ eventType } as any),
  }
}
