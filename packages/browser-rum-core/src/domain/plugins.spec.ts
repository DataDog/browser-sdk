import { describe, expect, it, vi } from 'vitest'
import { createSessionManagerMock } from '@datadog/browser-core/test'
import type { RumInitConfiguration } from './configuration'
import type { RumPluginOnInitOptions, RumPlugin } from './plugins'
import { callPluginsOnInit, callPluginsOnStart } from './plugins'

describe('callPluginsOnInit', () => {
  const PARAMETER = { initConfiguration: {}, publicApi: {} } as RumPluginOnInitOptions

  it('calls onInit on each plugin', () => {
    const plugin1 = { name: 'a', onInit: vi.fn() } satisfies RumPlugin
    const plugin2 = { name: 'b', onInit: vi.fn() } satisfies RumPlugin

    void callPluginsOnInit([plugin1, plugin2], PARAMETER)

    expect(plugin1.onInit).toHaveBeenCalledWith(PARAMETER)
    expect(plugin2.onInit).toHaveBeenCalledWith(PARAMETER)
  })

  it('does not call onInit if the plugin does not have it', () => {
    const plugin1 = { name: 'a', onInit: vi.fn() } satisfies RumPlugin
    const plugin2 = { name: 'b' } satisfies RumPlugin

    expect(() => callPluginsOnInit([plugin1, plugin2], PARAMETER)).not.toThrow()
    expect(plugin1.onInit).toHaveBeenCalledWith(PARAMETER)
  })

  it('returns true synchronously when there are no plugins', () => {
    expect(callPluginsOnInit(undefined, PARAMETER)).toBe(true)
  })

  it('returns true synchronously when every plugin returns void or true', () => {
    const plugin1 = { name: 'a', onInit: vi.fn().mockReturnValue(undefined) } satisfies RumPlugin
    const plugin2 = { name: 'b', onInit: vi.fn().mockReturnValue(true) } satisfies RumPlugin

    const result = callPluginsOnInit([plugin1, plugin2], PARAMETER)

    expect(result).toBe(true)
    expect(plugin1.onInit).toHaveBeenCalledWith(PARAMETER)
    expect(plugin2.onInit).toHaveBeenCalledWith(PARAMETER)
  })

  it('returns false synchronously as soon as a sync plugin returns false, but still calls the other plugins', () => {
    const plugin1 = { name: 'a', onInit: vi.fn().mockReturnValue(false) } satisfies RumPlugin
    const plugin2 = { name: 'b', onInit: vi.fn() } satisfies RumPlugin

    const result = callPluginsOnInit([plugin1, plugin2], PARAMETER)

    expect(result).toBe(false)
    expect(plugin2.onInit).toHaveBeenCalledWith(PARAMETER)
  })

  it('returns a Promise once a plugin returns a thenable, and resolves to true if nothing aborts', async () => {
    const plugin1 = { name: 'a', onInit: () => Promise.resolve() } satisfies RumPlugin
    const plugin2 = { name: 'b', onInit: vi.fn().mockReturnValue(true) } satisfies RumPlugin

    const result = callPluginsOnInit([plugin1, plugin2], PARAMETER)

    expect(result).not.toBe(true)
    expect(await result).toBe(true)
    expect(plugin2.onInit).toHaveBeenCalledWith(PARAMETER)
  })

  it('resolves to false once an async plugin resolves to false, without waiting for it before calling other plugins', async () => {
    const plugin1 = { name: 'a', onInit: () => Promise.resolve(false) } satisfies RumPlugin
    const plugin2 = { name: 'b', onInit: vi.fn() } satisfies RumPlugin

    const result = callPluginsOnInit([plugin1, plugin2], PARAMETER)

    expect(plugin2.onInit).toHaveBeenCalledWith(PARAMETER)
    expect(await result).toBe(false)
  })

  it('does not wait for an earlier plugin to resolve before calling the next plugin', async () => {
    let clientTokenSeenByPlugin2: string | undefined
    const plugin1 = {
      name: 'a',
      onInit: ({ initConfiguration }: { initConfiguration: RumInitConfiguration }) =>
        Promise.resolve().then(() => {
          initConfiguration.clientToken = 'from-async-plugin'
        }),
    } satisfies RumPlugin
    const plugin2 = {
      name: 'b',
      onInit: ({ initConfiguration }: { initConfiguration: RumInitConfiguration }) => {
        clientTokenSeenByPlugin2 = initConfiguration.clientToken
      },
    } satisfies RumPlugin
    const initConfiguration = {} as RumInitConfiguration

    await callPluginsOnInit([plugin1, plugin2], { initConfiguration, publicApi: {} } as RumPluginOnInitOptions)

    expect(clientTokenSeenByPlugin2).toBeUndefined()
  })
})

describe('callPluginsOnStart', () => {
  function createStartRumResult() {
    return { addEvent: vi.fn(), addError: vi.fn(), sessionManager: createSessionManagerMock() }
  }

  it('calls onStart on each plugin', () => {
    const plugin1 = { name: 'a', onStart: vi.fn() } satisfies RumPlugin
    const plugin2 = { name: 'b', onStart: vi.fn() } satisfies RumPlugin
    const startRumResult = createStartRumResult()

    callPluginsOnStart([plugin1, plugin2], startRumResult)

    const expectedOptions = expect.objectContaining({
      addEvent: startRumResult.addEvent,
      addError: startRumResult.addError,
    })
    expect(plugin1.onStart).toHaveBeenCalledWith(expectedOptions)
    expect(plugin2.onStart).toHaveBeenCalledWith(expectedOptions)
  })

  it('gives plugins only the read-only methods of the session manager', () => {
    const plugin = { name: 'a', onStart: vi.fn() } satisfies RumPlugin
    const startRumResult = createStartRumResult()

    callPluginsOnStart([plugin], startRumResult)

    expect(plugin.onStart.mock.lastCall![0].sessionManager).toEqual({
      findSession: startRumResult.sessionManager.findSession,
      findTrackedSession: startRumResult.sessionManager.findTrackedSession,
    })
  })

  it('does not call onStart if the plugin does not have it', () => {
    const plugin1 = { name: 'a', onStart: vi.fn() } satisfies RumPlugin
    const plugin2 = { name: 'b' } satisfies RumPlugin
    const startRumResult = createStartRumResult()

    expect(() => callPluginsOnStart([plugin1, plugin2], startRumResult)).not.toThrow()
    expect(plugin1.onStart).toHaveBeenCalledWith(
      expect.objectContaining({ addEvent: startRumResult.addEvent, addError: startRumResult.addError })
    )
  })

  it('falls back to onRumStart when onStart is not defined', () => {
    const plugin = { name: 'a', onRumStart: vi.fn() } satisfies RumPlugin
    const startRumResult = createStartRumResult()

    callPluginsOnStart([plugin], startRumResult)

    const expectedOptions = expect.objectContaining({
      addEvent: startRumResult.addEvent,
      addError: startRumResult.addError,
    })
    expect(plugin.onRumStart).toHaveBeenCalledWith(expectedOptions)
  })

  it('calls only onStart when both onStart and onRumStart are defined', () => {
    const plugin = { name: 'a', onStart: vi.fn(), onRumStart: vi.fn() } satisfies RumPlugin

    callPluginsOnStart([plugin], createStartRumResult())

    expect(plugin.onStart).toHaveBeenCalledTimes(1)
    expect(plugin.onRumStart).not.toHaveBeenCalled()
  })

  it('calls the hook with the plugin as this', () => {
    const plugin = { name: 'a', onStart: vi.fn() } satisfies RumPlugin

    callPluginsOnStart([plugin], createStartRumResult())

    expect(plugin.onStart.mock.contexts[0]).toBe(plugin)
  })

  it('does nothing when there are no plugins', () => {
    expect(() => callPluginsOnStart(undefined, createStartRumResult())).not.toThrow()
  })
})
