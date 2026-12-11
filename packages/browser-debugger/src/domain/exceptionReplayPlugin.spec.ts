import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { SKIPPED } from '@datadog/js-core/assembly'
import { registerCleanupTask } from '@datadog/browser-core/test'
import type { RumPlugin, RumPluginOnInitOptions, RumPublicApi } from '@datadog/browser-rum-core'
import { initDebuggerTransport, resetDebuggerTransport } from './api'
import { display } from './display'
import { collectExceptionReplay, onCatch, resetExceptionReplay } from './exceptionReplay'
import type { RumGlobal } from './exceptionReplayPlugin'
import { addExceptionReplayPluginToRum, exceptionReplayPlugin } from './exceptionReplayPlugin'
import { clearProbes } from './probes'

type AssembleHook = Parameters<RumPluginOnInitOptions['registerAssembleEventHook']>[0]
type EventCollectedHook = Parameters<RumPluginOnInitOptions['registerEventCollectedHook']>[0]

describe('exceptionReplayPlugin', () => {
  let assembleHook: AssembleHook
  let eventCollectedHook: EventCollectedHook
  let batchAdd: Mock

  function initPlugin({
    isSessionTracked = true,
    rumStarted = true,
    isTrackingConsentGranted = true,
    startHook = 'onStart',
  }: {
    isSessionTracked?: boolean
    rumStarted?: boolean
    isTrackingConsentGranted?: boolean
    startHook?: 'onStart' | 'onRumStart'
  } = {}) {
    const registerAssembleEventHook = vi.fn()
    const registerEventCollectedHook = vi.fn()
    const plugin = exceptionReplayPlugin()
    plugin.onInit({
      publicApi: { getInternalContext: () => (isSessionTracked ? {} : undefined) },
      isTrackingConsentGranted: () => isTrackingConsentGranted,
      registerAssembleEventHook,
      registerEventCollectedHook,
    })
    if (rumStarted) {
      plugin[startHook]()
    }
    assembleHook = registerAssembleEventHook.mock.lastCall![0]
    eventCollectedHook = registerEventCollectedHook.mock.lastCall![0]
  }

  function assemble(eventType: string, error: unknown) {
    return assembleHook({ eventType, domainContext: { error } } as unknown as Parameters<AssembleHook>[0])
  }

  function collect(eventType: string, error: unknown) {
    eventCollectedHook({ eventType, domainContext: { error } } as unknown as Parameters<EventCollectedHook>[0])
  }

  function throwingFunction() {
    try {
      throw new Error('boom')
    } catch (e) {
      onCatch('src/throwing.ts;throwingFunction', e, undefined, {})
      throw e
    }
  }

  function catchError(fn: () => unknown): unknown {
    let error: unknown
    try {
      fn()
    } catch (e) {
      error = e
    }
    return error
  }

  beforeEach(() => {
    clearProbes()
    batchAdd = vi.fn()
    initDebuggerTransport({ service: 'test-service' } as any, { add: batchAdd } as any)
    ;(window as any).DD_DEBUGGER = { version: '0.0.1' }

    registerCleanupTask(() => {
      delete (window as any).DD_DEBUGGER
      resetExceptionReplay()
      resetDebuggerTransport()
      clearProbes()
    })
  })

  it('should be compatible with the RUM Browser SDK plugin type', () => {
    const plugin: RumPlugin = exceptionReplayPlugin()

    expect(plugin.name).toBe('exception-replay')
  })

  it('should only capture exceptions once initialized', () => {
    const errorBeforeInit = catchError(throwingFunction)

    initPlugin()

    expect(assemble('error', errorBeforeInit)).toBe(SKIPPED)
    expect(assemble('error', catchError(throwingFunction))).not.toBe(SKIPPED)
  })

  it('should link the snapshots of a reported error to its RUM event', () => {
    initPlugin()
    const error = catchError(throwingFunction)

    expect(assemble('error', error)).toEqual({
      type: 'error',
      error: { debug_info_captured: 'true' },
      _dd: {
        exception_replay: {
          exception_id: expect.any(String),
          frames: [{ index: 0, snapshot_id: expect.any(String) }],
        },
      },
    })
  })

  it('should send the snapshots once RUM collects the error event', () => {
    initPlugin()
    const error = catchError(throwingFunction)
    assemble('error', error)
    expect(batchAdd).not.toHaveBeenCalled()

    collect('error', error)

    expect(batchAdd).toHaveBeenCalledTimes(1)
  })

  it('should not capture errors in sessions that RUM does not track', () => {
    initPlugin({ isSessionTracked: false })
    const error = catchError(throwingFunction)

    expect(assemble('error', error)).toBe(SKIPPED)
  })

  it('should not capture errors in untracked sessions with a RUM Browser SDK that only calls onRumStart', () => {
    initPlugin({ isSessionTracked: false, startHook: 'onRumStart' })
    const error = catchError(throwingFunction)

    expect(assemble('error', error)).toBe(SKIPPED)
  })

  it('should capture errors thrown before RUM starts, as their session is not known yet', () => {
    initPlugin({ isSessionTracked: false, rumStarted: false })
    const error = catchError(throwingFunction)

    expect(assemble('error', error)).not.toBe(SKIPPED)
  })

  it('should not capture errors thrown before RUM starts while tracking consent is not granted', () => {
    initPlugin({ rumStarted: false, isTrackingConsentGranted: false })
    const error = catchError(throwingFunction)

    expect(assemble('error', error)).toBe(SKIPPED)
  })

  it('should not capture errors once tracking consent is withdrawn, even if the session is still tracked', () => {
    // The event bridge's session stays tracked when consent is withdrawn
    initPlugin({ isTrackingConsentGranted: false })
    const error = catchError(throwingFunction)

    expect(assemble('error', error)).toBe(SKIPPED)
  })

  it('should not start with a RUM Browser SDK that does not tell whether tracking consent is granted', () => {
    const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

    exceptionReplayPlugin().onInit({
      publicApi: { getInternalContext: () => ({}) },
      registerAssembleEventHook: vi.fn(),
      registerEventCollectedHook: vi.fn(),
    })

    expect(displaySpy).toHaveBeenCalled()
    expect(collectExceptionReplay(catchError(throwingFunction))).toBeUndefined()
  })

  it('should not start with a RUM Browser SDK that lacks the event collected hook', () => {
    const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

    exceptionReplayPlugin().onInit({
      publicApi: { getInternalContext: () => ({}) },
      registerAssembleEventHook: vi.fn(),
      isTrackingConsentGranted: () => true,
    })

    expect(displaySpy).toHaveBeenCalled()
    expect(collectExceptionReplay(catchError(throwingFunction))).toBeUndefined()
  })

  it('should skip errors without snapshots', () => {
    initPlugin()

    expect(assemble('error', new Error('not thrown through instrumented code'))).toBe(SKIPPED)
  })

  it('should skip other event types', () => {
    initPlugin()
    const error = catchError(throwingFunction)

    expect(assemble('action', error)).toBe(SKIPPED)
  })
})

describe('addExceptionReplayPluginToRum', () => {
  const rumWindow = window as { DD_RUM?: RumGlobal }

  beforeEach(() => {
    const originalRum = rumWindow.DD_RUM
    delete rumWindow.DD_RUM

    registerCleanupTask(() => {
      rumWindow.DD_RUM = originalRum
    })
  })

  it('should be compatible with the RUM Browser SDK public API', () => {
    // Fails to compile if the RUM Browser SDK's public API stops matching what the plugin uses
    const isCompatible: RumPublicApi extends Required<RumGlobal> ? true : false = true

    expect(isCompatible).toBe(true)
  })

  it('should add the plugin to RUM', () => {
    const addPlugin = vi.fn()
    rumWindow.DD_RUM = { onReady: (callback) => callback(), addPlugin }

    addExceptionReplayPluginToRum()

    expect(addPlugin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'exception-replay' }))
  })

  it('should wait for RUM to load when it uses the async loading snippet', () => {
    const queuedCallbacks: Array<() => void> = []
    rumWindow.DD_RUM = {
      onReady: (callback) => {
        queuedCallbacks.push(callback)
      },
    }
    addExceptionReplayPluginToRum()

    // Like the RUM Browser SDK when it loads: replace the snippet, then run its queued callbacks
    const addPlugin = vi.fn()
    rumWindow.DD_RUM = { onReady: (callback) => callback(), addPlugin }
    queuedCallbacks.forEach((callback) => callback())

    expect(addPlugin).toHaveBeenCalledTimes(1)
  })

  it('should warn when the RUM Browser SDK is too old to add plugins after init', () => {
    const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
    rumWindow.DD_RUM = { onReady: (callback) => callback() }

    addExceptionReplayPluginToRum()

    expect(displaySpy).toHaveBeenCalled()
  })

  it('should do nothing without the RUM Browser SDK', () => {
    const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

    addExceptionReplayPluginToRum()

    expect(displaySpy).not.toHaveBeenCalled()
  })
})
