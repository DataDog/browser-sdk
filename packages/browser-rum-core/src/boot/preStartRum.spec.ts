import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import type { Duration, RelativeTime, TimeStamp } from '@datadog/js-core/time'
import type { DeflateWorker, TrackingConsentState, SessionStoreFactory } from '@datadog/browser-core'
import { BufferedObservable, noop } from '@datadog/js-core/util'
import { toTimeStamp, relativeToClocks, clocksNow, ONE_MINUTE } from '@datadog/js-core/time'
import {
  display,
  TrackingConsent,
  createTrackingConsentState,
  DefaultPrivacyLevel,
  startTelemetry,
  startSessionManager,
  setCookie,
  deleteCookie,
  addTelemetryDebug,
} from '@datadog/browser-core'
import type { Clock } from '@datadog/browser-core/test'
import {
  collectAsyncCalls,
  interceptRequests,
  mockClock,
  mockEventBridge,
  mockSyntheticsWorkerValues,
  createFakeTelemetryObject,
  registerCleanupTask,
  replaceMockable,
  replaceMockableWithSpy,
  createStartSessionManagerMock,
  createSessionManagerMock,
} from '@datadog/browser-core/test'
import type { RumInitConfiguration } from '../domain/configuration'
import type { ViewOptions } from '../domain/view/trackViews'
import { ActionType, RumEventType, VitalType } from '../rawRumEvent.types'
import type { AllowedRawRumEvent } from '../domain/event/eventCollection'
import type { RumPlugin, RumPluginOnInitOptions } from '../domain/plugins'
import type { AssembleHookParams } from '../domain/hooks'
import type { ManualAction } from '../domain/action/trackManualActions'
import type { RumPublicApi, RumPublicApiOptions, Strategy } from './rumPublicApi'
import type { StartRumResult } from './startRum'
import type { DoStartRum } from './preStartRum'
import { createPreStartStrategy } from './preStartRum'

const DEFAULT_INIT_CONFIGURATION = { applicationId: 'xxx', clientToken: 'xxx' }
const INVALID_INIT_CONFIGURATION = { clientToken: 'yes' } as RumInitConfiguration
const AUTO_CONFIGURATION = { ...DEFAULT_INIT_CONFIGURATION }
const MANUAL_CONFIGURATION = { ...AUTO_CONFIGURATION, trackViewsManually: true }
const FAKE_WORKER = {} as DeflateWorker
const PUBLIC_API = {} as RumPublicApi

describe('preStartRum', () => {
  describe('configuration validation', () => {
    let strategy: Strategy
    let doStartRumSpy: Mock<DoStartRum>
    let displaySpy: Mock

    beforeEach(() => {
      displaySpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
      ;({ strategy, doStartRumSpy } = createPreStartStrategyWithDefaults())
    })

    it('should start when the configuration is valid', async () => {
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(doStartRumSpy, 1)
      expect(displaySpy).not.toHaveBeenCalled()
      expect(doStartRumSpy).toHaveBeenCalled()
    })

    it('should not start when the configuration is missing', () => {
      ;(strategy.init as () => void)()
      expect(displaySpy).toHaveBeenCalled()
      expect(doStartRumSpy).not.toHaveBeenCalled()
    })

    it('should not start when the configuration is invalid', () => {
      strategy.init(INVALID_INIT_CONFIGURATION, PUBLIC_API)
      expect(displaySpy).toHaveBeenCalled()
      expect(doStartRumSpy).not.toHaveBeenCalled()
    })

    describe('multiple init', () => {
      it('should log an error if init is called several times', () => {
        strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
        expect(displaySpy).toHaveBeenCalledTimes(0)

        strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
        expect(displaySpy).toHaveBeenCalledTimes(1)
      })

      it('should not log an error if init is called several times and silentMultipleInit is true', () => {
        strategy.init(
          {
            ...DEFAULT_INIT_CONFIGURATION,
            silentMultipleInit: true,
          },
          PUBLIC_API
        )
        expect(displaySpy).toHaveBeenCalledTimes(0)

        strategy.init(
          {
            ...DEFAULT_INIT_CONFIGURATION,
            silentMultipleInit: true,
          },
          PUBLIC_API
        )
        expect(displaySpy).toHaveBeenCalledTimes(0)
      })
    })

    describe('if event bridge present', () => {
      it('init should accept empty application id and client token', () => {
        mockEventBridge()
        const hybridInitConfiguration: Omit<RumInitConfiguration, 'applicationId' | 'clientToken'> = {}
        strategy.init(hybridInitConfiguration as RumInitConfiguration, PUBLIC_API)
        expect(display.error).not.toHaveBeenCalled()
      })

      it('should force session sample rate to 100', () => {
        mockEventBridge()
        const invalidConfiguration: Omit<RumInitConfiguration, 'applicationId' | 'clientToken'> = {
          sessionSampleRate: 50,
        }
        strategy.init(invalidConfiguration as RumInitConfiguration, PUBLIC_API)
        expect(strategy.initConfiguration?.sessionSampleRate).toEqual(100)
      })

      it('should default the service to the web application id rather than the bridge placeholder', () => {
        mockEventBridge()
        strategy.init({ ...DEFAULT_INIT_CONFIGURATION, applicationId: 'my-web-app-id' }, PUBLIC_API)
        expect(strategy.initConfiguration?.service).toEqual('my-web-app-id')
      })

      it('should keep the service provided in the init configuration', () => {
        mockEventBridge()
        strategy.init(
          { ...DEFAULT_INIT_CONFIGURATION, applicationId: 'my-web-app-id', service: 'my-service' },
          PUBLIC_API
        )
        expect(strategy.initConfiguration?.service).toEqual('my-service')
      })

      it('should set the default privacy level received from the bridge if the not provided in the init configuration', () => {
        mockEventBridge({ privacyLevel: DefaultPrivacyLevel.ALLOW })
        const hybridInitConfiguration: Omit<RumInitConfiguration, 'applicationId' | 'clientToken'> = {}
        strategy.init(hybridInitConfiguration as RumInitConfiguration, PUBLIC_API)
        expect((strategy.initConfiguration as RumInitConfiguration)?.defaultPrivacyLevel).toEqual(
          DefaultPrivacyLevel.ALLOW
        )
      })

      it('should set the default privacy level from the init configuration if provided', () => {
        mockEventBridge({ privacyLevel: DefaultPrivacyLevel.ALLOW })
        const hybridInitConfiguration: Omit<RumInitConfiguration, 'applicationId' | 'clientToken'> = {
          defaultPrivacyLevel: DefaultPrivacyLevel.MASK,
        }
        strategy.init(hybridInitConfiguration as RumInitConfiguration, PUBLIC_API)
        expect((strategy.initConfiguration as RumInitConfiguration)?.defaultPrivacyLevel).toEqual(
          hybridInitConfiguration.defaultPrivacyLevel
        )
      })

      it('should set the default privacy level to "mask" if not provided in init configuration nor the bridge', () => {
        mockEventBridge({ privacyLevel: undefined })
        const hybridInitConfiguration: Omit<RumInitConfiguration, 'applicationId' | 'clientToken'> = {}
        strategy.init(hybridInitConfiguration as RumInitConfiguration, PUBLIC_API)
        expect((strategy.initConfiguration as RumInitConfiguration)?.defaultPrivacyLevel).toEqual(
          DefaultPrivacyLevel.MASK
        )
      })

      it('should initialize even if session cannot be handled', async () => {
        mockEventBridge()
        vi.spyOn(document, 'cookie', 'get').mockReturnValue('')
        strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
        await collectAsyncCalls(doStartRumSpy, 1)
        expect(doStartRumSpy).toHaveBeenCalled()
      })

      it('should start RUM synchronously', () => {
        mockEventBridge()
        strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
        expect(doStartRumSpy).toHaveBeenCalled()
      })
    })
  })

  it('should not start when session manager initialization fails', async () => {
    const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults({
      startSessionManagerMock: () => Promise.reject(new Error('Session init failed')),
    })
    strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
    await collectAsyncCalls(doStartRumSpy, 0)
    expect(doStartRumSpy).not.toHaveBeenCalled()
  })

  it('forwards the createSessionStore option to the session manager', async () => {
    const createSessionStore = vi.fn<SessionStoreFactory>().mockReturnValue(Promise.resolve(undefined))
    const startSessionManagerSpy = vi.fn().mockImplementation(createStartSessionManagerMock())
    const { strategy } = createPreStartStrategyWithDefaults({
      rumPublicApiOptions: { createSessionStore },
      startSessionManagerMock: startSessionManagerSpy as unknown as typeof startSessionManager,
    })

    strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
    await collectAsyncCalls(startSessionManagerSpy, 1)

    expect(startSessionManagerSpy).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.anything(),
      createSessionStore
    )
  })

  describe('init', () => {
    describe('skipInitIfSyntheticsWillInjectRum option', () => {
      it('when true, ignores init() call if Synthetics will inject its own instance of RUM', () => {
        mockSyntheticsWorkerValues({ injectsRum: true })

        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults({
          rumPublicApiOptions: {
            ignoreInitIfSyntheticsWillInjectRum: true,
          },
        })
        strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)

        expect(doStartRumSpy).not.toHaveBeenCalled()
      })

      it('when undefined, ignores init() call if Synthetics will inject its own instance of RUM', () => {
        mockSyntheticsWorkerValues({ injectsRum: true })

        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
        strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)

        expect(doStartRumSpy).not.toHaveBeenCalled()
      })

      it('when false, does not ignore init() call even if Synthetics will inject its own instance of RUM', async () => {
        mockSyntheticsWorkerValues({ injectsRum: true })

        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults({
          rumPublicApiOptions: {
            ignoreInitIfSyntheticsWillInjectRum: false,
          },
        })
        strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
        await collectAsyncCalls(doStartRumSpy, 1)

        expect(doStartRumSpy).toHaveBeenCalled()
      })
    })

    describe('deflate worker', () => {
      let strategy: Strategy
      let startDeflateWorkerSpy: Mock
      let doStartRumSpy: Mock<DoStartRum>

      beforeEach(() => {
        startDeflateWorkerSpy = vi.fn().mockReturnValue(FAKE_WORKER)
        ;({ strategy, doStartRumSpy } = createPreStartStrategyWithDefaults({
          rumPublicApiOptions: {
            startDeflateWorker: startDeflateWorkerSpy,
            createDeflateEncoder: noop as any,
          },
        }))
      })

      describe('with compressIntakeRequests: false', () => {
        it('does not create a deflate worker', async () => {
          strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
          await collectAsyncCalls(doStartRumSpy, 1)

          expect(startDeflateWorkerSpy).not.toHaveBeenCalled()
          const worker: DeflateWorker | undefined = doStartRumSpy.mock.lastCall![2]
          expect(worker).toBeUndefined()
        })
      })

      describe('with compressIntakeRequests: true', () => {
        it('creates a deflate worker instance', async () => {
          strategy.init(
            {
              ...DEFAULT_INIT_CONFIGURATION,
              compressIntakeRequests: true,
            },
            PUBLIC_API
          )
          await collectAsyncCalls(doStartRumSpy, 1)

          expect(startDeflateWorkerSpy).toHaveBeenCalledTimes(1)
          const worker: DeflateWorker | undefined = doStartRumSpy.mock.lastCall![2]
          expect(worker).toBeDefined()
        })

        it('aborts the initialization if it fails to create a deflate worker', () => {
          startDeflateWorkerSpy.mockReturnValue(undefined)

          strategy.init(
            {
              ...DEFAULT_INIT_CONFIGURATION,
              compressIntakeRequests: true,
            },
            PUBLIC_API
          )

          expect(doStartRumSpy).not.toHaveBeenCalled()
        })

        it('if message bridge is present, does not create a deflate worker instance', async () => {
          mockEventBridge()

          strategy.init(
            {
              ...DEFAULT_INIT_CONFIGURATION,
              compressIntakeRequests: true,
            },
            PUBLIC_API
          )

          await collectAsyncCalls(doStartRumSpy, 1)
          expect(startDeflateWorkerSpy).not.toHaveBeenCalled()
          expect(doStartRumSpy).toHaveBeenCalledTimes(1)
        })
      })
    })

    describe('trackViews mode', () => {
      let clock: Clock | undefined
      let strategy: Strategy
      let doStartRumSpy: Mock<DoStartRum>
      let startViewSpy: Mock<StartRumResult['startView']>
      let addTimingSpy: Mock<StartRumResult['addTiming']>
      let setViewNameSpy: Mock<StartRumResult['setViewName']>

      beforeEach(() => {
        startViewSpy = vi.fn()
        addTimingSpy = vi.fn()
        setViewNameSpy = vi.fn()
        ;({ strategy, doStartRumSpy } = createPreStartStrategyWithDefaults())
        doStartRumSpy.mockReturnValue({
          startView: startViewSpy,
          addTiming: addTimingSpy,
          setViewName: setViewNameSpy,
        } as unknown as StartRumResult)
      })

      describe('when auto', () => {
        it('should start rum at init', async () => {
          strategy.init(AUTO_CONFIGURATION, PUBLIC_API)
          await collectAsyncCalls(doStartRumSpy, 1)

          expect(doStartRumSpy).toHaveBeenCalled()
        })

        it('before init startView should be handled after init', async () => {
          clock = mockClock()

          clock.tick(10)
          strategy.startView({ name: 'foo' })

          expect(startViewSpy).not.toHaveBeenCalled()

          clock.tick(20)
          strategy.init(AUTO_CONFIGURATION, PUBLIC_API)
          await collectAsyncCalls(doStartRumSpy, 1)
          await collectAsyncCalls(startViewSpy, 1)

          expect(startViewSpy).toHaveBeenCalled()
          expect(startViewSpy.mock.calls[0][0]).toEqual({ name: 'foo' })
          expect(startViewSpy.mock.calls[0][1]).toEqual({
            relative: clock.relative(10),
            timeStamp: clock.timeStamp(10),
          })
        })
      })

      describe('when views are tracked manually', () => {
        it('should not start rum at init', () => {
          strategy.init(MANUAL_CONFIGURATION, PUBLIC_API)

          expect(doStartRumSpy).not.toHaveBeenCalled()
        })

        it('calling startView then init should start rum', async () => {
          strategy.startView({ name: 'foo' })
          expect(doStartRumSpy).not.toHaveBeenCalled()
          expect(startViewSpy).not.toHaveBeenCalled()

          strategy.init(MANUAL_CONFIGURATION, PUBLIC_API)
          await collectAsyncCalls(doStartRumSpy, 1)
          expect(doStartRumSpy).toHaveBeenCalled()
          const initialViewOptions: ViewOptions | undefined = doStartRumSpy.mock.calls[0][3]
          expect(initialViewOptions).toEqual({ name: 'foo' })
          expect(startViewSpy).not.toHaveBeenCalled()
        })

        it('calling startView then init does not start rum if tracking consent is not granted', () => {
          strategy.startView({ name: 'foo' })
          strategy.init(
            {
              ...MANUAL_CONFIGURATION,
              trackingConsent: TrackingConsent.NOT_GRANTED,
            },
            PUBLIC_API
          )
          expect(doStartRumSpy).not.toHaveBeenCalled()
        })

        it('calling startView twice before init should start rum and create a new view', async () => {
          clock = mockClock()
          clock.tick(10)
          strategy.startView({ name: 'foo' })

          clock.tick(10)
          strategy.startView({ name: 'bar' })

          clock.tick(10)
          strategy.init(MANUAL_CONFIGURATION, PUBLIC_API)
          await collectAsyncCalls(doStartRumSpy, 1)
          await collectAsyncCalls(startViewSpy, 1)

          expect(doStartRumSpy).toHaveBeenCalled()
          const initialViewOptions: ViewOptions | undefined = doStartRumSpy.mock.calls[0][3]
          expect(initialViewOptions).toEqual({ name: 'foo' })
          expect(startViewSpy).toHaveBeenCalledExactlyOnceWith({ name: 'bar' }, relativeToClocks(clock.relative(20)))
        })

        it('calling init then startView should start rum', async () => {
          strategy.init(MANUAL_CONFIGURATION, PUBLIC_API)
          expect(doStartRumSpy).not.toHaveBeenCalled()
          expect(startViewSpy).not.toHaveBeenCalled()

          strategy.startView({ name: 'foo' })
          await collectAsyncCalls(doStartRumSpy, 1)
          expect(doStartRumSpy).toHaveBeenCalled()
          const initialViewOptions: ViewOptions | undefined = doStartRumSpy.mock.calls[0][3]
          expect(initialViewOptions).toEqual({ name: 'foo' })
          expect(startViewSpy).not.toHaveBeenCalled()
        })

        it('API calls should be handled in order', async () => {
          clock = mockClock()

          clock.tick(10)
          strategy.addTiming('first')

          clock.tick(10)
          strategy.startView({ name: 'foo' })

          clock.tick(10)
          strategy.addTiming('second')

          clock.tick(10)
          strategy.init(MANUAL_CONFIGURATION, PUBLIC_API)
          await collectAsyncCalls(doStartRumSpy, 1)
          await collectAsyncCalls(addTimingSpy, 2)

          expect(addTimingSpy).toHaveBeenCalledTimes(2)

          expect(addTimingSpy.mock.calls[0][0]).toEqual('first')
          expect(addTimingSpy.mock.calls[0][1]).toEqual(toTimeStamp(clock.relative(10)))

          expect(addTimingSpy.mock.calls[1][0]).toEqual('second')
          expect(addTimingSpy.mock.calls[1][1]).toEqual(toTimeStamp(clock.relative(30)))
        })
      })
    })

    describe('remote configuration sync loading', () => {
      let interceptor: ReturnType<typeof interceptRequests>

      beforeEach(() => {
        interceptor = interceptRequests()
      })

      it('should start with the remote configuration when a remoteConfigurationId is provided', async () => {
        interceptor.withFetch(() =>
          Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ rum: { sessionSampleRate: 50 } }),
          })
        )
        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
        strategy.init(
          {
            ...DEFAULT_INIT_CONFIGURATION,
            remoteConfigurationId: '123',
          },
          PUBLIC_API
        )
        await collectAsyncCalls(doStartRumSpy, 1)
        expect(doStartRumSpy.mock.lastCall![0].sessionSampleRate).toEqual(50)
      })

      it('should start with the remote configuration when remoteConfiguration.sync is true', async () => {
        interceptor.withFetch(() =>
          Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ rum: { sessionSampleRate: 50 } }),
          })
        )
        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
        strategy.init(
          {
            ...DEFAULT_INIT_CONFIGURATION,
            remoteConfiguration: { id: '123', sync: true },
          },
          PUBLIC_API
        )
        await collectAsyncCalls(doStartRumSpy, 1)
        expect(doStartRumSpy.mock.lastCall![0].sessionSampleRate).toEqual(50)
      })
    })

    describe('remote configuration async loading', () => {
      const REMOTE_CONFIGURATION_ID = '123'
      let interceptor: ReturnType<typeof interceptRequests>

      beforeEach(() => {
        localStorage.clear()

        interceptor = interceptRequests()
        interceptor.withFetch(() =>
          Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ rum: { sessionSampleRate: 50 } }),
          })
        )

        registerCleanupTask(() => {
          localStorage.clear()
        })
      })

      it('should start synchronously with init configuration on cache miss', async () => {
        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

        strategy.init(
          {
            ...DEFAULT_INIT_CONFIGURATION,
            remoteConfiguration: { id: REMOTE_CONFIGURATION_ID },
            sessionSampleRate: 25,
          },
          PUBLIC_API
        )

        await collectAsyncCalls(doStartRumSpy, 1)
        expect(doStartRumSpy.mock.lastCall![0].sessionSampleRate).toBe(25)
      })

      it('should trigger a background fetch to the remote configuration endpoint', async () => {
        const { strategy } = createPreStartStrategyWithDefaults()

        strategy.init(
          {
            ...DEFAULT_INIT_CONFIGURATION,
            remoteConfiguration: { id: REMOTE_CONFIGURATION_ID },
          },
          PUBLIC_API
        )

        await interceptor.waitForAllFetchCalls()
        expect(interceptor.requests.some((r) => r.url.includes(REMOTE_CONFIGURATION_ID))).toBe(true)
      })

      describe('with required: true', () => {
        const CACHE_KEY = `dd_rc_${REMOTE_CONFIGURATION_ID}`

        it('should not start the SDK on cache miss', async () => {
          const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

          strategy.init(
            {
              ...DEFAULT_INIT_CONFIGURATION,
              remoteConfiguration: { id: REMOTE_CONFIGURATION_ID, required: true },
            },
            PUBLIC_API
          )

          await interceptor.waitForAllFetchCalls()
          expect(doStartRumSpy).not.toHaveBeenCalled()
        })

        it('should still trigger a background fetch on cache miss', async () => {
          const { strategy } = createPreStartStrategyWithDefaults()

          strategy.init(
            {
              ...DEFAULT_INIT_CONFIGURATION,
              remoteConfiguration: { id: REMOTE_CONFIGURATION_ID, required: true },
            },
            PUBLIC_API
          )

          await interceptor.waitForAllFetchCalls()
          expect(interceptor.requests.some((r) => r.url.includes(REMOTE_CONFIGURATION_ID))).toBe(true)
        })

        it('should start the SDK with the cached configuration on cache hit', async () => {
          localStorage.setItem(
            CACHE_KEY,
            JSON.stringify({
              version: 3,
              config: { rum: { sessionSampleRate: 75 } },
              metadata: { lastSynced: 1000, syncId: 'sync-id' },
            })
          )
          const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

          strategy.init(
            {
              ...DEFAULT_INIT_CONFIGURATION,
              remoteConfiguration: { id: REMOTE_CONFIGURATION_ID, required: true },
            },
            PUBLIC_API
          )

          await collectAsyncCalls(doStartRumSpy, 1)
          expect(doStartRumSpy.mock.lastCall![0].sessionSampleRate).toBe(75)
        })

        it('should not start the SDK on cache error', async () => {
          localStorage.setItem(CACHE_KEY, 'not-json')
          const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

          strategy.init(
            {
              ...DEFAULT_INIT_CONFIGURATION,
              remoteConfiguration: { id: REMOTE_CONFIGURATION_ID, required: true },
            },
            PUBLIC_API
          )

          await interceptor.waitForAllFetchCalls()
          expect(doStartRumSpy).not.toHaveBeenCalled()
        })
      })
    })

    describe('plugins', () => {
      it('tells plugins whether tracking consent is granted, including when it was set before init()', () => {
        const plugin = { name: 'a', onInit: vi.fn() }
        const trackingConsentState = createTrackingConsentState()
        const { strategy } = createPreStartStrategyWithDefaults({ trackingConsentState })

        trackingConsentState.update(TrackingConsent.NOT_GRANTED)
        strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
        const { isTrackingConsentGranted } = plugin.onInit.mock.lastCall![0] as RumPluginOnInitOptions
        expect(isTrackingConsentGranted()).toBe(false)

        trackingConsentState.update(TrackingConsent.GRANTED)
        expect(isTrackingConsentGranted()).toBe(true)
      })

      it('calls the onInit method on provided plugins', () => {
        const plugin = { name: 'a', onInit: vi.fn() }
        const { strategy } = createPreStartStrategyWithDefaults()
        const initConfiguration: RumInitConfiguration = { ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }
        strategy.init(initConfiguration, PUBLIC_API)

        expect(plugin.onInit).toHaveBeenCalledWith(
          expect.objectContaining({
            initConfiguration,
            publicApi: PUBLIC_API,
            registerAssembleEventHook: expect.any(Function),
            registerEventCollectedHook: expect.any(Function),
            addTelemetryDebug,
            addTelemetryError: expect.any(Function),
          })
        )
      })

      it('buffers telemetry sent during onInit until telemetry starts', async () => {
        const bridge = mockEventBridge()
        const sendSpy = vi.spyOn(bridge, 'send')
        const plugin: RumPlugin = {
          name: 'a',
          onInit: ({ addTelemetryDebug, addTelemetryError }) => {
            addTelemetryDebug('plugin debug', { foo: 'bar' })
            addTelemetryError(new Error('plugin error'), { foo: 'baz' })
          },
        }
        const { strategy, doStartRumSpy, startTelemetrySpy } = createPreStartStrategyWithDefaults()
        startTelemetrySpy.mockImplementation((...args) => {
          const telemetry = startTelemetry(...args)
          registerCleanupTask(() => telemetry.stop())
          return telemetry
        })

        strategy.init(
          { ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin], trackViewsManually: true, telemetrySampleRate: 100 },
          PUBLIC_API
        )

        expect(doStartRumSpy).not.toHaveBeenCalled()
        expect(sendSpy).not.toHaveBeenCalled()

        await collectAsyncCalls(sendSpy, 2)

        expect(sendSpy).toHaveBeenCalledWith(expect.stringMatching('plugin debug'))
        expect(sendSpy).toHaveBeenCalledWith(expect.stringMatching('plugin error'))
      })

      it('plugins can edit the init configuration prior to validation', async () => {
        const plugin: RumPlugin = {
          name: 'a',
          onInit: ({ initConfiguration }) => {
            initConfiguration.clientToken = 'client-token'
            initConfiguration.applicationId = 'application-id'
          },
        }
        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
        strategy.init(
          {
            plugins: [plugin],
          } as RumInitConfiguration,
          PUBLIC_API
        )
        await collectAsyncCalls(doStartRumSpy, 1)

        expect(doStartRumSpy).toHaveBeenCalled()
        expect(doStartRumSpy.mock.lastCall![0].applicationId).toBe('application-id')
      })

      it('does not start RUM, synchronously, when a plugin synchronously returns false', () => {
        const plugin: RumPlugin = { name: 'a', onInit: () => false }
        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

        strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)

        expect(doStartRumSpy).not.toHaveBeenCalled()
      })

      it('starts RUM once a plugin resolves its onInit promise to void', async () => {
        const plugin: RumPlugin = { name: 'a', onInit: () => Promise.resolve() }
        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

        strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
        await collectAsyncCalls(doStartRumSpy, 1)

        expect(doStartRumSpy).toHaveBeenCalled()
      })

      it('does not start RUM when a plugin resolves its onInit promise to false', async () => {
        const plugin: RumPlugin = { name: 'a', onInit: () => Promise.resolve(false) }
        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

        strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
        await new Promise((resolve) => setTimeout(resolve))

        expect(doStartRumSpy).not.toHaveBeenCalled()
      })

      it('does not start RUM and does not throw when a plugin onInit promise rejects', async () => {
        const plugin: RumPlugin = { name: 'a', onInit: () => Promise.reject(new Error('boom')) }
        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

        strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
        await new Promise((resolve) => setTimeout(resolve))

        expect(doStartRumSpy).not.toHaveBeenCalled()
      })
    })
  })

  describe('addPlugin', () => {
    it('calls onInit with the options given to the init plugins', () => {
      const initPlugin = { name: 'init', onInit: vi.fn() }
      const addedPlugin = { name: 'added', onInit: vi.fn() }
      const { strategy } = createPreStartStrategyWithDefaults()

      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [initPlugin] }, PUBLIC_API)
      strategy.addPlugin(addedPlugin)

      expect(addedPlugin.onInit).toHaveBeenCalledExactlyOnceWith(initPlugin.onInit.mock.lastCall![0])
    })

    it('waits for init() when the plugin is added before it', () => {
      const plugin = { name: 'a', onInit: vi.fn() }
      const { strategy } = createPreStartStrategyWithDefaults()

      strategy.addPlugin(plugin)
      expect(plugin.onInit).not.toHaveBeenCalled()

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      expect(plugin.onInit).toHaveBeenCalledTimes(1)
    })

    it('does not let the plugin abort the initialization', async () => {
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

      strategy.addPlugin({ name: 'a', onInit: () => false })
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(doStartRumSpy, 1)

      expect(doStartRumSpy).toHaveBeenCalled()
    })

    it('does not call onRumStart when the onInit of an added plugin returns false', async () => {
      const syncPlugin = { name: 'a', onInit: () => false as const, onRumStart: vi.fn() }
      const asyncPlugin = { name: 'b', onInit: () => Promise.resolve(false as const), onRumStart: vi.fn() }
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockReturnValue({} as StartRumResult)

      strategy.addPlugin(syncPlugin)
      strategy.addPlugin(asyncPlugin)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(doStartRumSpy, 1)
      await new Promise((resolve) => setTimeout(resolve))

      expect(syncPlugin.onRumStart).not.toHaveBeenCalled()
      expect(asyncPlugin.onRumStart).not.toHaveBeenCalled()
    })

    it('starts a plugin added before an aborted init() at the next init()', () => {
      const plugin = { name: 'a', onInit: vi.fn() }
      const { strategy } = createPreStartStrategyWithDefaults()

      strategy.addPlugin(plugin)
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [{ name: 'init', onInit: () => false }] }, PUBLIC_API)
      expect(plugin.onInit).not.toHaveBeenCalled()

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      expect(plugin.onInit).toHaveBeenCalledTimes(1)
    })

    it('starts a plugin added before an init() with an invalid configuration at the next init()', () => {
      vi.spyOn(display, 'error').mockReturnValue(undefined)
      const plugin = { name: 'a', onInit: vi.fn() }
      const { strategy } = createPreStartStrategyWithDefaults()

      strategy.addPlugin(plugin)
      strategy.init(INVALID_INIT_CONFIGURATION, PUBLIC_API)
      expect(plugin.onInit).not.toHaveBeenCalled()

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      expect(plugin.onInit).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ initConfiguration: DEFAULT_INIT_CONFIGURATION })
      )
    })

    it('starts a plugin added while the init() plugins run once they let init() continue', async () => {
      let resolveInitPlugin!: () => void
      const plugin = { name: 'a', onInit: vi.fn() }
      const { strategy } = createPreStartStrategyWithDefaults()

      strategy.init(
        {
          ...DEFAULT_INIT_CONFIGURATION,
          plugins: [
            {
              name: 'init',
              onInit: () =>
                new Promise<void>((resolve) => {
                  resolveInitPlugin = resolve
                }),
            },
          ],
        },
        PUBLIC_API
      )
      strategy.addPlugin(plugin)
      expect(plugin.onInit).not.toHaveBeenCalled()

      resolveInitPlugin()
      await collectAsyncCalls(plugin.onInit, 1)
    })

    it('starts RUM, without calling onRumStart, when the onInit of a plugin added before init() fails', async () => {
      const throwingPlugin = {
        name: 'a',
        onInit: () => {
          throw new Error('boom')
        },
        onRumStart: vi.fn(),
      }
      const rejectingPlugin = {
        name: 'b',
        onInit: () => Promise.reject(new Error('boom')),
        onRumStart: vi.fn(),
      }
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockReturnValue({} as StartRumResult)

      strategy.addPlugin(throwingPlugin)
      strategy.addPlugin(rejectingPlugin)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(doStartRumSpy, 1)
      await new Promise((resolve) => setTimeout(resolve))

      expect(throwingPlugin.onRumStart).not.toHaveBeenCalled()
      expect(rejectingPlugin.onRumStart).not.toHaveBeenCalled()
    })

    it('waits for the asynchronous onInit of a plugin added before init() to start RUM', async () => {
      let resolveOnInit!: () => void
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

      strategy.addPlugin({
        name: 'a',
        onInit: () =>
          new Promise<void>((resolve) => {
            resolveOnInit = resolve
          }),
      })
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await new Promise((resolve) => setTimeout(resolve))
      expect(doStartRumSpy).not.toHaveBeenCalled()

      resolveOnInit()
      await collectAsyncCalls(doStartRumSpy, 1)
    })

    it('calls onRumStart once an asynchronous onInit has resolved', async () => {
      let resolveOnInit!: () => void
      const plugin = {
        name: 'a',
        onInit: () =>
          new Promise<void>((resolve) => {
            resolveOnInit = resolve
          }),
        onRumStart: vi.fn(),
      }
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockReturnValue({ sessionManager: createSessionManagerMock() } as unknown as StartRumResult)

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      strategy.addPlugin(plugin)
      await collectAsyncCalls(doStartRumSpy, 1)
      await new Promise((resolve) => setTimeout(resolve))
      expect(plugin.onRumStart).not.toHaveBeenCalled()

      resolveOnInit()
      await collectAsyncCalls(plugin.onRumStart, 1)
    })

    it('calls onRumStart even when the API calls made before RUM starts overflow their buffer', async () => {
      const plugin = { name: 'a', onRumStart: vi.fn() }
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockReturnValue({
        addTiming: noop,
        sessionManager: createSessionManagerMock(),
      } as unknown as StartRumResult)

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      strategy.addPlugin(plugin)
      for (let i = 0; i < 600; i += 1) {
        strategy.addTiming('timing')
      }
      await collectAsyncCalls(doStartRumSpy, 1)

      expect(plugin.onRumStart).toHaveBeenCalledTimes(1)
    })

    it('calls onRumStart once RUM starts', async () => {
      const plugin = { name: 'a', onRumStart: vi.fn() }
      const startRumResult = {
        addEvent: noop,
        addError: noop,
        startBatch: noop,
        sessionManager: createSessionManagerMock(),
      } as unknown as StartRumResult
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockReturnValue(startRumResult)

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      strategy.addPlugin(plugin)
      expect(plugin.onRumStart).not.toHaveBeenCalled()

      await collectAsyncCalls(plugin.onRumStart, 1)
      expect(doStartRumSpy).toHaveBeenCalled()
      expect(plugin.onRumStart).toHaveBeenCalledExactlyOnceWith({
        addEvent: startRumResult.addEvent,
        addError: startRumResult.addError,
        startBatch: startRumResult.startBatch,
        sessionManager: {
          findSession: startRumResult.sessionManager.findSession,
          findTrackedSession: startRumResult.sessionManager.findTrackedSession,
        },
      })
    })

    it('starts the plugin when RUM has already started', async () => {
      const plugin = { name: 'a', onInit: vi.fn(), onRumStart: vi.fn() }
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockReturnValue({ sessionManager: createSessionManagerMock() } as unknown as StartRumResult)

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(doStartRumSpy, 1)
      strategy.addPlugin(plugin)

      expect(plugin.onInit).toHaveBeenCalledTimes(1)
      await collectAsyncCalls(plugin.onRumStart, 1)
    })

    it('registers assemble hooks on the hooks RUM uses', async () => {
      const assembleCallback = vi.fn()
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockReturnValue({} as StartRumResult)

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(doStartRumSpy, 1)
      strategy.addPlugin({
        name: 'a',
        onInit: ({ registerAssembleEventHook }) => {
          registerAssembleEventHook(assembleCallback)
        },
      })

      const hooks = doStartRumSpy.mock.lastCall![5]
      hooks.assembleEvent.trigger({ eventType: 'error' } as AssembleHookParams)
      expect(assembleCallback).toHaveBeenCalledTimes(1)
    })

    it('ignores a plugin with the name of a plugin already added', () => {
      const displayWarnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
      const plugin = { name: 'a', onInit: vi.fn() }
      const duplicatePlugin = { name: 'a', onInit: vi.fn() }
      const { strategy } = createPreStartStrategyWithDefaults()

      strategy.addPlugin(plugin)
      strategy.addPlugin(duplicatePlugin)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)

      expect(plugin.onInit).toHaveBeenCalledTimes(1)
      expect(duplicatePlugin.onInit).not.toHaveBeenCalled()
      expect(displayWarnSpy).toHaveBeenCalledExactlyOnceWith('The "a" plugin is already added, so it\'s ignored.')
    })

    it('ignores a plugin added before init() with the name of a plugin passed to init()', () => {
      const displayWarnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
      const initPlugin = { name: 'a', onInit: vi.fn() }
      const addedPlugin = { name: 'a', onInit: vi.fn() }
      const { strategy } = createPreStartStrategyWithDefaults()

      strategy.addPlugin(addedPlugin)
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [initPlugin] }, PUBLIC_API)

      expect(initPlugin.onInit).toHaveBeenCalledTimes(1)
      expect(addedPlugin.onInit).not.toHaveBeenCalled()
      expect(displayWarnSpy).toHaveBeenCalledTimes(1)
    })

    it('ignores a plugin added after init() with the name of a plugin passed to init()', () => {
      const displayWarnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
      const initPlugin = { name: 'a', onInit: vi.fn() }
      const addedPlugin = { name: 'a', onInit: vi.fn() }
      const { strategy } = createPreStartStrategyWithDefaults()

      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [initPlugin] }, PUBLIC_API)
      strategy.addPlugin(addedPlugin)

      expect(initPlugin.onInit).toHaveBeenCalledTimes(1)
      expect(addedPlugin.onInit).not.toHaveBeenCalled()
      expect(displayWarnSpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('getInternalContext', () => {
    it('returns undefined', () => {
      const { strategy } = createPreStartStrategyWithDefaults()
      expect(strategy.getInternalContext()).toBe(undefined)
    })
  })

  describe('getViewContext', () => {
    it('returns empty object', () => {
      const { strategy } = createPreStartStrategyWithDefaults()
      expect(strategy.getViewContext()).toEqual({})
    })
  })

  describe('stopSession', () => {
    it('does not buffer the call before starting RUM', () => {
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      const stopSessionSpy = vi.fn()
      doStartRumSpy.mockReturnValue({ stopSession: stopSessionSpy } as unknown as StartRumResult)

      strategy.stopSession()
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      expect(stopSessionSpy).not.toHaveBeenCalled()
    })
  })

  describe('initConfiguration', () => {
    let initConfiguration: RumInitConfiguration
    let interceptor: ReturnType<typeof interceptRequests>

    beforeEach(() => {
      localStorage.clear()

      interceptor = interceptRequests()
      initConfiguration = { ...DEFAULT_INIT_CONFIGURATION, service: 'my-service', version: '1.4.2', env: 'dev' }

      registerCleanupTask(() => {
        localStorage.clear()
      })
    })

    it('is undefined before init', () => {
      const { strategy } = createPreStartStrategyWithDefaults()
      expect(strategy.initConfiguration).toBe(undefined)
    })

    it('returns the user configuration after init', () => {
      const { strategy } = createPreStartStrategyWithDefaults()
      strategy.init(initConfiguration, PUBLIC_API)

      expect(strategy.initConfiguration).toEqual(initConfiguration)
    })

    it('returns the user configuration even if skipInitIfSyntheticsWillInjectRum is true', () => {
      mockSyntheticsWorkerValues({ injectsRum: true })

      const { strategy } = createPreStartStrategyWithDefaults({
        rumPublicApiOptions: {
          ignoreInitIfSyntheticsWillInjectRum: true,
        },
      })
      strategy.init(initConfiguration, PUBLIC_API)

      expect(strategy.initConfiguration).toEqual(initConfiguration)
    })

    it('returns the initConfiguration with the remote configuration when a remoteConfigurationId is provided (sync loading)', () =>
      new Promise<void>((done) => {
        interceptor.withFetch(() =>
          Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ rum: { sessionSampleRate: 50 } }),
          })
        )
        const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
        doStartRumSpy.mockImplementation(() => {
          expect(strategy.initConfiguration?.sessionSampleRate).toEqual(50)
          done()
          return {} as StartRumResult
        })
        strategy.init(
          {
            ...DEFAULT_INIT_CONFIGURATION,
            remoteConfigurationId: '123',
          },
          PUBLIC_API
        )
      }))

    it('exposes the user configuration when remoteConfiguration.id is provided (async loading, cache miss)', () => {
      interceptor.withFetch(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ rum: { sessionSampleRate: 50 } }),
        })
      )

      const { strategy } = createPreStartStrategyWithDefaults()
      const userInitConfiguration: RumInitConfiguration = {
        ...DEFAULT_INIT_CONFIGURATION,
        remoteConfiguration: { id: '123' },
      }
      strategy.init(userInitConfiguration, PUBLIC_API)

      expect(strategy.initConfiguration).toEqual(userInitConfiguration)
    })
  })

  describe('buffers API calls before starting RUM', () => {
    let strategy: Strategy
    let doStartRumSpy: Mock<DoStartRum>

    beforeEach(() => {
      ;({ strategy, doStartRumSpy } = createPreStartStrategyWithDefaults())
    })

    it('addAction', async () => {
      const addActionSpy = vi.fn()
      doStartRumSpy.mockReturnValue({ addAction: addActionSpy } as unknown as StartRumResult)

      const manualAction: Omit<ManualAction, 'id' | 'duration' | 'counts' | 'frustrationTypes'> = {
        name: 'foo',
        type: ActionType.CUSTOM,
        startClocks: clocksNow(),
      }
      strategy.addAction(manualAction)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(addActionSpy, 1)
      expect(addActionSpy).toHaveBeenCalledExactlyOnceWith(manualAction)
    })

    it('addError', async () => {
      const addErrorSpy = vi.fn()
      doStartRumSpy.mockReturnValue({ addError: addErrorSpy } as unknown as StartRumResult)

      const error = {
        error: new Error('foo'),
        handlingStack: '',
        context: {},
        resource: { url: '/api/save', method: 'POST', statusCode: 503 },
        startClocks: clocksNow(),
      }
      strategy.addError(error)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(addErrorSpy, 1)
      expect(addErrorSpy).toHaveBeenCalledExactlyOnceWith(error)
    })

    it('startView', async () => {
      const startViewSpy = vi.fn()
      doStartRumSpy.mockReturnValue({ startView: startViewSpy } as unknown as StartRumResult)

      const options = { name: 'foo' }
      const clockState = clocksNow()
      strategy.startView(options, clockState)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(startViewSpy, 1)
      expect(startViewSpy).toHaveBeenCalledExactlyOnceWith(options, clockState)
    })

    it('addTiming', async () => {
      const addTimingSpy = vi.fn()
      doStartRumSpy.mockReturnValue({ addTiming: addTimingSpy } as unknown as StartRumResult)

      const name = 'foo'
      const time = 123 as TimeStamp
      strategy.addTiming(name, time)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(addTimingSpy, 1)
      expect(addTimingSpy).toHaveBeenCalledExactlyOnceWith(name, time)
    })

    it('setLoadingTime', async () => {
      const setLoadingTimeSpy = vi.fn()
      doStartRumSpy.mockReturnValue({ setLoadingTime: setLoadingTimeSpy } as unknown as StartRumResult)

      const timestamp = 123 as TimeStamp
      strategy.setLoadingTime(timestamp)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(setLoadingTimeSpy, 1)
      expect(setLoadingTimeSpy).toHaveBeenCalledExactlyOnceWith(timestamp)
    })

    it('setLoadingTime should preserve call timestamp', async () => {
      const clock = mockClock()
      const setLoadingTimeSpy = vi.fn()
      doStartRumSpy.mockReturnValue({ setLoadingTime: setLoadingTimeSpy } as unknown as StartRumResult)

      clock.tick(10)
      strategy.setLoadingTime(clock.timeStamp(10))

      clock.tick(20)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(setLoadingTimeSpy, 1)

      expect(setLoadingTimeSpy).toHaveBeenCalledExactlyOnceWith(expect.any(Number))
      // Verify the timestamp was captured at call time (tick 10), not at drain time (tick 30)
      const capturedTimestamp = setLoadingTimeSpy.mock.calls[0][0] as number
      expect(capturedTimestamp).toBe(clock.timeStamp(10))
    })

    it('setViewContext', async () => {
      const setViewContextSpy = vi.fn()
      doStartRumSpy.mockReturnValue({ setViewContext: setViewContextSpy } as unknown as StartRumResult)

      strategy.setViewContext({ foo: 'bar' })
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(setViewContextSpy, 1)
      expect(setViewContextSpy).toHaveBeenCalledExactlyOnceWith({ foo: 'bar' })
    })

    it('setViewContextProperty', async () => {
      const setViewContextPropertySpy = vi.fn()
      doStartRumSpy.mockReturnValue({ setViewContextProperty: setViewContextPropertySpy } as unknown as StartRumResult)

      strategy.setViewContextProperty('foo', 'bar')
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(setViewContextPropertySpy, 1)
      expect(setViewContextPropertySpy).toHaveBeenCalledExactlyOnceWith('foo', 'bar')
    })

    it('setViewName', async () => {
      const setViewNameSpy = vi.fn()
      doStartRumSpy.mockReturnValue({ setViewName: setViewNameSpy } as unknown as StartRumResult)

      const name = 'foo'
      strategy.setViewName(name)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(setViewNameSpy, 1)
      expect(setViewNameSpy).toHaveBeenCalledExactlyOnceWith(name)
    })

    it('addFeatureFlagEvaluation', async () => {
      const addFeatureFlagEvaluationSpy = vi.fn()
      doStartRumSpy.mockReturnValue({
        addFeatureFlagEvaluation: addFeatureFlagEvaluationSpy,
      } as unknown as StartRumResult)

      const key = 'foo'
      const value = 'bar'
      strategy.addFeatureFlagEvaluation(key, value)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(addFeatureFlagEvaluationSpy, 1)
      expect(addFeatureFlagEvaluationSpy).toHaveBeenCalledExactlyOnceWith(key, value)
    })

    it('startDurationVital', async () => {
      const startDurationVitalSpy = vi.fn()
      const stopDurationVitalSpy = vi.fn()
      doStartRumSpy.mockReturnValue({
        startDurationVital: startDurationVitalSpy,
        stopDurationVital: stopDurationVitalSpy,
      } as unknown as StartRumResult)

      strategy.startDurationVital('timing')
      strategy.stopDurationVital('timing')

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(stopDurationVitalSpy, 1)
      expect(startDurationVitalSpy).toHaveBeenCalledWith('timing', undefined, expect.any(Object))
      expect(stopDurationVitalSpy).toHaveBeenCalledWith('timing', undefined, expect.any(Object))
    })

    it('addDurationVital', async () => {
      const addDurationVitalSpy = vi.fn()
      doStartRumSpy.mockReturnValue({
        addDurationVital: addDurationVitalSpy,
      } as unknown as StartRumResult)

      const vitalAdd = {
        id: 'id',
        name: 'timing',
        type: VitalType.DURATION,
        startClocks: clocksNow(),
        duration: 100 as Duration,
      }
      strategy.addDurationVital(vitalAdd)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(addDurationVitalSpy, 1)
      expect(addDurationVitalSpy).toHaveBeenCalledExactlyOnceWith(vitalAdd)
    })

    it('addOperationStepVital', async () => {
      const addOperationStepVitalSpy = vi.fn()
      doStartRumSpy.mockReturnValue({
        addOperationStepVital: addOperationStepVitalSpy,
      } as unknown as StartRumResult)

      strategy.addOperationStepVital('foo', 'start')
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(addOperationStepVitalSpy, 1)
      expect(addOperationStepVitalSpy).toHaveBeenCalledExactlyOnceWith(
        'foo',
        'start',
        undefined,
        undefined,
        expect.objectContaining({ relative: expect.any(Number), timeStamp: expect.any(Number) })
      )
    })

    it('addOperationStepVital should preserve call timestamps of start and end steps', async () => {
      const clock = mockClock()
      const addOperationStepVitalSpy = vi.fn()
      doStartRumSpy.mockReturnValue({
        addOperationStepVital: addOperationStepVitalSpy,
      } as unknown as StartRumResult)

      clock.tick(10)
      strategy.addOperationStepVital('foo', 'start')
      clock.tick(10)
      strategy.addOperationStepVital('foo', 'end')
      clock.tick(10)
      strategy.addOperationStepVital('bar', 'end', undefined, 'error')

      clock.tick(20)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(addOperationStepVitalSpy, 3)

      expect(addOperationStepVitalSpy.mock.calls[0]).toEqual([
        'foo',
        'start',
        undefined,
        undefined,
        { relative: clock.relative(10), timeStamp: clock.timeStamp(10) },
      ])
      expect(addOperationStepVitalSpy.mock.calls[1]).toEqual([
        'foo',
        'end',
        undefined,
        undefined,
        { relative: clock.relative(20), timeStamp: clock.timeStamp(20) },
      ])
      expect(addOperationStepVitalSpy.mock.calls[2]).toEqual([
        'bar',
        'end',
        undefined,
        'error',
        { relative: clock.relative(30), timeStamp: clock.timeStamp(30) },
      ])
    })

    it('startAction / stopAction', async () => {
      const startActionSpy = vi.fn()
      const stopActionSpy = vi.fn()
      doStartRumSpy.mockReturnValue({
        startAction: startActionSpy,
        stopAction: stopActionSpy,
      } as unknown as StartRumResult)

      strategy.startAction('user_login', { type: ActionType.CUSTOM })
      strategy.stopAction('user_login')

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(startActionSpy, 1)

      expect(startActionSpy).toHaveBeenCalledWith(
        'user_login',
        expect.objectContaining({
          type: ActionType.CUSTOM,
        }),
        expect.objectContaining({
          relative: expect.any(Number),
          timeStamp: expect.any(Number),
        })
      )
      expect(stopActionSpy).toHaveBeenCalledWith(
        'user_login',
        undefined,
        expect.objectContaining({
          relative: expect.any(Number),
          timeStamp: expect.any(Number),
        })
      )
    })
  })

  describe('plugin call queues', () => {
    const MANUAL_ACTION: Omit<ManualAction, 'id' | 'duration' | 'counts' | 'frustrationTypes'> = {
      name: 'foo',
      type: ActionType.CUSTOM,
      startClocks: clocksNow(),
    }
    let queue: BufferedObservable<() => void>
    let plugin: RumPlugin

    beforeEach(() => {
      queue = new BufferedObservable<() => void>(500)
      plugin = { name: 'a', onInit: ({ registerCallQueue }) => registerCallQueue(queue) }
    })

    it('runs plugin calls after the API calls made before start', async () => {
      const addActionSpy = vi.fn()
      const pluginCallSpy = vi.fn()
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockReturnValue({ addAction: addActionSpy } as unknown as StartRumResult)

      queue.notify(pluginCallSpy)
      strategy.addAction(MANUAL_ACTION)
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      await collectAsyncCalls(pluginCallSpy, 1)

      expect(addActionSpy.mock.invocationCallOrder[addActionSpy.mock.invocationCallOrder.length - 1]).toBeLessThan(
        pluginCallSpy.mock.invocationCallOrder[0]
      )
    })

    it('does not run plugin calls before RUM starts', async () => {
      const pluginCallSpy = vi.fn()
      const { strategy } = createPreStartStrategyWithDefaults()

      queue.notify(pluginCallSpy)
      strategy.init(
        { ...DEFAULT_INIT_CONFIGURATION, trackingConsent: TrackingConsent.NOT_GRANTED, plugins: [plugin] },
        PUBLIC_API
      )
      await new Promise((resolve) => setTimeout(resolve))

      expect(pluginCallSpy).not.toHaveBeenCalled()
    })

    it('runs plugin calls made after RUM has started right away', async () => {
      const pluginCallSpy = vi.fn()
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      await collectAsyncCalls(doStartRumSpy, 1)
      await new Promise((resolve) => setTimeout(resolve))
      queue.notify(pluginCallSpy)

      expect(pluginCallSpy).toHaveBeenCalledTimes(1)
    })

    it('runs a plugin call made while RUM starts after the calls queued before it', async () => {
      const queuedCallSpy = vi.fn()
      const startCallSpy = vi.fn()
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockImplementation(() => {
        queue.notify(startCallSpy)
        return {} as StartRumResult
      })

      queue.notify(queuedCallSpy)
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      await collectAsyncCalls(startCallSpy, 1)

      expect(queuedCallSpy.mock.invocationCallOrder[queuedCallSpy.mock.invocationCallOrder.length - 1]).toBeLessThan(
        startCallSpy.mock.invocationCallOrder[0]
      )
      expect(queuedCallSpy).toHaveBeenCalledTimes(1)
    })

    it('does not drop RUM API calls when a plugin queue is full', async () => {
      const addActionSpy = vi.fn()
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()
      doStartRumSpy.mockReturnValue({ addAction: addActionSpy } as unknown as StartRumResult)

      strategy.addAction(MANUAL_ACTION)
      for (let i = 0; i < 501; i += 1) {
        queue.notify(noop)
      }
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      await collectAsyncCalls(addActionSpy, 1)

      expect(addActionSpy).toHaveBeenCalledExactlyOnceWith(MANUAL_ACTION)
    })

    it('runs the calls of a queue registered again by a later init() once', async () => {
      const pluginCallSpy = vi.fn()
      const { strategy } = createPreStartStrategyWithDefaults()
      const initConfiguration = { ...DEFAULT_INIT_CONFIGURATION, silentMultipleInit: true, plugins: [plugin] }

      queue.notify(pluginCallSpy)
      strategy.init(initConfiguration, PUBLIC_API)
      strategy.init(initConfiguration, PUBLIC_API)
      await collectAsyncCalls(pluginCallSpy, 1)
      await new Promise((resolve) => setTimeout(resolve))

      expect(pluginCallSpy).toHaveBeenCalledTimes(1)
    })

    it('runs the calls of a queue registered after RUM has started', async () => {
      const pluginCallSpy = vi.fn()
      const latePlugin = { name: 'a', onInit: vi.fn<NonNullable<RumPlugin['onInit']>>() }
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults()

      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [latePlugin] }, PUBLIC_API)
      await collectAsyncCalls(doStartRumSpy, 1)
      queue.notify(pluginCallSpy)
      latePlugin.onInit.mock.lastCall![0].registerCallQueue(queue)

      await collectAsyncCalls(pluginCallSpy, 1)

      expect(pluginCallSpy).toHaveBeenCalledTimes(1)
    })

    it('should run the calls of a queue registered by an added plugin whose onInit returns false or throws', async () => {
      const falseCallSpy = vi.fn()
      const throwCallSpy = vi.fn()
      const falseQueue = new BufferedObservable<() => void>(500)
      const throwQueue = new BufferedObservable<() => void>(500)
      const falsePlugin = {
        name: 'a',
        onInit: ({ registerCallQueue }: RumPluginOnInitOptions) => {
          registerCallQueue(falseQueue)
          return false as const
        },
        onRumStart: vi.fn(),
      }
      const throwPlugin = {
        name: 'b',
        onInit: ({ registerCallQueue }: RumPluginOnInitOptions) => {
          registerCallQueue(throwQueue)
          throw new Error('boom')
        },
        onRumStart: vi.fn(),
      }
      const { strategy } = createPreStartStrategyWithDefaults()

      falseQueue.notify(falseCallSpy)
      throwQueue.notify(throwCallSpy)
      strategy.addPlugin(falsePlugin)
      strategy.addPlugin(throwPlugin)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      await collectAsyncCalls(falseCallSpy, 1)
      await collectAsyncCalls(throwCallSpy, 1)

      expect(falsePlugin.onRumStart).not.toHaveBeenCalled()
      expect(throwPlugin.onRumStart).not.toHaveBeenCalled()
    })

    it('should run the calls of a queue registered at onRumStart by an added plugin once', async () => {
      const addActionSpy = vi.fn()
      const pluginCallSpy = vi.fn()
      const laterCallSpy = vi.fn()
      const trackingConsentState = createTrackingConsentState()
      let registerCallQueue: RumPluginOnInitOptions['registerCallQueue'] | undefined
      const addedPlugin: RumPlugin = {
        name: 'b',
        onInit: (options) => {
          registerCallQueue = options.registerCallQueue
        },
        onRumStart: () => registerCallQueue?.(queue),
      }
      const { strategy, doStartRumSpy } = createPreStartStrategyWithDefaults({ trackingConsentState })
      doStartRumSpy.mockReturnValue({ addAction: addActionSpy, sessionManager: {} } as unknown as StartRumResult)

      strategy.addPlugin(addedPlugin)
      strategy.addAction(MANUAL_ACTION)
      queue.notify(pluginCallSpy)
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, trackingConsent: TrackingConsent.NOT_GRANTED }, PUBLIC_API)
      trackingConsentState.update(TrackingConsent.GRANTED)
      await collectAsyncCalls(pluginCallSpy, 1)
      await new Promise((resolve) => setTimeout(resolve))
      queue.notify(laterCallSpy)

      expect(laterCallSpy).toHaveBeenCalledTimes(1)
      expect(addActionSpy.mock.invocationCallOrder[addActionSpy.mock.invocationCallOrder.length - 1]).toBeLessThan(
        pluginCallSpy.mock.invocationCallOrder[0]
      )
    })

    it('keeps running plugin calls after one throws', async () => {
      const queuedCallSpy = vi.fn()
      const laterCallSpy = vi.fn()
      const { strategy } = createPreStartStrategyWithDefaults()

      queue.notify(() => {
        throw new Error('boom')
      })
      queue.notify(queuedCallSpy)
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      await collectAsyncCalls(queuedCallSpy, 1)
      await new Promise((resolve) => setTimeout(resolve))
      queue.notify(laterCallSpy)

      expect(laterCallSpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('plugin onInit addEvent and addError', () => {
    const START_TIME = 10 as RelativeTime
    const EVENT = {
      type: RumEventType.ACTION,
      date: 0 as TimeStamp,
      action: { id: 'id', type: ActionType.CUSTOM, target: { name: 'foo' } },
    } as AllowedRawRumEvent
    const DOMAIN_CONTEXT = {}
    let onInitOptions: RumPluginOnInitOptions
    let plugin: RumPlugin
    let strategy: Strategy
    let doStartRumSpy: Mock<DoStartRum>
    let addEventSpy: Mock
    let addErrorSpy: Mock
    let addActionSpy: Mock

    beforeEach(() => {
      plugin = {
        name: 'a',
        onInit: (options) => {
          onInitOptions = options
        },
      }
      ;({ strategy, doStartRumSpy } = createPreStartStrategyWithDefaults())
      addEventSpy = vi.fn()
      addErrorSpy = vi.fn()
      addActionSpy = vi.fn()
      doStartRumSpy.mockReturnValue({
        addEvent: addEventSpy,
        addError: addErrorSpy,
        addAction: addActionSpy,
      } as unknown as StartRumResult)
    })

    it('replays addEvent calls made before RUM starts', async () => {
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      onInitOptions.addEvent(START_TIME, EVENT, DOMAIN_CONTEXT)
      await collectAsyncCalls(addEventSpy, 1)

      expect(addEventSpy).toHaveBeenCalledExactlyOnceWith(START_TIME, EVENT, DOMAIN_CONTEXT)
    })

    it('replays addError calls made before RUM starts', async () => {
      const error = {
        error: new Error('foo'),
        handlingStack: '',
        context: {},
        startClocks: clocksNow(),
      }
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      onInitOptions.addError(error)
      await collectAsyncCalls(addErrorSpy, 1)

      expect(addErrorSpy).toHaveBeenCalledExactlyOnceWith(error)
    })

    it('forwards addEvent calls made after RUM has started', async () => {
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      await collectAsyncCalls(doStartRumSpy, 1)
      await new Promise((resolve) => setTimeout(resolve))

      onInitOptions.addEvent(START_TIME, EVENT, DOMAIN_CONTEXT)

      expect(addEventSpy).toHaveBeenCalledExactlyOnceWith(START_TIME, EVENT, DOMAIN_CONTEXT)
    })

    it('keeps the order with public API calls made before RUM starts', async () => {
      strategy.addAction({
        name: 'foo',
        type: ActionType.CUSTOM,
        startClocks: clocksNow(),
      })
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      onInitOptions.addEvent(START_TIME, EVENT, DOMAIN_CONTEXT)
      await collectAsyncCalls(addEventSpy, 1)

      expect(addActionSpy.mock.invocationCallOrder[0]).toBeLessThan(addEventSpy.mock.invocationCallOrder[0])
    })

    it('keeps replaying the buffered calls when a plugin call throws', async () => {
      addEventSpy.mockImplementation(() => {
        throw new Error('bad event')
      })
      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] }, PUBLIC_API)
      onInitOptions.addEvent(START_TIME, EVENT, DOMAIN_CONTEXT)
      strategy.addAction({
        name: 'foo',
        type: ActionType.CUSTOM,
        startClocks: clocksNow(),
      })
      await collectAsyncCalls(addActionSpy, 1)

      expect(addActionSpy).toHaveBeenCalledTimes(1)
    })

    it('does not forward calls when RUM does not start', async () => {
      strategy.init(
        { ...DEFAULT_INIT_CONFIGURATION, trackingConsent: TrackingConsent.NOT_GRANTED, plugins: [plugin] },
        PUBLIC_API
      )
      onInitOptions.addEvent(START_TIME, EVENT, DOMAIN_CONTEXT)
      await new Promise((resolve) => setTimeout(resolve))

      expect(doStartRumSpy).not.toHaveBeenCalled()
      expect(addEventSpy).not.toHaveBeenCalled()
    })
  })

  describe('init context', () => {
    const USER = { id: 'user-id', name: 'John Doe' }
    const ACCOUNT = { id: 'account-id', name: 'Acme' }
    const INIT_CONTEXT = { user: USER, account: ACCOUNT }

    let strategy: Strategy
    let doStartRumSpy: Mock<DoStartRum>

    beforeEach(() => {
      ;({ strategy, doStartRumSpy } = createPreStartStrategyWithDefaults())
    })

    it('sets the user and account provided at init', () => {
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API, undefined, INIT_CONTEXT)

      expect(strategy.userContext.getContext()).toEqual(USER)
      expect(strategy.accountContext.getContext()).toEqual(ACCOUNT)
    })

    it('applies the user and account to the started RUM', async () => {
      const setUserContextSpy = vi.fn()
      const setAccountContextSpy = vi.fn()
      doStartRumSpy.mockReturnValue({
        userContext: { setContext: setUserContextSpy },
        accountContext: { setContext: setAccountContextSpy },
      } as unknown as StartRumResult)

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API, undefined, INIT_CONTEXT)
      await collectAsyncCalls(setUserContextSpy, 1)

      expect(setUserContextSpy).toHaveBeenCalledExactlyOnceWith(USER)
      expect(setAccountContextSpy).toHaveBeenCalledExactlyOnceWith(ACCOUNT)
    })

    it('overrides the user and account set before init', () => {
      strategy.userContext.setContext({ id: 'previous-user-id', email: 'previous@example.com' })
      strategy.accountContext.setContext({ id: 'previous-account-id', plan: 'free' })

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API, undefined, INIT_CONTEXT)

      expect(strategy.userContext.getContext()).toEqual(USER)
      expect(strategy.accountContext.getContext()).toEqual(ACCOUNT)
    })

    it('does not set the user and account when the configuration is invalid', () => {
      vi.spyOn(display, 'error').mockReturnValue(undefined)

      strategy.init(INVALID_INIT_CONFIGURATION, PUBLIC_API, undefined, INIT_CONTEXT)

      expect(strategy.userContext.getContext()).toEqual({})
      expect(strategy.accountContext.getContext()).toEqual({})
    })

    it('does not override the user and account on subsequent init calls', () => {
      vi.spyOn(display, 'error').mockReturnValue(undefined)

      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API, undefined, INIT_CONTEXT)
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API, undefined, {
        user: { id: 'other-user-id' },
        account: { id: 'other-account-id' },
      })

      expect(strategy.userContext.getContext()).toEqual(USER)
      expect(strategy.accountContext.getContext()).toEqual(ACCOUNT)
    })

    it('overrides the user provided by the remote configuration', async () => {
      const COOKIE_NAME = 'remote_user_id'
      setCookie(COOKIE_NAME, 'remote-user-id', ONE_MINUTE)
      registerCleanupTask(() => deleteCookie(COOKIE_NAME))
      interceptRequests().withFetch(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              rum: {
                user: [{ key: 'id', value: { rcSerializedType: 'dynamic', strategy: 'cookie', name: COOKIE_NAME } }],
              },
            }),
        })
      )

      strategy.init({ ...DEFAULT_INIT_CONFIGURATION, remoteConfigurationId: '123' }, PUBLIC_API, undefined, {
        user: USER,
      })
      await collectAsyncCalls(doStartRumSpy, 1)

      expect(strategy.userContext.getContext()).toEqual(USER)
    })
  })

  describe('tracking consent', () => {
    let strategy: Strategy
    let doStartRumSpy: Mock<DoStartRum>
    let trackingConsentState: TrackingConsentState

    beforeEach(() => {
      trackingConsentState = createTrackingConsentState()
      ;({ strategy, doStartRumSpy } = createPreStartStrategyWithDefaults({ trackingConsentState }))
    })

    it('does not start rum if tracking consent is not granted at init', () => {
      strategy.init(
        {
          ...DEFAULT_INIT_CONFIGURATION,
          trackingConsent: TrackingConsent.NOT_GRANTED,
        },
        PUBLIC_API
      )
      expect(doStartRumSpy).not.toHaveBeenCalled()
    })

    it('starts rum if tracking consent is granted before init', async () => {
      trackingConsentState.update(TrackingConsent.GRANTED)
      strategy.init(
        {
          ...DEFAULT_INIT_CONFIGURATION,
          trackingConsent: TrackingConsent.NOT_GRANTED,
        },
        PUBLIC_API
      )
      await collectAsyncCalls(doStartRumSpy, 1)
      expect(doStartRumSpy).toHaveBeenCalledTimes(1)
    })

    it('does not start rum if tracking consent is withdrawn before init', () => {
      trackingConsentState.update(TrackingConsent.NOT_GRANTED)
      strategy.init(
        {
          ...DEFAULT_INIT_CONFIGURATION,
          trackingConsent: TrackingConsent.GRANTED,
        },
        PUBLIC_API
      )
      expect(doStartRumSpy).not.toHaveBeenCalled()
    })

    it('does not start rum if no view is started', () => {
      trackingConsentState.update(TrackingConsent.GRANTED)
      strategy.init(
        {
          ...MANUAL_CONFIGURATION,
          trackingConsent: TrackingConsent.NOT_GRANTED,
        },
        PUBLIC_API
      )
      expect(doStartRumSpy).not.toHaveBeenCalled()
    })

    it('do not call startRum when tracking consent state is updated after init', () => {
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      doStartRumSpy.mockClear()

      trackingConsentState.update(TrackingConsent.GRANTED)

      expect(doStartRumSpy).not.toHaveBeenCalled()
    })
  })

  describe('telemetry', () => {
    it('starts telemetry during init() by default', () => {
      const { strategy, startTelemetrySpy } = createPreStartStrategyWithDefaults()
      strategy.init(DEFAULT_INIT_CONFIGURATION, PUBLIC_API)
      expect(startTelemetrySpy).toHaveBeenCalledTimes(1)
    })

    it('does not start telemetry until consent is granted', () => {
      const trackingConsentState = createTrackingConsentState()
      const { strategy, startTelemetrySpy } = createPreStartStrategyWithDefaults({
        trackingConsentState,
      })

      strategy.init(
        {
          ...DEFAULT_INIT_CONFIGURATION,
          trackingConsent: TrackingConsent.NOT_GRANTED,
        },
        PUBLIC_API
      )

      expect(startTelemetrySpy).not.toHaveBeenCalled()

      trackingConsentState.update(TrackingConsent.GRANTED)

      expect(startTelemetrySpy).toHaveBeenCalledTimes(1)
    })

    it('starts telemetry only once', () => {
      const trackingConsentState = createTrackingConsentState()
      const { strategy, startTelemetrySpy } = createPreStartStrategyWithDefaults({
        trackingConsentState,
      })

      strategy.init(MANUAL_CONFIGURATION, PUBLIC_API)

      expect(startTelemetrySpy).toHaveBeenCalledTimes(1)

      strategy.startView({ name: 'foo' })

      expect(startTelemetrySpy).toHaveBeenCalledTimes(1)
    })
  })
})

function createPreStartStrategyWithDefaults({
  rumPublicApiOptions = {},
  trackingConsentState = createTrackingConsentState(),
  startSessionManagerMock = createStartSessionManagerMock(),
}: {
  rumPublicApiOptions?: RumPublicApiOptions
  trackingConsentState?: TrackingConsentState
  startSessionManagerMock?: typeof startSessionManager
} = {}) {
  const doStartRumSpy = vi.fn<DoStartRum>()
  const startTelemetrySpy = replaceMockableWithSpy(startTelemetry).mockImplementation(createFakeTelemetryObject)
  replaceMockable(startSessionManager, startSessionManagerMock)
  return {
    strategy: createPreStartStrategy(rumPublicApiOptions, trackingConsentState, doStartRumSpy),
    doStartRumSpy,
    startTelemetrySpy,
  }
}
