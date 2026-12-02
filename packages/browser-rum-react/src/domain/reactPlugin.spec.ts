import { version as reactVersion } from 'react'
import { createIdentityEncoder, toMajorVersionIntegration } from '@datadog/browser-core'
import {
  createSessionManagerMock,
  DEFAULT_FETCH_MOCK,
  interceptRequests,
  readFormDataRequest,
  registerCleanupTask,
  waitNextMicrotask,
} from '@datadog/browser-core/test'
import type { RumInitConfiguration, RumPluginOnInitOptions, RumPublicApi } from '@datadog/browser-rum-core'
import { LifeCycle } from '@datadog/browser-rum-core'
import { mockRumConfiguration, mockViewHistory } from '@datadog/browser-rum-core/test'
import {
  getRunningReactProfiler,
  onRumInit,
  onRumStart,
  reactPlugin,
  resetReactPlugin,
  setReactRouterType,
} from './reactPlugin'

const PUBLIC_API = {} as RumPublicApi
const INIT_CONFIGURATION = {} as RumInitConfiguration

describe('reactPlugin', () => {
  afterEach(() => {
    resetReactPlugin()
  })

  it('returns a plugin object', () => {
    const plugin = reactPlugin()
    expect(plugin).toEqual(
      jasmine.objectContaining({
        name: 'react',
        onInit: jasmine.any(Function),
        onRumStart: jasmine.any(Function),
      })
    )
  })

  it('calls callbacks registered with onReactPluginInit during onInit', () => {
    const callbackSpy = jasmine.createSpy()
    const pluginConfiguration = {}
    onRumInit(callbackSpy)

    expect(callbackSpy).not.toHaveBeenCalled()

    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    reactPlugin(pluginConfiguration).onInit({
      publicApi: PUBLIC_API,
      initConfiguration: INIT_CONFIGURATION,
    } as RumPluginOnInitOptions)

    expect(callbackSpy).toHaveBeenCalledTimes(1)
    expect(callbackSpy.calls.mostRecent().args[0]).toBe(pluginConfiguration)
    expect(callbackSpy.calls.mostRecent().args[1]).toBe(PUBLIC_API)
  })

  it('calls callbacks immediately if onInit was already invoked', () => {
    const callbackSpy = jasmine.createSpy()
    const pluginConfiguration = {}
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    reactPlugin(pluginConfiguration).onInit({
      publicApi: PUBLIC_API,
      initConfiguration: INIT_CONFIGURATION,
    } as RumPluginOnInitOptions)

    onRumInit(callbackSpy)

    expect(callbackSpy).toHaveBeenCalledTimes(1)
    expect(callbackSpy.calls.mostRecent().args[0]).toBe(pluginConfiguration)
    expect(callbackSpy.calls.mostRecent().args[1]).toBe(PUBLIC_API)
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

  it('calls onRumStart subscribers during onRumStart', () => {
    const callbackSpy = jasmine.createSpy()
    const addErrorSpy = jasmine.createSpy()
    onRumStart(callbackSpy)

    reactPlugin().onRumStart({ addError: addErrorSpy })

    expect(callbackSpy).toHaveBeenCalledWith(addErrorSpy)
  })

  it('calls onRumStart subscribers immediately if already started', () => {
    const addErrorSpy = jasmine.createSpy()
    reactPlugin().onRumStart({ addError: addErrorSpy })

    const callbackSpy = jasmine.createSpy()
    onRumStart(callbackSpy)

    expect(callbackSpy).toHaveBeenCalledWith(addErrorSpy)
  })

  describe('collectComponentTree hook installation', () => {
    let originalHook: unknown

    beforeEach(() => {
      originalHook = (window as any).__REACT_DEVTOOLS_GLOBAL_HOOK__
      delete (window as any).__REACT_DEVTOOLS_GLOBAL_HOOK__
      registerCleanupTask(() => {
        if (originalHook === undefined) {
          delete (window as any).__REACT_DEVTOOLS_GLOBAL_HOOK__
        } else {
          ;(window as any).__REACT_DEVTOOLS_GLOBAL_HOOK__ = originalHook
        }
      })
    })

    it('installs a minimal __REACT_DEVTOOLS_GLOBAL_HOOK__ during onInit when collectComponentTree is enabled', () => {
      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      reactPlugin({ collectComponentTree: true }).onInit({
        publicApi: PUBLIC_API,
        initConfiguration: { ...INIT_CONFIGURATION },
      } as RumPluginOnInitOptions)

      const hook = (window as any).__REACT_DEVTOOLS_GLOBAL_HOOK__
      expect(hook).toBeDefined()
      expect(hook.isDisabled).toBe(false)
      expect(hook.supportsFiber).toBe(true)
      expect(hook.renderers).toEqual(jasmine.any(Map))
      expect(hook.inject).toEqual(jasmine.any(Function))
    })

    it('does not install __REACT_DEVTOOLS_GLOBAL_HOOK__ when collectComponentTree is disabled', () => {
      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      reactPlugin().onInit({
        publicApi: PUBLIC_API,
        initConfiguration: { ...INIT_CONFIGURATION },
      } as RumPluginOnInitOptions)

      expect((window as any).__REACT_DEVTOOLS_GLOBAL_HOOK__).toBeUndefined()
    })

    it('ignores renderReasons when collectComponentTree is not enabled', async () => {
      const interceptor = interceptRequests()
      interceptor.withFetch(DEFAULT_FETCH_MOCK, DEFAULT_FETCH_MOCK)
      const plugin = reactPlugin({ renderReasons: 'full' })
      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      plugin.onInit({
        publicApi: PUBLIC_API,
        initConfiguration: { ...INIT_CONFIGURATION },
      } as RumPluginOnInitOptions)
      plugin.onRumStart({
        addError: jasmine.createSpy(),
        configuration: mockRumConfiguration({ applicationId: 'app-1', profilingSampleRate: 100 }),
        lifeCycle: new LifeCycle(),
        session: createSessionManagerMock().setId('session-1'),
        viewHistory: mockViewHistory({ id: 'view-1', name: '/' }),
        createEncoder: createIdentityEncoder,
      })

      expect((window as any).__REACT_DEVTOOLS_GLOBAL_HOOK__).toBeUndefined()
      const profiler = getRunningReactProfiler()!
      profiler.addComponentRender({
        component: 'Comp',
        startTime: Date.now(),
        duration: 1 as any,
        phase: 'mount',
      })
      profiler.stop()
      await waitNextMicrotask()
      await waitNextMicrotask()

      const payload = await readFormDataRequest<Record<string, any>>(interceptor.requests[0])
      expect('render_reasons_level' in payload['react-profiling.json']).toBe(false)
    })
  })
})
