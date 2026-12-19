import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Observable } from '@datadog/js-core/util'
import { registerCleanupTask, replaceMockableWithSpy } from '@datadog/browser-core/test'
import { resetAbiCompatibilityState } from '../domain/abi'
import { initDebuggerTransport, resetDebuggerTransport } from '../domain/api'
import { startDeliveryApiPolling } from '../domain/deliveryApi'
import { display } from '../domain/display'
import { collectExceptionReplay, registerExceptionReplayPlugin, resetExceptionReplay } from '../domain/exceptionReplay'
import { addExceptionReplayPluginToRum } from '../domain/exceptionReplayPlugin'
import { addProbe, clearProbes, removeProbe, resetProbeRegistry } from '../domain/probes'
import { createProbe } from '../domain/probe.specHelper'
import { startDebuggerBatch } from '../transport/startDebuggerBatch'
import type { BrowserWindow, DebuggerBuildMetadata, DebuggerInitConfiguration } from './main'
import { datadogDebugger } from './main'

const INIT_CONFIGURATION_WITHOUT_SERVICE: DebuggerInitConfiguration = {
  clientToken: 'client-token',
  env: 'staging',
  version: 'runtime-version',
}
const INIT_CONFIGURATION: DebuggerInitConfiguration = {
  ...INIT_CONFIGURATION_WITHOUT_SERVICE,
  service: 'service-name',
}
const DEBUG_ID = '01234567-89ab-cdef-0123-456789abcdef'

describe('datadogDebugger', () => {
  const browserWindow = window as BrowserWindow

  beforeEach(() => {
    delete browserWindow.__DD_LIVE_DEBUGGER_BUILD__
    delete browserWindow.$dd1
    delete browserWindow.$dc1
    resetAbiCompatibilityState()
    resetProbeRegistry()
    clearProbes()

    registerCleanupTask(() => {
      delete browserWindow.__DD_LIVE_DEBUGGER_BUILD__
      delete browserWindow.$dd1
      delete browserWindow.$dc1
      resetAbiCompatibilityState()
      resetDebuggerTransport()
      resetProbeRegistry()
      clearProbes()
      resetExceptionReplay()
    })
  })

  it('should only expose init, version, and onReady', () => {
    expect(datadogDebugger).toEqual({
      init: expect.any(Function),
      version: expect.any(String),
      onReady: expect.any(Function),
    })
  })

  it('should add the Exception Replay plugin to RUM on init', () => {
    mockInitDependencies()
    const addExceptionReplayPluginToRumSpy = replaceMockableWithSpy(addExceptionReplayPluginToRum)

    datadogDebugger.init(INIT_CONFIGURATION)

    expect(addExceptionReplayPluginToRumSpy).toHaveBeenCalled()
  })

  // Builds with Exception Replay report exceptions to probes through the catch proxy
  it('should define the catch proxy on init, even without the Exception Replay plugin', () => {
    mockInitDependencies()

    datadogDebugger.init(INIT_CONFIGURATION)

    expect(browserWindow.$dc1).toBeDefined()
    expect(typeof browserWindow.$dc1?.testFnId0001).toBe('function')
  })

  it('should pass the init version to the transport and the Delivery API polling', () => {
    const { initTransportSpy, startDeliveryApiPollingSpy } = mockInitDependencies()

    datadogDebugger.init(INIT_CONFIGURATION)

    expect(initTransportSpy).toHaveBeenCalledWith(
      expect.objectContaining({ version: 'runtime-version' }),
      expect.anything()
    )
    expect(startDeliveryApiPollingSpy).toHaveBeenCalledWith(expect.objectContaining({ version: 'runtime-version' }))
    expect(browserWindow.$dc1).toBeDefined()
    // `$dd1` stays `undefined` while no probes are active and toggles to an entry registry when probes are added
    expect(browserWindow.$dd1).toBeUndefined()
    expect('$dd1' in browserWindow).toBe(true)

    const probe = createProbe({ where: { functionId: 'AaBbCcDdEeF1' } })
    addProbe(probe)
    expect(typeof browserWindow.$dd1?.AaBbCcDdEeF1).toBe('function')

    removeProbe(probe.id)
    expect(browserWindow.$dd1).toBeUndefined()
    expect('$dd1' in browserWindow).toBe(true)
  })

  it('should ignore a version in the build-plugin metadata of older builds', () => {
    const metadata: unknown = { version: 'build-version', abis: 1 }
    browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = metadata as DebuggerBuildMetadata
    const { startDeliveryApiPollingSpy } = mockInitDependencies()
    const warnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

    datadogDebugger.init(INIT_CONFIGURATION)

    expect(startDeliveryApiPollingSpy).toHaveBeenCalledWith(expect.objectContaining({ version: 'runtime-version' }))
    expect(warnSpy).not.toHaveBeenCalled()
  })

  const missingVersionCases: Array<{ description: string; version: unknown }> = [
    { description: 'init has no version', version: undefined },
    { description: 'the init version is an empty string', version: '' },
    { description: 'the init version is not a string', version: 123 },
  ]
  missingVersionCases.forEach(({ description, version }) => {
    it(`should report a missing version and not start when ${description}`, () => {
      const metadata: unknown = { version: 'build-version', abis: 1 }
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = metadata as DebuggerBuildMetadata
      const { startDebuggerBatchSpy, initTransportSpy, startDeliveryApiPollingSpy } = mockInitDependencies()
      const errorSpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
      const configuration: unknown = { ...INIT_CONFIGURATION, version }

      datadogDebugger.init(configuration as DebuggerInitConfiguration)

      expect(errorSpy).toHaveBeenCalledExactlyOnceWith(
        '"version" is required. Set it in init() to the version the Datadog build plugin uploads symbols under (its `metadata.version` option).'
      )
      expect(startDebuggerBatchSpy).not.toHaveBeenCalled()
      expect(initTransportSpy).not.toHaveBeenCalled()
      expect(startDeliveryApiPollingSpy).not.toHaveBeenCalled()
      expect(browserWindow.$dc1).toBeUndefined()
      expect(browserWindow.$dd1).toBeUndefined()
    })
  })

  it('should default the init service from build-plugin metadata', () => {
    browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { service: 'build-service', abis: 1 }
    const { startDebuggerBatchSpy, initTransportSpy, startDeliveryApiPollingSpy } = mockInitDependencies()
    const warnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

    datadogDebugger.init(INIT_CONFIGURATION_WITHOUT_SERVICE)

    expect(startDebuggerBatchSpy).toHaveBeenCalledWith(expect.objectContaining({ service: 'build-service' }))
    expect(initTransportSpy).toHaveBeenCalledWith(
      expect.objectContaining({ service: 'build-service' }),
      expect.anything()
    )
    expect(startDeliveryApiPollingSpy).toHaveBeenCalledWith(expect.objectContaining({ service: 'build-service' }))
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('should use the explicit init service and warn when it mismatches build-plugin metadata', () => {
    browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { service: 'build-service', abis: 1 }
    const { initTransportSpy, startDeliveryApiPollingSpy } = mockInitDependencies()
    const warnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

    datadogDebugger.init({ ...INIT_CONFIGURATION, service: 'runtime-service' })

    expect(warnSpy).toHaveBeenCalledExactlyOnceWith(
      'init service "runtime-service" does not match the build-plugin service "build-service". Using the init service.'
    )
    expect(initTransportSpy).toHaveBeenCalledWith(
      expect.objectContaining({ service: 'runtime-service' }),
      expect.anything()
    )
    expect(startDeliveryApiPollingSpy).toHaveBeenCalledWith(expect.objectContaining({ service: 'runtime-service' }))
  })

  const invalidBuildServiceCases: Array<{ description: string; metadata: unknown }> = [
    { description: 'there is no build-plugin metadata', metadata: undefined },
    { description: 'the build-plugin metadata has no service', metadata: { version: 'build-version', abis: 1 } },
    { description: 'the build-plugin service is an empty string', metadata: { service: '', abis: 1 } },
    { description: 'the build-plugin service is not a string', metadata: { service: 123, abis: 1 } },
  ]
  invalidBuildServiceCases.forEach(({ description, metadata }) => {
    it(`should use the init service without warning when ${description}`, () => {
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = metadata as DebuggerBuildMetadata | undefined
      const { startDeliveryApiPollingSpy } = mockInitDependencies()
      const warnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

      datadogDebugger.init(INIT_CONFIGURATION)

      expect(startDeliveryApiPollingSpy).toHaveBeenCalledWith(expect.objectContaining({ service: 'service-name' }))
      expect(warnSpy).not.toHaveBeenCalled()
    })

    it(`should report a missing service and not start when init has no service and ${description}`, () => {
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = metadata as DebuggerBuildMetadata | undefined
      const { startDebuggerBatchSpy, initTransportSpy, startDeliveryApiPollingSpy } = mockInitDependencies()
      const errorSpy = vi.spyOn(display, 'error').mockReturnValue(undefined)

      datadogDebugger.init(INIT_CONFIGURATION_WITHOUT_SERVICE)

      expect(errorSpy).toHaveBeenCalledExactlyOnceWith(
        '"service" is required. Set it in init() or with the `metadata.service` option of the Datadog build plugin.'
      )
      expect(startDebuggerBatchSpy).not.toHaveBeenCalled()
      expect(initTransportSpy).not.toHaveBeenCalled()
      expect(startDeliveryApiPollingSpy).not.toHaveBeenCalled()
      expect(browserWindow.$dc1).toBeUndefined()
      expect(browserWindow.$dd1).toBeUndefined()
    })
  })

  it('should pass the build-plugin debug ID to the Delivery API polling', () => {
    browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { debugId: DEBUG_ID, abis: 1 }
    const { startDeliveryApiPollingSpy } = mockInitDependencies()

    datadogDebugger.init(INIT_CONFIGURATION)

    expect(startDeliveryApiPollingSpy).toHaveBeenCalledWith(expect.objectContaining({ debugId: DEBUG_ID }))
  })

  const invalidDebugIdCases: Array<{ description: string; metadata: unknown }> = [
    { description: 'there is no build-plugin metadata', metadata: undefined },
    { description: 'the build-plugin metadata has no debug ID', metadata: { version: 'build-version', abis: 1 } },
    { description: 'the build-plugin debug ID is an empty string', metadata: { debugId: '', abis: 1 } },
    { description: 'the build-plugin debug ID is not a string', metadata: { debugId: 123, abis: 1 } },
  ]
  invalidDebugIdCases.forEach(({ description, metadata }) => {
    it(`should not pass a debug ID to the Delivery API polling when ${description}`, () => {
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = metadata as DebuggerBuildMetadata | undefined
      const { startDeliveryApiPollingSpy } = mockInitDependencies()

      datadogDebugger.init(INIT_CONFIGURATION)

      expect(startDeliveryApiPollingSpy).toHaveBeenCalledTimes(1)
      expect(startDeliveryApiPollingSpy.mock.lastCall![0].debugId).toBeUndefined()
    })
  })

  it('should warn on ABI mismatch in init() without blocking $dd1/$dc1 or Delivery API polling', () => {
    browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { service: 'service-name', abis: 0b10 }
    const { startDeliveryApiPollingSpy } = mockInitDependencies()
    const warnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

    datadogDebugger.init(INIT_CONFIGURATION)

    expect(warnSpy).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/ABI 2.*Upgrade @datadog\/browser-debugger/))
    expect(browserWindow.$dc1).toBeDefined()
    expect('$dd1' in browserWindow).toBe(true)
    expect(startDeliveryApiPollingSpy).toHaveBeenCalledTimes(1)
    expect((browserWindow as Record<string, unknown>).$dd).toBeUndefined()
    expect((browserWindow as Record<string, unknown>).$dc).toBeUndefined()
  })

  it('should warn in init() when build metadata comes from a legacy pre-versioned build plugin without abis', () => {
    browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { service: 'service-name' }
    const { startDeliveryApiPollingSpy } = mockInitDependencies()
    const warnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

    datadogDebugger.init(INIT_CONFIGURATION)

    expect(warnSpy).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/Upgrade the Datadog build plugin/))
    expect(browserWindow.$dc1).toBeDefined()
    expect(startDeliveryApiPollingSpy).toHaveBeenCalledTimes(1)
  })

  describe('compact build-plugins ABI contract', () => {
    it('should execute ES2020 and ES2015 build-plugin-shaped instrumented functions against $dd1 and $dc1', () => {
      const addSpy = vi.fn()
      replaceMockableWithSpy(startDebuggerBatch).mockImplementation(() => ({
        flushObservable: new Observable(),
        prepareUrgentFlushObservable: new Observable(),
        isEmpty: false,
        add: addSpy,
        flush: () => undefined,
        forceFlush: () => undefined,
        stop: () => undefined,
        upsert: () => undefined,
      }))
      replaceMockableWithSpy(startDeliveryApiPolling)

      datadogDebugger.init(INIT_CONFIGURATION)
      registerExceptionReplayPlugin(() => true)

      // Matches ES2020 transform: reassigned param + local in combined exit frame
      function es2020Compute(this: unknown, a: number, b: number) {
        const ddP0 = browserWindow.$dd1?.AaBbCcDdEeF1?.({ a, b }, this)
        let ddRv0: number
        try {
          a = a + 1
          const sum = a + b
          return ((ddRv0 = sum * 2), ddP0 ? ddP0(ddRv0, { a, sum }) : ddRv0)
        } catch (ddE) {
          throw (ddP0?.$ddt(ddE, { a }), ddE)
        }
      }

      // Matches ES2015 transform: unbound entry lookup `let p=$dd1&&$dd1.<id>;if(p)p=p(0,this);`
      // and guarded Exception Replay catch call
      function es2015Throw(this: unknown) {
        // eslint-disable-next-line @typescript-eslint/prefer-optional-chain
        const entry = browserWindow.$dd1 && browserWindow.$dd1.BbCcDdEeFf22
        const ddP0 = entry ? entry(0, this) : undefined
        try {
          throw new Error('es2015 boom')
        } catch (ddE) {
          throw (
            // eslint-disable-next-line @typescript-eslint/prefer-optional-chain
            browserWindow.$dc1 &&
              browserWindow.$dc1.BbCcDdEeFf22 &&
              browserWindow.$dc1.BbCcDdEeFf22(ddE, ddP0, 0, this),
            ddE
          )
        }
      }

      // Matches transform for an arrow inside a derived constructor (constructors themselves
      // are skipped; `$dd_t` aliases `this` after `super()` so nested arrows can read it safely)
      class Base {
        value: number
        constructor(v: number) {
          this.value = v
        }
      }
      class Derived extends Base {
        extra: number
        constructor(v: number, fail: boolean) {
          super(v)
          // eslint-disable-next-line @typescript-eslint/no-this-alias
          const ddT = this
          this.extra = 0
          const initDerived = (shouldFail: boolean) => {
            const ddP0 = browserWindow.$dd1?.CcDdEeFfGg33?.({ shouldFail }, ddT)
            try {
              this.extra = v * 10
              if (shouldFail) {
                throw new Error('ctor boom')
              }
              ddP0?.(void 0, 0, ddT)
            } catch (ddE) {
              throw (browserWindow.$dc1?.CcDdEeFfGg33?.(ddE, ddP0, 0, ddT), ddE)
            }
          }
          initDerived(fail)
        }
      }

      // 1. Dormant: $dd1 is undefined, no snapshots emitted, original behavior preserved
      expect(browserWindow.$dd1).toBeUndefined()
      expect(es2020Compute.call({ tag: 'dormant' }, 2, 3)).toBe(12)
      expect(new Derived(4, false).extra).toBe(40)
      expect(addSpy).not.toHaveBeenCalled()

      // 2. Active probes: ES2020 combined frame partitioning (arg vs local) + falsy/this capture
      const p1 = createProbe({ id: 'p-es2020', where: { functionId: 'AaBbCcDdEeF1' } })
      const p2 = createProbe({ id: 'p-es2015', where: { functionId: 'BbCcDdEeFf22' } })
      const p3 = createProbe({
        id: 'p-ctor',
        where: { functionId: 'CcDdEeFfGg33' },
        sampling: { snapshotsPerSecond: Infinity },
      })
      addProbe(p1)
      addProbe(p2)
      addProbe(p3)

      expect(es2020Compute.call({ tag: 'ctx' }, 2, 3)).toBe(12)
      expect(addSpy).toHaveBeenCalledTimes(1)
      const computeSnapshot = addSpy.mock.lastCall![0].debugger.snapshot
      expect(computeSnapshot.captures.entry.arguments).toEqual({
        a: { type: 'number', value: '2' },
        b: { type: 'number', value: '3' },
        this: { type: 'Object', fields: { tag: { type: 'string', value: 'ctx' } } },
      })
      expect(computeSnapshot.captures.return.arguments).toEqual({
        a: { type: 'number', value: '3' },
        b: { type: 'number', value: '3' },
        this: { type: 'Object', fields: { tag: { type: 'string', value: 'ctx' } } },
      })
      expect(computeSnapshot.captures.return.locals).toEqual({
        sum: { type: 'number', value: '6' },
        '@return': { type: 'number', value: '12' },
      })

      // 3. ES2015 throw via guarded $dc1 records both probe snapshot and ER snapshot
      let thrown: unknown
      try {
        es2015Throw.call({ name: 'throwCtx' })
      } catch (e) {
        thrown = e
      }
      expect(thrown).toBeInstanceOf(Error)
      expect(addSpy).toHaveBeenCalledTimes(2)
      expect(addSpy.mock.lastCall![0].debugger.snapshot.captures.return.throwable.message).toBe('es2015 boom')
      const erAttrs = collectExceptionReplay(thrown)
      expect(erAttrs).toBeDefined()
      expect(erAttrs!.frames).toHaveLength(1)

      // 4. Derived constructor captures $dd_t receiver on normal exit and throw
      const instance = new Derived(5, false)
      expect(instance.extra).toBe(50)
      expect(addSpy).toHaveBeenCalledTimes(3)
      expect(addSpy.mock.lastCall![0].debugger.snapshot.captures.return.arguments.this).toEqual({
        type: 'Derived',
        fields: {
          value: { type: 'number', value: '5' },
          extra: { type: 'number', value: '50' },
        },
      })

      expect(() => new Derived(6, true)).toThrow('ctor boom')
      expect(addSpy).toHaveBeenCalledTimes(4)
      expect(addSpy.mock.lastCall![0].debugger.snapshot.captures.return.throwable.message).toBe('ctor boom')
      expect(addSpy.mock.lastCall![0].debugger.snapshot.captures.return.arguments.this).toEqual({
        type: 'Derived',
        fields: {
          value: { type: 'number', value: '6' },
          extra: { type: 'number', value: '60' },
        },
      })

      // 5. Removing all probes returns $dd1 to dormant undefined without deleting the property
      removeProbe(p1.id)
      removeProbe(p2.id)
      removeProbe(p3.id)
      expect(browserWindow.$dd1).toBeUndefined()
      expect('$dd1' in browserWindow).toBe(true)
    })
  })
})

function mockInitDependencies() {
  const startDebuggerBatchSpy = replaceMockableWithSpy(startDebuggerBatch).mockImplementation(() => ({
    flushObservable: new Observable(),
    prepareUrgentFlushObservable: new Observable(),
    isEmpty: false,
    add: () => undefined,
    flush: () => undefined,
    forceFlush: () => undefined,
    stop: () => undefined,
    upsert: () => undefined,
  }))
  const initTransportSpy = replaceMockableWithSpy(initDebuggerTransport)
  const startDeliveryApiPollingSpy = replaceMockableWithSpy(startDeliveryApiPolling)
  return { startDebuggerBatchSpy, initTransportSpy, startDeliveryApiPollingSpy }
}
