import { version as reactVersion } from 'react'
import { toMajorVersionIntegration } from '@datadog/browser-core'
import type { RumInitConfiguration, RumPluginOnInitOptions, RumPublicApi } from '@datadog/browser-rum-core'
import { globalObject } from '@datadog/js-core/util'
import { registerCleanupTask } from '@datadog/browser-core/test'
import { onRumInit, onRumStart, reactPlugin, resetReactPlugin, setReactRouterType } from './reactPlugin'

const PUBLIC_API = {} as RumPublicApi
const INIT_CONFIGURATION = {} as RumInitConfiguration
const REGISTER_HOOKS = {
  registerAssembleEventHook: () => ({ unregister: () => undefined }),
  registerElementDescriber: () => ({ unregister: () => undefined }),
  registerRequestStartHook: () => ({ unregister: () => undefined }),
}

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
      ...REGISTER_HOOKS,
      publicApi: PUBLIC_API,
      initConfiguration: INIT_CONFIGURATION,
    } as unknown as RumPluginOnInitOptions)

    expect(callbackSpy).toHaveBeenCalledTimes(1)
    expect(callbackSpy.calls.mostRecent().args[0]).toBe(pluginConfiguration)
    expect(callbackSpy.calls.mostRecent().args[1]).toBe(PUBLIC_API)
  })

  it('calls callbacks immediately if onInit was already invoked', () => {
    const callbackSpy = jasmine.createSpy()
    const pluginConfiguration = {}
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    reactPlugin(pluginConfiguration).onInit({
      ...REGISTER_HOOKS,
      publicApi: PUBLIC_API,
      initConfiguration: INIT_CONFIGURATION,
    } as unknown as RumPluginOnInitOptions)

    onRumInit(callbackSpy)

    expect(callbackSpy).toHaveBeenCalledTimes(1)
    expect(callbackSpy.calls.mostRecent().args[0]).toBe(pluginConfiguration)
    expect(callbackSpy.calls.mostRecent().args[1]).toBe(PUBLIC_API)
  })

  it('enforce manual view tracking when router is enabled', () => {
    const initConfiguration = { ...INIT_CONFIGURATION }
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    reactPlugin({ router: true }).onInit({
      ...REGISTER_HOOKS,
      publicApi: PUBLIC_API,
      initConfiguration,
    } as unknown as RumPluginOnInitOptions)

    expect(initConfiguration.trackViewsManually).toBe(true)
  })

  it('does not enforce manual view tracking when router is disabled', () => {
    const initConfiguration = { ...INIT_CONFIGURATION }
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
    reactPlugin({ router: false }).onInit({
      ...REGISTER_HOOKS,
      publicApi: PUBLIC_API,
      initConfiguration,
    } as unknown as RumPluginOnInitOptions)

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

  describe('prologue signals', () => {
    let enable: jasmine.Spy

    beforeEach(() => {
      enable = jasmine.createSpy('enable').and.returnValue(true)
      ;(globalObject as { $dd_rc?: unknown }).$dd_rc = {
        v: 5,
        devtools: { renderers: [], onCommit: () => undefined },
        signals: { enable, take: () => ({ bodies: {}, effects: {} }) },
      }
      registerCleanupTask(() => {
        delete (globalObject as { $dd_rc?: unknown }).$dd_rc
      })
    })

    function initPlugin(renderSampleRate: number) {
      // eslint-disable-next-line @typescript-eslint/no-floating-promises -- onInit never returns a promise for this plugin
      reactPlugin({ renderSampleRate }).onInit({
        ...REGISTER_HOOKS,
        publicApi: PUBLIC_API,
        initConfiguration: INIT_CONFIGURATION,
      } as unknown as RumPluginOnInitOptions)
    }

    it('are enabled on page loads sampled for render tracking', () => {
      initPlugin(100)

      expect(enable).toHaveBeenCalledTimes(1)
    })

    it('stay off on page loads not sampled for render tracking', () => {
      initPlugin(0)

      expect(enable).not.toHaveBeenCalled()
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
})
