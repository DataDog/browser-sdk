import type { TrustedScriptURL } from 'trusted-types/lib'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { ONE_SECOND, timeStampToClocks, toTimeStamp, toServerDuration } from '@datadog/js-core/time'
import type { Duration, TimeStamp, RelativeTime } from '@datadog/js-core/time'
import { BufferedObservable } from '@datadog/js-core/util'
import type { DeflateWorker, WeakRefConstructor } from '@datadog/browser-core'
import {
  BufferedDataType,
  buildAccountContextManager,
  buildUserContextManager,
  display,
  DefaultPrivacyLevel,
  ResourceType,
  startTelemetry,
  startSessionManager,
  computeStackTrace,
  ErrorSource,
  TrackingConsent,
} from '@datadog/browser-core'
import type { Clock } from '@datadog/browser-core/test'
import {
  collectAsyncCalls,
  registerCleanupTask,
  mockClock,
  wait,
  waitNextMicrotask,
  mockEventBridge,
  createFakeTelemetryObject,
  startMockTelemetry,
  replaceMockable,
  replaceMockableWithSpy,
  createStartSessionManagerMock,
} from '@datadog/browser-core/test'
import type { RumPlugin } from '../domain/plugins'
import { noopRecorderApi, noopProfilerApi } from '../../test'
import type { RawRumEvent } from '../rawRumEvent.types'
import { ActionType, RumEventType, VitalType } from '../rawRumEvent.types'
import { LifeCycleEventType } from '../domain/lifeCycle'
import type { RumPublicApi, RecorderApi, ProfilerApi, RumPublicApiOptions } from './rumPublicApi'
import { makeRumPublicApi } from './rumPublicApi'
import type { StartRum } from './startRum'
import { startRum } from './startRum'

declare const WeakRef: WeakRefConstructor

const noopStartRum = (): ReturnType<StartRum> => ({
  attachElementStack: () => undefined,
  addAction: () => undefined,
  addError: () => undefined,
  addEvent: () => undefined,
  startBatch: () => ({ add: () => undefined }),
  addTiming: () => undefined,
  setLoadingTime: () => undefined,
  addFeatureFlagEvaluation: () => undefined,
  startView: () => undefined,
  setViewContext: () => undefined,
  setViewContextProperty: () => undefined,
  setViewName: () => undefined,
  getViewContext: () => ({}),
  getInternalContext: () => undefined,
  lifeCycle: {} as any,
  viewHistory: {} as any,
  sessionManager: {} as any,
  stopSession: () => undefined,
  startDurationVital: () => undefined,
  stopDurationVital: () => undefined,
  addDurationVital: () => undefined,
  stop: () => undefined,
  globalContext: {} as any,
  userContext: {} as any,
  accountContext: {} as any,
  hooks: {} as any,
  telemetry: {} as any,
  addOperationStepVital: () => undefined,
  startAction: () => undefined,
  stopAction: () => undefined,
  startResource: () => undefined,
  stopResource: () => undefined,
})
const DEFAULT_INIT_CONFIGURATION = { applicationId: 'xxx', clientToken: 'xxx' }
const FAKE_WORKER = {} as DeflateWorker

describe('rum public api', () => {
  describe('console instrumentation', () => {
    /* eslint-disable no-console, @typescript-eslint/unbound-method */
    it('only instruments console.error', () => {
      vi.spyOn(console, 'log').mockReturnValue(undefined)
      vi.spyOn(console, 'debug').mockReturnValue(undefined)
      vi.spyOn(console, 'info').mockReturnValue(undefined)
      vi.spyOn(console, 'warn').mockReturnValue(undefined)
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const originalConsoleMethods = { ...console }

      makeRumPublicApiWithDefaults()

      expect(console.log).toBe(originalConsoleMethods.log)
      expect(console.debug).toBe(originalConsoleMethods.debug)
      expect(console.info).toBe(originalConsoleMethods.info)
      expect(console.warn).toBe(originalConsoleMethods.warn)
      expect(console.error).not.toBe(originalConsoleMethods.error)
    })

    it('collects console errors made before init', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults()

      console.error('before init')
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)

      const consoleMessages: string[] = []
      startRumSpy.mock.lastCall![6].subscribe((data) => {
        if (data.type === BufferedDataType.CONSOLE) {
          consoleMessages.push(data.data.message)
        }
      })
      // buffered data is replayed in a microtask
      await waitNextMicrotask()

      expect(consoleMessages).toEqual(['before init'])
    })
    /* eslint-enable no-console, @typescript-eslint/unbound-method */
  })

  describe('attachElementStack', () => {
    it('warns when the element is null', () => {
      const { rumPublicApi } = makeRumPublicApiWithDefaults()
      const warnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)

      rumPublicApi.attachElementStack(null as unknown as Element)

      expect(warnSpy).toHaveBeenCalledExactlyOnceWith(
        'Invalid element provided (expected an Element, got object). Ignoring.'
      )
    })

    it('reports static usage before init', async () => {
      const telemetry = startMockTelemetry()
      const { rumPublicApi } = makeRumPublicApiWithDefaults()

      rumPublicApi.attachElementStack(document.createElement('section'))

      expect(await telemetry.getEvents()).toEqual([{ type: 'usage', usage: { feature: 'attach-element-stack' } }])
    })

    it('buffers a weak reference before init and preserves the caller stack at startup', async (ctx) => {
      if (typeof WeakRef === 'undefined') {
        ctx.skip('No WeakRef support')
      }
      const attachElementStackSpy = vi.fn<ReturnType<StartRum>['attachElementStack']>()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: { attachElementStack: attachElementStackSpy },
      })
      const element = document.createElement('section')
      function registerFromMfe() {
        rumPublicApi.attachElementStack(element)
      }
      registerFromMfe()
      expect(attachElementStackSpy).not.toHaveBeenCalled()

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(attachElementStackSpy, 1)

      const [registeredElement, stack] = attachElementStackSpy.mock.calls[0]
      expect(registeredElement).toBe(element)
      expect(computeStackTrace({ stack }).stack[0].func).toBe('registerFromMfe')
    })

    it('captures a new caller stack when registering again after startup', async () => {
      const attachElementStackSpy = vi.fn<ReturnType<StartRum>['attachElementStack']>()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: { attachElementStack: attachElementStackSpy },
      })
      const element = document.createElement('section')
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await waitNextMicrotask()
      rumPublicApi.attachElementStack(element)
      await collectAsyncCalls(attachElementStackSpy, 1)

      function registerAgain() {
        rumPublicApi.attachElementStack(element)
      }
      const nextCalls = collectAsyncCalls(attachElementStackSpy, 2)
      registerAgain()
      await nextCalls

      expect(attachElementStackSpy).toHaveBeenCalledTimes(2)
      const [registeredElement, stack] = attachElementStackSpy.mock.calls[1]
      expect(registeredElement).toBe(element)
      expect(computeStackTrace({ stack }).stack[0].func).toBe('registerAgain')
    })

    it('should skip registration before startup when WeakRef is unavailable', async () => {
      const attachElementStackSpy = vi.fn<ReturnType<StartRum>['attachElementStack']>()
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: { attachElementStack: attachElementStackSpy },
      })
      const descriptor = Object.getOwnPropertyDescriptor(window, 'WeakRef')
      registerCleanupTask(() => {
        if (descriptor) {
          Object.defineProperty(window, 'WeakRef', descriptor)
        } else {
          Reflect.deleteProperty(window, 'WeakRef')
        }
      })
      Object.defineProperty(window, 'WeakRef', { value: undefined, configurable: true })
      rumPublicApi.attachElementStack(document.createElement('section'))

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      await waitNextMicrotask()

      expect(attachElementStackSpy).not.toHaveBeenCalled()
    })

    it('does not forward a registration when stack capture is unavailable', async () => {
      const attachElementStackSpy = vi.fn<ReturnType<StartRum>['attachElementStack']>()
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: { attachElementStack: attachElementStackSpy },
      })
      // `new Error()` returns an object without a stack
      const errorSpy = vi.spyOn(window, 'Error').mockImplementation(function () {
        return { name: 'Error', message: '' }
      })
      rumPublicApi.attachElementStack(document.createElement('section'))
      errorSpy.mockRestore()

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      await waitNextMicrotask()

      expect(attachElementStackSpy).not.toHaveBeenCalled()
    })

    it('should register an element after startup when WeakRef is unavailable', async () => {
      const attachElementStackSpy = vi.fn<ReturnType<StartRum>['attachElementStack']>()
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: { attachElementStack: attachElementStackSpy },
      })
      const descriptor = Object.getOwnPropertyDescriptor(window, 'WeakRef')
      registerCleanupTask(() => {
        if (descriptor) {
          Object.defineProperty(window, 'WeakRef', descriptor)
        } else {
          Reflect.deleteProperty(window, 'WeakRef')
        }
      })
      Object.defineProperty(window, 'WeakRef', { value: undefined, configurable: true })

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      await waitNextMicrotask()

      const element = document.createElement('section')
      function registerFromMfe() {
        rumPublicApi.attachElementStack(element)
      }
      registerFromMfe()

      expect(attachElementStackSpy).toHaveBeenCalledExactlyOnceWith(element, expect.any(String))
      const [, stack] = attachElementStackSpy.mock.calls[0]
      expect(computeStackTrace({ stack }).stack[0].func).toBe('registerFromMfe')
    })
  })

  describe('init', () => {
    it('calls all plugin onInit callbacks synchronously even when one returns a promise', () => {
      const { rumPublicApi } = makeRumPublicApiWithDefaults()
      const asyncPlugin = { name: 'async', onInit: vi.fn().mockReturnValue(Promise.resolve()) }
      const syncPlugin = { name: 'sync', onInit: vi.fn() }

      rumPublicApi.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [asyncPlugin, syncPlugin] })

      expect(asyncPlugin.onInit).toHaveBeenCalledTimes(1)
      expect(syncPlugin.onInit).toHaveBeenCalledTimes(1)
    })

    describe('deflate worker', () => {
      let rumPublicApi: RumPublicApi
      let recorderApiOnRumStartSpy: Mock<RecorderApi['onRumStart']>

      beforeEach(() => {
        recorderApiOnRumStartSpy = vi.fn()
        ;({ rumPublicApi } = makeRumPublicApiWithDefaults({
          recorderApi: {
            onRumStart: recorderApiOnRumStartSpy,
          },
          rumPublicApiOptions: {
            startDeflateWorker: () => FAKE_WORKER,
          },
        }))
      })

      it('passes addError to plugins on rum start', async () => {
        const plugin = { name: 'test-plugin', onRumStart: vi.fn() }

        rumPublicApi.init({
          ...DEFAULT_INIT_CONFIGURATION,
          plugins: [plugin],
        })

        await collectAsyncCalls(plugin.onRumStart, 1)
        expect(plugin.onRumStart).toHaveBeenCalledWith(
          expect.objectContaining({
            addError: expect.any(Function),
          })
        )
      })

      it('pass the worker to the recorder API', async () => {
        rumPublicApi.init({
          ...DEFAULT_INIT_CONFIGURATION,
          compressIntakeRequests: true,
        })
        await collectAsyncCalls(recorderApiOnRumStartSpy, 1)
        expect(recorderApiOnRumStartSpy.mock.lastCall![4]).toBe(FAKE_WORKER)
      })
    })

    it('passes the read-only methods of the session manager to plugins on rum start', async () => {
      const plugin = { name: 'test-plugin', onRumStart: vi.fn<NonNullable<RumPlugin['onRumStart']>>() }
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults()

      rumPublicApi.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] })
      await collectAsyncCalls(plugin.onRumStart, 1)

      const sessionManager = startRumSpy.mock.lastCall![1]
      expect(plugin.onRumStart.mock.lastCall![0].sessionManager).toEqual({
        findSession: sessionManager.findSession,
        findTrackedSession: sessionManager.findTrackedSession,
      })
    })

    it('passes startBatch to plugins on rum start', async () => {
      const plugin = { name: 'test-plugin', onRumStart: vi.fn<NonNullable<RumPlugin['onRumStart']>>() }
      const startBatch = vi.fn(() => ({ add: () => undefined }))
      const { rumPublicApi } = makeRumPublicApiWithDefaults({ startRumResult: { startBatch } })

      rumPublicApi.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] })
      await collectAsyncCalls(plugin.onRumStart, 1)

      expect(plugin.onRumStart.mock.lastCall![0].startBatch).toBe(startBatch)
    })

    it('sets the user and account provided as init context', () => {
      const { rumPublicApi } = makeRumPublicApiWithDefaults()
      const user = { id: 'user-id', name: 'John Doe' }
      const account = { id: 'account-id', name: 'Acme' }

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION, { user, account })

      expect(rumPublicApi.getUser()).toEqual(user)
      expect(rumPublicApi.getAccount()).toEqual(account)
    })
  })

  describe('getInternalContext', () => {
    let getInternalContextSpy: Mock<ReturnType<StartRum>['getInternalContext']>
    let rumPublicApi: RumPublicApi
    let startRumSpy: Mock<StartRum>

    beforeEach(() => {
      getInternalContextSpy = vi.fn().mockImplementation(() => ({
        application_id: '123',
        session_id: '123',
      }))
      ;({ rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: {
          getInternalContext: getInternalContextSpy,
        },
      }))
    })

    it('returns the internal context after init', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)

      expect(rumPublicApi.getInternalContext()).toEqual({ application_id: '123', session_id: '123' })
      expect(getInternalContextSpy).toHaveBeenCalled()
    })

    it('uses the startTime if specified', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)

      const startTime = 234832890
      expect(rumPublicApi.getInternalContext(startTime)).toEqual({ application_id: '123', session_id: '123' })
      expect(getInternalContextSpy).toHaveBeenCalledWith(startTime)
    })
  })

  describe('getInitConfiguration', () => {
    it('preserves the worker URL Trusted Type when cloning the configuration', () => {
      const workerUrl = { toString: () => '/worker.js' } as TrustedScriptURL
      mockTrustedTypes((value) => value === workerUrl)

      const { rumPublicApi } = makeRumPublicApiWithDefaults()
      rumPublicApi.init({ ...DEFAULT_INIT_CONFIGURATION, workerUrl })
      expect(rumPublicApi.getInitConfiguration()!.workerUrl).toBe(workerUrl)
    })

    for (const workerUrl of [undefined, '/worker.js']) {
      it(`clones the configuration with workerUrl ${workerUrl} when a Trusted Types tinyfill lacks isScriptURL`, () => {
        mockTrustedTypes(undefined, true)
        const { rumPublicApi } = makeRumPublicApiWithDefaults()
        const configuration = { ...DEFAULT_INIT_CONFIGURATION, workerUrl }

        rumPublicApi.init(configuration)

        expect(rumPublicApi.getInitConfiguration()).toEqual(configuration)
        expect(rumPublicApi.getInitConfiguration()).not.toBe(configuration)
      })
    }

    for (const trustedTypesAvailable of [true, false]) {
      it(`clones an invalid worker URL when initialization fails with Trusted Types ${
        trustedTypesAvailable ? 'available' : 'unavailable'
      }`, () => {
        mockTrustedTypes(trustedTypesAvailable ? () => false : undefined)
        const workerUrl = { nested: { value: 'original' } }
        const initConfiguration = { ...DEFAULT_INIT_CONFIGURATION }
        Reflect.set(initConfiguration, 'workerUrl', workerUrl)
        const displayErrorSpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
        const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults()

        rumPublicApi.init(initConfiguration)

        expect(displayErrorSpy).toHaveBeenCalledWith('"workerUrl" must be a non-empty string or a TrustedScriptURL')
        expect(startRumSpy).not.toHaveBeenCalled()
        const clonedWorkerUrl: unknown = rumPublicApi.getInitConfiguration()!.workerUrl
        expect(clonedWorkerUrl).toEqual(workerUrl)
        expect(clonedWorkerUrl).not.toBe(workerUrl)
        workerUrl.nested.value = 'changed'
        expect(clonedWorkerUrl).toEqual({ nested: { value: 'original' } })
      })
    }

    function mockTrustedTypes(isScriptURL: ((value: unknown) => boolean) | undefined, tinyfill = false) {
      const trustedTypesDescriptor = Object.getOwnPropertyDescriptor(window, 'trustedTypes')
      Object.defineProperty(window, 'trustedTypes', {
        configurable: true,
        value: tinyfill ? { createPolicy: () => undefined } : isScriptURL && { isScriptURL },
      })
      registerCleanupTask(() => {
        if (trustedTypesDescriptor) {
          Object.defineProperty(window, 'trustedTypes', trustedTypesDescriptor)
        } else {
          delete (window as Window & { trustedTypes?: unknown }).trustedTypes
        }
      })
    }

    it('clones the init configuration', () => {
      const { rumPublicApi } = makeRumPublicApiWithDefaults()

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)

      expect(rumPublicApi.getInitConfiguration()).toEqual(DEFAULT_INIT_CONFIGURATION)
      expect(rumPublicApi.getInitConfiguration()).not.toBe(DEFAULT_INIT_CONFIGURATION)
    })
  })

  describe('addPlugin', () => {
    it('starts a plugin added after init()', async () => {
      const plugin = { name: 'a', onInit: vi.fn(), onRumStart: vi.fn() }
      const { rumPublicApi } = makeRumPublicApiWithDefaults()

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.addPlugin(plugin)

      expect(plugin.onInit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ publicApi: rumPublicApi }))
      await collectAsyncCalls(plugin.onRumStart, 1)
      expect(plugin.onRumStart).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ addError: expect.any(Function) })
      )
    })

    it('starts a plugin added after RUM has started', async () => {
      const plugin = { name: 'a', onInit: vi.fn(), onRumStart: vi.fn() }
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults()

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      rumPublicApi.addPlugin(plugin)

      expect(plugin.onInit).toHaveBeenCalledTimes(1)
      await collectAsyncCalls(plugin.onRumStart, 1)
    })

    it('should run the call queue of a plugin added before init()', async () => {
      const queue = new BufferedObservable<() => void>(500)
      const pluginCallSpy = vi.fn()
      const plugin: RumPlugin = { name: 'a', onInit: ({ registerCallQueue }) => registerCallQueue(queue) }
      const { rumPublicApi } = makeRumPublicApiWithDefaults()

      queue.notify(pluginCallSpy)
      rumPublicApi.addPlugin(plugin)
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(pluginCallSpy, 1)

      expect(pluginCallSpy).toHaveBeenCalledTimes(1)
    })

    it('should run the call queue of a plugin added after RUM has started', async () => {
      const queue = new BufferedObservable<() => void>(500)
      const pluginCallSpy = vi.fn()
      const plugin: RumPlugin = { name: 'a', onInit: ({ registerCallQueue }) => registerCallQueue(queue) }
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults()

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      queue.notify(pluginCallSpy)
      rumPublicApi.addPlugin(plugin)
      await collectAsyncCalls(pluginCallSpy, 1)

      expect(pluginCallSpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('addAction', () => {
    let addActionSpy: Mock<ReturnType<StartRum>['addAction']>
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      mockEventBridge()
      addActionSpy = vi.fn()
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addAction: addActionSpy,
        },
      }))
      mockClock()
    })

    it('allows sending actions before init', async () => {
      rumPublicApi.addAction('foo', { bar: 'baz' })

      expect(addActionSpy).not.toHaveBeenCalled()
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(addActionSpy, 1)

      expect(addActionSpy).toHaveBeenCalledTimes(1)
      expect(addActionSpy.mock.calls[0]).toEqual([
        {
          context: { bar: 'baz' },
          name: 'foo',
          startClocks: expect.any(Object),
          type: ActionType.CUSTOM,
          handlingStack: expect.any(String),
        },
      ])
    })

    it('should generate a handling stack', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)

      function triggerAction() {
        rumPublicApi.addAction('foo', { bar: 'baz' })
      }

      triggerAction()

      await collectAsyncCalls(addActionSpy, 1)
      expect(addActionSpy).toHaveBeenCalledTimes(1)
      const stacktrace = addActionSpy.mock.calls[0][0].handlingStack
      expect(stacktrace).toMatch(/^HandlingStack: action\s+at triggerAction @/)
    })
  })

  describe('addError', () => {
    let addErrorSpy: Mock<ReturnType<StartRum>['addError']>
    let rumPublicApi: RumPublicApi
    let clock: Clock

    beforeEach(() => {
      mockEventBridge()
      clock = mockClock()
      addErrorSpy = vi.fn()
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addError: addErrorSpy,
        },
      }))
    })

    it('allows capturing an error before init', async () => {
      const startClocks = timeStampToClocks(clock.timeStamp(0))
      clock.tick(ONE_SECOND)
      const error = new Error('foo')
      const options = {
        startTime: startClocks.timeStamp,
        handlingStack: 'HandlingStack: error handler',
        componentStack: 'at Checkout',
      }
      rumPublicApi.addError(error, { bar: 'baz' }, options)
      options.componentStack = 'at Cart'

      expect(addErrorSpy).not.toHaveBeenCalled()
      clock.tick(ONE_SECOND)
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(addErrorSpy, 1)

      expect(addErrorSpy).toHaveBeenCalledExactlyOnceWith({
        error,
        context: { bar: 'baz' },
        handlingStack: 'HandlingStack: error handler',
        componentStack: 'at Checkout',
        startClocks,
      })
    })

    it('should accept an epoch start time of zero', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.addError(new Error('Framework error'), undefined, { startTime: 0 })
      await collectAsyncCalls(addErrorSpy, 1)

      expect(addErrorSpy.mock.calls[0][0].startClocks.timeStamp).toBe(0)
    })

    it('should generate a handling stack', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)

      function triggerError() {
        rumPublicApi.addError(new Error('message'))
      }

      triggerError()
      await collectAsyncCalls(addErrorSpy, 1)
      expect(addErrorSpy).toHaveBeenCalledTimes(1)
      const stacktrace = addErrorSpy.mock.calls[0][0].handlingStack
      expect(stacktrace).toMatch(/^HandlingStack: error\s+at triggerError (.|\n)*$/)
    })

    describe('save context when capturing an error', () => {
      it('saves the date', async () => {
        clock.tick(ONE_SECOND)
        rumPublicApi.addError(new Error('foo'))

        clock.tick(ONE_SECOND)
        rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
        await collectAsyncCalls(addErrorSpy, 1)

        expect(addErrorSpy.mock.calls[0][0].startClocks.relative as number).toEqual(clock.relative(ONE_SECOND))
      })
    })
  })

  describe('setUser', () => {
    let addActionSpy: Mock<ReturnType<StartRum>['addAction']>
    let displaySpy: Mock<() => void>
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      addActionSpy = vi.fn()
      displaySpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addAction: addActionSpy,
        },
      }))
    })

    it('should attach valid objects', () => {
      const user = { id: 'foo', name: 'bar', email: 'qux', foo: { bar: 'qux' } }
      rumPublicApi.setUser(user)

      expect(rumPublicApi.getUser()).toEqual({
        email: 'qux',
        foo: { bar: 'qux' },
        id: 'foo',
        name: 'bar',
      })
      expect(displaySpy).not.toHaveBeenCalled()
    })

    it('should sanitize predefined properties', () => {
      const user = { id: false, name: 2, email: { bar: 'qux' } }
      rumPublicApi.setUser(user as any)
      rumPublicApi.addAction('message')

      expect(rumPublicApi.getUser()).toEqual({
        email: '[object Object]',
        id: 'false',
        name: '2',
      })
      expect(displaySpy).not.toHaveBeenCalled()
    })

    it('should remove the user', () => {
      const user = { id: 'foo', name: 'bar', email: 'qux' }
      rumPublicApi.setUser(user)
      rumPublicApi.clearUser()
      rumPublicApi.addAction('message')

      expect(rumPublicApi.getUser()).toEqual({})
      expect(displaySpy).not.toHaveBeenCalled()
    })

    it('should reject non object input', () => {
      rumPublicApi.setUser(2 as any)
      rumPublicApi.setUser(null as any)
      rumPublicApi.setUser(undefined as any)
      expect(displaySpy).toHaveBeenCalledTimes(3)
    })
  })

  describe('getUser', () => {
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults())
    })

    it('should return empty object if no user has been set', () => {
      const userClone = rumPublicApi.getUser()
      expect(userClone).toEqual({})
    })

    it('should return a clone of the original object if set', () => {
      const user = { id: 'foo', name: 'bar', email: 'qux', foo: { bar: 'qux' } }
      rumPublicApi.setUser(user)
      const userClone = rumPublicApi.getUser()
      const userClone2 = rumPublicApi.getUser()

      expect(userClone).not.toBe(user)
      expect(userClone).not.toBe(userClone2)
      expect(userClone).toEqual(user)
    })
  })

  describe('setUserProperty', () => {
    const user = { id: 'foo', name: 'bar', email: 'qux', foo: { bar: 'qux' } }
    const addressAttribute = { city: 'Paris' }
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults())
    })

    it('should add attribute', () => {
      rumPublicApi.setUser(user)
      rumPublicApi.setUserProperty('address', addressAttribute)
      const userClone = rumPublicApi.getUser()

      expect(userClone.address).toEqual(addressAttribute)
    })

    it('should not contain original reference to object', () => {
      const userDetails: { [key: string]: any } = { name: 'john' }
      rumPublicApi.setUser(user)
      rumPublicApi.setUserProperty('userDetails', userDetails)
      userDetails.DOB = '11/11/1999'
      const userClone = rumPublicApi.getUser()

      expect(userClone.userDetails).not.toBe(userDetails)
    })

    it('should override attribute', () => {
      rumPublicApi.setUser(user)
      rumPublicApi.setUserProperty('foo', addressAttribute)
      const userClone = rumPublicApi.getUser()

      expect(userClone).toEqual({ ...user, foo: addressAttribute })
    })

    it('should sanitize properties', () => {
      rumPublicApi.setUserProperty('id', 123)
      rumPublicApi.setUserProperty('name', ['Adam', 'Smith'])
      rumPublicApi.setUserProperty('email', { foo: 'bar' })
      const userClone = rumPublicApi.getUser()

      expect(userClone.id).toEqual('123')
      expect(userClone.name).toEqual('Adam,Smith')
      expect(userClone.email).toEqual('[object Object]')
    })
  })

  describe('removeUserProperty', () => {
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults())
    })

    it('should remove property', () => {
      const user = { id: 'foo', name: 'bar', email: 'qux', foo: { bar: 'qux' } }

      rumPublicApi.setUser(user)
      rumPublicApi.removeUserProperty('foo')
      const userClone = rumPublicApi.getUser()
      expect(userClone.foo).toBeUndefined()
    })
  })

  describe('setAccount', () => {
    let addActionSpy: Mock<ReturnType<StartRum>['addAction']>
    let displaySpy: Mock<() => void>
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      addActionSpy = vi.fn()
      displaySpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addAction: addActionSpy,
        },
      }))
    })

    it('should attach valid objects', () => {
      const account = { id: 'foo', name: 'bar', foo: { bar: 'qux' } }
      rumPublicApi.setAccount(account)
      rumPublicApi.addAction('message')

      expect(rumPublicApi.getAccount()).toEqual({
        foo: { bar: 'qux' },
        id: 'foo',
        name: 'bar',
      })
      expect(displaySpy).not.toHaveBeenCalled()
    })

    it('should sanitize predefined properties', () => {
      const account = { id: false, name: 2 }
      rumPublicApi.setAccount(account as any)
      rumPublicApi.addAction('message')

      expect(rumPublicApi.getAccount()).toEqual({
        id: 'false',
        name: '2',
      })
      expect(displaySpy).not.toHaveBeenCalled()
    })

    it('should remove the account', () => {
      const account = { id: 'foo', name: 'bar' }
      rumPublicApi.setAccount(account)
      rumPublicApi.clearAccount()
      rumPublicApi.addAction('message')

      expect(rumPublicApi.getAccount()).toEqual({})
      expect(displaySpy).not.toHaveBeenCalled()
    })

    it('should reject non object input', () => {
      rumPublicApi.setAccount(2 as any)
      rumPublicApi.setAccount(null as any)
      rumPublicApi.setAccount(undefined as any)
      expect(displaySpy).toHaveBeenCalledTimes(3)
    })
  })

  describe('getAccount', () => {
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults())
    })

    it('should return empty object if no account has been set', () => {
      const accountClone = rumPublicApi.getAccount()
      expect(accountClone).toEqual({})
    })

    it('should return a clone of the original object if set', () => {
      const account = { id: 'foo', name: 'bar', foo: { bar: 'qux' } }
      rumPublicApi.setAccount(account)
      const accountClone = rumPublicApi.getAccount()
      const accountClone2 = rumPublicApi.getAccount()

      expect(accountClone).not.toBe(account)
      expect(accountClone).not.toBe(accountClone2)
      expect(accountClone).toEqual(account)
    })
  })

  describe('setAccountProperty', () => {
    const account = { id: 'foo', name: 'bar', foo: { bar: 'qux' } }
    const addressAttribute = { city: 'Paris' }
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults())
    })

    it('should add attribute', () => {
      rumPublicApi.setAccount(account)
      rumPublicApi.setAccountProperty('address', addressAttribute)
      const accountClone = rumPublicApi.getAccount()

      expect(accountClone.address).toEqual(addressAttribute)
    })

    it('should not contain original reference to object', () => {
      const accountDetails: { [key: string]: any } = { name: 'company' }
      rumPublicApi.setAccount(account)
      rumPublicApi.setAccountProperty('accountDetails', accountDetails)
      const accountClone = rumPublicApi.getAccount()

      expect(accountClone.accountDetails).not.toBe(accountDetails)
    })

    it('should override attribute', () => {
      rumPublicApi.setAccount(account)
      rumPublicApi.setAccountProperty('foo', addressAttribute)
      const accountClone = rumPublicApi.getAccount()

      expect(accountClone).toEqual({ ...account, foo: addressAttribute })
    })

    it('should sanitize properties', () => {
      rumPublicApi.setAccountProperty('id', 123)
      rumPublicApi.setAccountProperty('name', ['My', 'Company'])
      const accountClone = rumPublicApi.getAccount()

      expect(accountClone.id).toEqual('123')
      expect(accountClone.name).toEqual('My,Company')
    })
  })

  describe('removeAccountProperty', () => {
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults())
    })

    it('should remove property', () => {
      const account = { id: 'foo', name: 'bar', email: 'qux', foo: { bar: 'qux' } }

      rumPublicApi.setAccount(account)
      rumPublicApi.removeAccountProperty('foo')
      const accountClone = rumPublicApi.getAccount()
      expect(accountClone.foo).toBeUndefined()
    })
  })

  describe('addTiming', () => {
    let addTimingSpy: Mock<ReturnType<StartRum>['addTiming']>
    let displaySpy: Mock<() => void>
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      addTimingSpy = vi.fn()
      displaySpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addTiming: addTimingSpy,
        },
      }))
    })

    it('should add custom timings', async () => {
      const clock = mockClock()
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.addTiming('foo')
      await collectAsyncCalls(addTimingSpy, 1)

      expect(addTimingSpy).toHaveBeenCalledTimes(1)
      expect(addTimingSpy.mock.calls[0][0]).toEqual('foo')
      expect(addTimingSpy.mock.calls[0][1]).toBe(toTimeStamp(clock.relative(0)))
      expect(displaySpy).not.toHaveBeenCalled()
    })

    it('buffered calls should be replayed before microtasks scheduled after init', async () => {
      rumPublicApi.addTiming('before_init')
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)

      // Simulate user code scheduling a microtask right after init
      void Promise.resolve().then(() => rumPublicApi.addTiming('after_init'))

      await collectAsyncCalls(addTimingSpy, 2)

      expect(addTimingSpy.mock.calls[0][0]).toEqual('before_init')
      expect(addTimingSpy.mock.calls[1][0]).toEqual('after_init')
    })

    it('adds custom timing with provided time', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.addTiming('foo', 12)
      await collectAsyncCalls(addTimingSpy, 1)

      expect(addTimingSpy).toHaveBeenCalledTimes(1)
      expect(addTimingSpy.mock.calls[0][0]).toEqual('foo')
      expect(addTimingSpy.mock.calls[0][1]).toBe(12 as RelativeTime)
      expect(displaySpy).not.toHaveBeenCalled()
    })
  })

  describe('setViewLoadingTime', () => {
    let setLoadingTimeSpy: Mock<ReturnType<StartRum>['setLoadingTime']>
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      setLoadingTimeSpy = vi.fn()
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          setLoadingTime: setLoadingTimeSpy,
        },
      }))
    })

    it('should call setLoadingTime with timestamp', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)

      rumPublicApi.setViewLoadingTime()

      await collectAsyncCalls(setLoadingTimeSpy, 1)
      expect(setLoadingTimeSpy).toHaveBeenCalledExactlyOnceWith(expect.any(Number))
    })

    it('should not throw when called before init', () => {
      expect(() => rumPublicApi.setViewLoadingTime()).not.toThrow()

      expect(setLoadingTimeSpy).not.toHaveBeenCalled()
    })
  })

  describe('addFeatureFlagEvaluation', () => {
    it('should add feature flag evaluation when ff feature_flags enabled', async () => {
      const addFeatureFlagEvaluationSpy = vi.fn()
      const displaySpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addFeatureFlagEvaluation: addFeatureFlagEvaluationSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.addFeatureFlagEvaluation('feature', 'foo')
      await collectAsyncCalls(addFeatureFlagEvaluationSpy, 1)

      expect(addFeatureFlagEvaluationSpy).toHaveBeenCalledTimes(1)
      expect(addFeatureFlagEvaluationSpy.mock.calls[0]).toEqual(['feature', 'foo'])
      expect(displaySpy).not.toHaveBeenCalled()
    })
  })

  describe('stopSession', () => {
    it('calls stopSession on the startRum result', async () => {
      const stopSessionSpy = vi.fn()
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: {
          stopSession: stopSessionSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      rumPublicApi.stopSession()
      expect(stopSessionSpy).toHaveBeenCalled()
    })
  })

  describe('startView', () => {
    it('should call RUM results startView with the view name', async () => {
      const startViewSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startView: startViewSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startView('foo')
      const calls = await collectAsyncCalls(startViewSpy, 1)
      expect(calls[0][0]).toEqual({
        name: 'foo',
        service: undefined,
        version: undefined,
        handlingStack: expect.any(String),
      })
    })

    it('should call RUM results startView with the view options', async () => {
      const startViewSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startView: startViewSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startView({ name: 'foo', service: 'bar', version: 'baz', context: { foo: 'bar' } })
      const calls = await collectAsyncCalls(startViewSpy, 1)
      expect(calls[0][0]).toEqual({
        name: 'foo',
        service: 'bar',
        version: 'baz',
        context: { foo: 'bar' },
        handlingStack: expect.any(String),
      })
    })

    it('should ignore a non-string name and warn', async () => {
      const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
      const startViewSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startView: startViewSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startView({ name: { name: 'test' } } as any)
      const calls = await collectAsyncCalls(startViewSpy, 1)
      expect(calls[0][0].name).toBeUndefined()
      expect(displaySpy).toHaveBeenCalled()
    })

    it('should ignore a numeric name and warn', async () => {
      const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
      const startViewSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startView: startViewSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startView({ name: 123 } as any)
      const calls = await collectAsyncCalls(startViewSpy, 1)
      expect(calls[0][0].name).toBeUndefined()
      expect(displaySpy).toHaveBeenCalled()
    })

    it('should ignore a null name and warn', async () => {
      const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
      const startViewSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startView: startViewSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startView({ name: null } as any)
      const calls = await collectAsyncCalls(startViewSpy, 1)
      expect(calls[0][0].name).toBeUndefined()
      expect(displaySpy).toHaveBeenCalled()
    })
  })

  describe('recording', () => {
    let rumPublicApi: RumPublicApi
    let startRumSpy: ReturnType<typeof makeRumPublicApiWithDefaults>['startRumSpy']
    let recorderApi: {
      onRumStart: Mock<RecorderApi['onRumStart']>
      start: Mock
      stop: Mock
      getSessionReplayLink: Mock
    }

    beforeEach(() => {
      recorderApi = {
        onRumStart: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        getSessionReplayLink: vi.fn(),
      }
      ;({ rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({ recorderApi }))
    })

    it('is started with the default defaultPrivacyLevel', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      const calls = await collectAsyncCalls(recorderApi.onRumStart, 1)
      expect(calls[calls.length - 1][1].defaultPrivacyLevel).toBe(DefaultPrivacyLevel.MASK_USER_INPUT)
    })

    it('is started with the configured defaultPrivacyLevel', async () => {
      rumPublicApi.init({
        ...DEFAULT_INIT_CONFIGURATION,
        defaultPrivacyLevel: DefaultPrivacyLevel.MASK_USER_INPUT,
      })
      await collectAsyncCalls(startRumSpy, 1)
      expect(recorderApi.onRumStart.mock.lastCall![1].defaultPrivacyLevel).toBe(DefaultPrivacyLevel.MASK_USER_INPUT)
    })

    it('public api calls are forwarded to the recorder api', () => {
      rumPublicApi.startSessionReplayRecording()
      rumPublicApi.stopSessionReplayRecording()
      rumPublicApi.getSessionReplayLink()

      expect(recorderApi.start).toHaveBeenCalledTimes(1)
      expect(recorderApi.stop).toHaveBeenCalledTimes(1)
      expect(recorderApi.getSessionReplayLink).toHaveBeenCalledTimes(1)
    })

    it('is started with the default startSessionReplayRecordingManually', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      const calls = await collectAsyncCalls(recorderApi.onRumStart, 1)
      expect(calls[calls.length - 1][1].startSessionReplayRecordingManually).toBe(false)
    })

    it('is started with the configured startSessionReplayRecordingManually', async () => {
      rumPublicApi.init({
        ...DEFAULT_INIT_CONFIGURATION,
        startSessionReplayRecordingManually: false,
      })
      const calls = await collectAsyncCalls(recorderApi.onRumStart, 1)
      expect(calls[calls.length - 1][1].startSessionReplayRecordingManually).toBe(false)
    })
  })

  describe('startDurationVital', () => {
    it('should call startDurationVital on the startRum result', async () => {
      const startDurationVitalSpy = vi.fn()
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startDurationVital: startDurationVitalSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      rumPublicApi.startDurationVital('foo', { context: { foo: 'bar' }, description: 'description-value' })
      await collectAsyncCalls(startDurationVitalSpy, 1)
      expect(startDurationVitalSpy).toHaveBeenCalledWith(
        'foo',
        {
          vitalKey: undefined,
          description: 'description-value',
          context: { foo: 'bar' },
          handlingStack: expect.any(String),
        },
        expect.objectContaining({ relative: expect.any(Number), timeStamp: expect.any(Number) })
      )
    })
  })

  describe('stopDurationVital', () => {
    it('should call stopDurationVital with a name on the startRum result', async () => {
      const stopDurationVitalSpy = vi.fn()
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: {
          stopDurationVital: stopDurationVitalSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      rumPublicApi.startDurationVital('foo', { context: { foo: 'bar' }, description: 'description-value' })
      rumPublicApi.stopDurationVital('foo', { context: { foo: 'bar' }, description: 'description-value' })
      await collectAsyncCalls(stopDurationVitalSpy, 1)
      expect(stopDurationVitalSpy).toHaveBeenCalledWith(
        'foo',
        {
          vitalKey: undefined,
          description: 'description-value',
          context: { foo: 'bar' },
        },
        expect.objectContaining({ relative: expect.any(Number), timeStamp: expect.any(Number) })
      )
    })

    it('should call stopDurationVital with a vitalKey on the startRum result', async () => {
      const stopDurationVitalSpy = vi.fn()
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: {
          stopDurationVital: stopDurationVitalSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      rumPublicApi.startDurationVital('foo', {
        vitalKey: 'my-key',
        context: { foo: 'bar' },
        description: 'description-value',
      })
      rumPublicApi.stopDurationVital('foo', {
        vitalKey: 'my-key',
        context: { foo: 'bar' },
        description: 'description-value',
      })
      await collectAsyncCalls(stopDurationVitalSpy, 1)
      expect(stopDurationVitalSpy).toHaveBeenCalledWith(
        'foo',
        {
          vitalKey: 'my-key',
          description: 'description-value',
          context: { foo: 'bar' },
        },
        expect.objectContaining({ relative: expect.any(Number), timeStamp: expect.any(Number) })
      )
    })
  })

  describe('startAction / stopAction', () => {
    it('should call startAction and stopAction on the strategy', async () => {
      const clock = mockClock()

      const startActionSpy = vi.fn()
      const stopActionSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startAction: startActionSpy,
          stopAction: stopActionSpy,
        },
      })

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startAction('purchase', {
        type: ActionType.CUSTOM,
        context: { cart: 'abc' },
      })
      rumPublicApi.stopAction('purchase', {
        context: { total: 100 },
      })

      await collectAsyncCalls(stopActionSpy, 1)

      expect(startActionSpy).toHaveBeenCalledWith(
        'purchase',
        expect.objectContaining({
          type: ActionType.CUSTOM,
          context: { cart: 'abc' },
          actionKey: undefined,
        }),
        { relative: clock.relative(0), timeStamp: clock.timeStamp(0) }
      )
      expect(stopActionSpy).toHaveBeenCalledWith(
        'purchase',
        expect.objectContaining({
          context: { total: 100 },
          actionKey: undefined,
        }),
        { relative: clock.relative(0), timeStamp: clock.timeStamp(0) }
      )
    })

    it('should sanitize startAction and stopAction inputs', async () => {
      const startActionSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startAction: startActionSpy,
        },
      })

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startAction('action_name', {
        type: ActionType.CUSTOM,
        context: { count: 123, nested: { foo: 'bar' } } as any,
        actionKey: 'action_key',
      })

      await collectAsyncCalls(startActionSpy, 1)

      expect(startActionSpy.mock.calls[0][1]).toEqual(
        expect.objectContaining({
          type: ActionType.CUSTOM,
          context: { count: 123, nested: { foo: 'bar' } },
          actionKey: 'action_key',
        })
      )
    })
  })

  describe('startResource / stopResource', () => {
    it.each(['before', 'after'])('should preserve resource error details when stopped %s startup', async (timing) => {
      const clock = mockClock()
      const rawRumEvents: RawRumEvent[] = []
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults()
      startRumSpy.mockImplementation((...args) => {
        const result = startRum(...args)
        registerCleanupTask(result.stop)
        result.lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, ({ rawRumEvent }) => {
          rawRumEvents.push(rawRumEvent)
        })
        return result
      })

      if (timing === 'after') {
        rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
        await collectAsyncCalls(startRumSpy, 1)
        await waitNextMicrotask()
      }

      const url = 'https://api.example.com/save'
      const context = { attempt: 2 }
      const duration = 100 as Duration
      rumPublicApi.startResource(url, { method: 'POST' })
      clock.tick(duration)
      function triggerResourceError() {
        rumPublicApi.stopResource(url, { statusCode: 503, error: new Error('Request failed'), context })
      }
      triggerResourceError()

      clock.tick(ONE_SECOND)
      if (timing === 'before') {
        rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
        await collectAsyncCalls(startRumSpy, 1)
        await waitNextMicrotask()
      }

      const errors = rawRumEvents.filter((event) => event.type === RumEventType.ERROR)
      expect(errors).toHaveLength(1)
      expect(errors[0]).toEqual(
        expect.objectContaining({
          date: clock.timeStamp(duration),
          context,
          error: expect.objectContaining({
            message: 'Request failed',
            source: ErrorSource.NETWORK,
            resource: { url, method: 'POST', status_code: 503 },
            handling_stack: expect.stringMatching(/^HandlingStack: error\s+at triggerResourceError (.|\n)*$/),
          }),
        })
      )
      expect(rawRumEvents).toContainEqual(
        expect.objectContaining({
          type: RumEventType.RESOURCE,
          resource: expect.objectContaining({ url, duration: toServerDuration(duration), status_code: 503 }),
        })
      )
    })

    it('should call startResource and stopResource on the strategy', async () => {
      const clock = mockClock()

      const startResourceSpy = vi.fn()
      const stopResourceSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startResource: startResourceSpy,
          stopResource: stopResourceSpy,
        },
      })

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startResource('https://api.example.com/data', {
        type: ResourceType.FETCH,
        method: 'POST',
        context: { requestId: 'abc' },
        tracing: { traceId: '123', spanId: '456', rulePsr: 1 },
        includeInActivity: true,
      })
      rumPublicApi.stopResource('https://api.example.com/data', {
        type: ResourceType.XHR,
        statusCode: 200,
        size: 1024,
        context: { requestId: 'abc' },
        tracing: { traceId: '789', spanId: '012', rulePsr: 0.5 },
      })
      await collectAsyncCalls(stopResourceSpy, 1)

      expect(startResourceSpy).toHaveBeenCalledWith(
        'https://api.example.com/data',
        expect.objectContaining({
          type: ResourceType.FETCH,
          method: 'POST',
          context: { requestId: 'abc' },
          resourceKey: undefined,
          tracing: { traceId: '123', spanId: '456', rulePsr: 1 },
          includeInActivity: true,
        }),
        { relative: clock.relative(0), timeStamp: clock.timeStamp(0) }
      )
      expect(stopResourceSpy).toHaveBeenCalledWith(
        'https://api.example.com/data',
        expect.objectContaining({
          type: ResourceType.XHR,
          statusCode: 200,
          size: 1024,
          context: { requestId: 'abc' },
          resourceKey: undefined,
          tracing: { traceId: '789', spanId: '012', rulePsr: 0.5 },
          stopClocks: { relative: clock.relative(0), timeStamp: clock.timeStamp(0) },
          handlingStack: undefined,
        })
      )
    })

    it('should pass the original error to stopResource when an error is provided', async () => {
      const error = new Error('Request failed')
      const url = '/api/save'
      const context = { attempt: 2 }
      const stopResourceSpy = vi.fn<ReturnType<StartRum>['stopResource']>()
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: {
          stopResource: stopResourceSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)
      await waitNextMicrotask()

      expect(rumPublicApi.stopResource(url, { statusCode: 503, error, context })).toBeUndefined()

      expect(stopResourceSpy).toHaveBeenCalledExactlyOnceWith(
        url,
        expect.objectContaining({
          statusCode: 503,
          context,
          stopClocks: expect.any(Object),
          handlingStack: expect.any(String),
        })
      )
      expect(stopResourceSpy.mock.calls[0][1].error).toBe(error)
    })

    it('should capture the resource error handling stack at the call site', async () => {
      const stopResourceSpy = vi.fn<ReturnType<StartRum>['stopResource']>()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: { stopResource: stopResourceSpy },
      })

      function triggerResourceError() {
        rumPublicApi.stopResource('/api/save', { error: new Error('Request failed') })
      }

      triggerResourceError()
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(stopResourceSpy, 1)

      expect(stopResourceSpy.mock.calls[0][1].handlingStack).toMatch(
        /^HandlingStack: error\s+at triggerResourceError (.|\n)*$/
      )
    })

    it('should sanitize startResource and stopResource inputs', async () => {
      const startResourceSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          startResource: startResourceSpy,
        },
      })

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startResource('https://api.example.com/data', {
        type: ResourceType.XHR,
        method: 'GET',
        context: { count: 123, nested: { foo: 'bar' } },
        resourceKey: 'resource_key',
      })
      await collectAsyncCalls(startResourceSpy, 1)

      expect(startResourceSpy.mock.calls[0][1]).toEqual(
        expect.objectContaining({
          type: ResourceType.XHR,
          method: 'GET',
          context: { count: 123, nested: { foo: 'bar' } },
          resourceKey: 'resource_key',
          includeInActivity: undefined,
        })
      )
    })
  })

  describe('addDurationVital', () => {
    it('should call addDurationVital on the startRum result', async () => {
      const addDurationVitalSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addDurationVital: addDurationVitalSpy,
        },
      })
      const startTime = 1707755888000 as TimeStamp
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.addDurationVital('foo', {
        startTime,
        duration: 100,
        context: { foo: 'bar' },
        description: 'description-value',
      })
      await collectAsyncCalls(addDurationVitalSpy, 1)

      expect(addDurationVitalSpy).toHaveBeenCalledWith({
        id: expect.any(String),
        name: 'foo',
        startClocks: timeStampToClocks(startTime),
        duration: 100,
        context: { foo: 'bar' },
        description: 'description-value',
        handlingStack: expect.any(String),
        type: VitalType.DURATION,
      })
    })
  })

  describe('startOperation', () => {
    it('should call addOperationStepVital on the startRum result with start status', async () => {
      const addOperationStepVitalSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addOperationStepVital: addOperationStepVitalSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startOperation('foo', { operationKey: '00000000-0000-0000-0000-000000000000' })
      await collectAsyncCalls(addOperationStepVitalSpy, 1)
      expect(addOperationStepVitalSpy).toHaveBeenCalledWith(
        'foo',
        'start',
        {
          operationKey: '00000000-0000-0000-0000-000000000000',
          handlingStack: expect.any(String),
        },
        undefined,
        expect.any(Object)
      )
    })
  })

  describe('succeedOperation', () => {
    it('should call addOperationStepVital on the startRum result with end status', async () => {
      const addOperationStepVitalSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addOperationStepVital: addOperationStepVitalSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.succeedOperation('foo', { operationKey: '00000000-0000-0000-0000-000000000000' })
      await collectAsyncCalls(addOperationStepVitalSpy, 1)
      expect(addOperationStepVitalSpy).toHaveBeenCalledWith(
        'foo',
        'end',
        {
          operationKey: '00000000-0000-0000-0000-000000000000',
        },
        undefined,
        expect.any(Object)
      )
    })
  })

  describe('failOperation', () => {
    it('should call addOperationStepVital on the startRum result with end status and failure reason', async () => {
      const addOperationStepVitalSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addOperationStepVital: addOperationStepVitalSpy,
        },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.failOperation('foo', 'error', { operationKey: '00000000-0000-0000-0000-000000000000' })
      await collectAsyncCalls(addOperationStepVitalSpy, 1)
      expect(addOperationStepVitalSpy).toHaveBeenCalledWith(
        'foo',
        'end',
        { operationKey: '00000000-0000-0000-0000-000000000000' },
        'error',
        expect.any(Object)
      )
    })
  })

  describe('deprecated *FeatureOperation aliases', () => {
    it('startFeatureOperation should forward with start status and still expose a handlingStack', async () => {
      const addOperationStepVitalSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: { addOperationStepVital: addOperationStepVitalSpy },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.startFeatureOperation('foo')
      await collectAsyncCalls(addOperationStepVitalSpy, 1)
      expect(addOperationStepVitalSpy).toHaveBeenCalledWith(
        'foo',
        'start',
        { handlingStack: expect.any(String) },
        undefined,
        expect.any(Object)
      )
    })

    it('succeedFeatureOperation should forward with end status', async () => {
      const addOperationStepVitalSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: { addOperationStepVital: addOperationStepVitalSpy },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.succeedFeatureOperation('foo')
      await collectAsyncCalls(addOperationStepVitalSpy, 1)
      expect(addOperationStepVitalSpy).toHaveBeenCalledWith('foo', 'end', undefined, undefined, expect.any(Object))
    })

    it('failFeatureOperation should forward with end status and failure reason', async () => {
      const addOperationStepVitalSpy = vi.fn()
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: { addOperationStepVital: addOperationStepVitalSpy },
      })
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.failFeatureOperation('foo', 'error')
      await collectAsyncCalls(addOperationStepVitalSpy, 1)
      expect(addOperationStepVitalSpy).toHaveBeenCalledWith('foo', 'end', undefined, 'error', expect.any(Object))
    })
  })

  it('should provide sdk version', () => {
    const { rumPublicApi } = makeRumPublicApiWithDefaults()
    expect(rumPublicApi.version).toBe('test')
  })

  describe('setViewName', () => {
    let setViewNameSpy: Mock<ReturnType<StartRum>['setViewName']>
    let rumPublicApi: RumPublicApi

    beforeEach(() => {
      setViewNameSpy = vi.fn()
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          setViewName: setViewNameSpy,
        },
      }))
    })

    it('should set the view name', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.setViewName('foo')
      await collectAsyncCalls(setViewNameSpy, 1)

      expect(setViewNameSpy).toHaveBeenCalledWith('foo')
    })

    it('should ignore a non-string name and warn', async () => {
      const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      rumPublicApi.setViewName({ foo: 'bar' } as any)
      await collectAsyncCalls(setViewNameSpy, 1)

      expect(setViewNameSpy).toHaveBeenCalledWith(undefined as any)
      expect(displaySpy).toHaveBeenCalled()
    })
  })

  describe('set view specific context', () => {
    let rumPublicApi: RumPublicApi
    let setViewContextSpy: Mock<ReturnType<StartRum>['setViewContext']>
    let setViewContextPropertySpy: Mock<ReturnType<StartRum>['setViewContextProperty']>

    beforeEach(() => {
      setViewContextSpy = vi.fn()
      setViewContextPropertySpy = vi.fn()
      ;({ rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: {
          setViewContext: setViewContextSpy,
          setViewContextProperty: setViewContextPropertySpy,
        },
      }))
    })

    it('should set view specific context with setViewContext', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      /* eslint-disable @typescript-eslint/no-unsafe-call */
      ;(rumPublicApi as any).setViewContext({ foo: 'bar' })
      await collectAsyncCalls(setViewContextSpy, 1)

      expect(setViewContextSpy).toHaveBeenCalledWith({ foo: 'bar' })
    })

    it('should set view specific context with setViewContextProperty', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      /* eslint-disable @typescript-eslint/no-unsafe-call */
      ;(rumPublicApi as any).setViewContextProperty('foo', 'bar')
      await collectAsyncCalls(setViewContextPropertySpy, 1)

      expect(setViewContextPropertySpy).toHaveBeenCalledWith('foo', 'bar')
    })
  })

  describe('getViewContext', () => {
    let getViewContextSpy: Mock<ReturnType<StartRum>['getViewContext']>
    let rumPublicApi: RumPublicApi
    let startRumSpy: Mock<StartRum>

    beforeEach(() => {
      getViewContextSpy = vi.fn().mockImplementation(() => ({
        foo: 'bar',
      }))
      ;({ rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: {
          getViewContext: getViewContextSpy,
        },
      }))
    })

    it('should return the view context after init', async () => {
      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startRumSpy, 1)

      expect(rumPublicApi.getViewContext()).toEqual({ foo: 'bar' })
      expect(getViewContextSpy).toHaveBeenCalled()
    })

    it('should return an empty object before init', () => {
      expect(rumPublicApi.getViewContext()).toEqual({})
      expect(getViewContextSpy).not.toHaveBeenCalled()
    })
  })

  describe('it should pass down the sdk name to startRum', () => {
    it('should return the sdk name', async () => {
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        rumPublicApiOptions: {
          sdkName: 'rum-slim',
        },
      })

      rumPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      const calls = await collectAsyncCalls(startRumSpy, 1)
      const sdkName = calls[0][9]
      expect(sdkName).toBe('rum-slim')
    })
  })

  describe('plugin call queues', () => {
    function createPluginWithQueue() {
      const queue = new BufferedObservable<() => void>(500)
      const plugin: RumPlugin = { name: 'test-plugin', onInit: ({ registerCallQueue }) => registerCallQueue(queue) }
      return { plugin, queue }
    }

    it('runs plugin calls after the user and account set before start', async () => {
      const calls: string[] = []
      const { plugin, queue } = createPluginWithQueue()
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: {
          addAction: () => calls.push('rum:addAction'),
          userContext: buildUserContextManager(),
          accountContext: buildAccountContextManager(),
        },
      })
      const pluginCallSpy = vi.fn().mockImplementation(() => {
        calls.push('plugin')
        return { user: rumPublicApi.getUser(), account: rumPublicApi.getAccount() }
      })
      rumPublicApi.setUser({ id: 'u1' })
      rumPublicApi.setAccount({ id: 'a1' })
      rumPublicApi.addAction('x')
      queue.notify(pluginCallSpy)

      rumPublicApi.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] })
      await collectAsyncCalls(startRumSpy, 1)
      await collectAsyncCalls(pluginCallSpy, 1)

      expect(pluginCallSpy.mock.results[pluginCallSpy.mock.results.length - 1].value).toEqual({
        user: { id: 'u1' },
        account: { id: 'a1' },
      })
      expect(calls).toEqual(['rum:addAction', 'plugin'])
    })

    it('runs plugin calls after tracking consent is granted, and after the API calls made before start', async () => {
      const calls: string[] = []
      const { plugin, queue } = createPluginWithQueue()
      const pluginCallSpy = vi.fn().mockImplementation(() => calls.push('plugin'))
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: { addAction: () => calls.push('rum:addAction') },
      })
      queue.notify(pluginCallSpy)
      rumPublicApi.addAction('x')

      rumPublicApi.init({
        ...DEFAULT_INIT_CONFIGURATION,
        trackingConsent: TrackingConsent.NOT_GRANTED,
        plugins: [plugin],
      })
      await wait(20)

      expect(startRumSpy).not.toHaveBeenCalled()
      expect(calls).toEqual([])

      rumPublicApi.setTrackingConsent(TrackingConsent.GRANTED)
      await collectAsyncCalls(pluginCallSpy, 1)

      expect(calls).toEqual(['rum:addAction', 'plugin'])
    })

    it('runs plugin calls after the first startView() when views are tracked manually', async () => {
      const calls: string[] = []
      const { plugin, queue } = createPluginWithQueue()
      const pluginCallSpy = vi.fn().mockImplementation(() => calls.push('plugin'))
      const { rumPublicApi, startRumSpy } = makeRumPublicApiWithDefaults({
        startRumResult: { addAction: () => calls.push('rum:addAction') },
      })
      queue.notify(pluginCallSpy)
      rumPublicApi.addAction('x')

      rumPublicApi.init({ ...DEFAULT_INIT_CONFIGURATION, trackViewsManually: true, plugins: [plugin] })
      await wait(20)

      expect(startRumSpy).not.toHaveBeenCalled()
      expect(calls).toEqual([])

      rumPublicApi.startView('home')
      await collectAsyncCalls(pluginCallSpy, 1)

      expect(calls).toEqual(['rum:addAction', 'plugin'])
    })

    it('runs plugin calls after the API calls made before start when the event bridge is present', async () => {
      mockEventBridge()
      const calls: string[] = []
      const { plugin, queue } = createPluginWithQueue()
      const pluginCallSpy = vi.fn().mockImplementation(() => calls.push('plugin'))
      const { rumPublicApi } = makeRumPublicApiWithDefaults({
        startRumResult: { addAction: () => calls.push('rum:addAction') },
      })
      rumPublicApi.addAction('x')
      queue.notify(pluginCallSpy)

      rumPublicApi.init({ ...DEFAULT_INIT_CONFIGURATION, plugins: [plugin] })
      await collectAsyncCalls(pluginCallSpy, 1)

      expect(calls).toEqual(['rum:addAction', 'plugin'])
    })
  })
})

function makeRumPublicApiWithDefaults({
  recorderApi,
  profilerApi,
  startRumResult,
  rumPublicApiOptions = {},
}: {
  recorderApi?: Partial<RecorderApi>
  profilerApi?: Partial<ProfilerApi>
  startRumResult?: Partial<ReturnType<StartRum>>
  rumPublicApiOptions?: RumPublicApiOptions
} = {}) {
  const startRumSpy = replaceMockableWithSpy(startRum).mockImplementation(() => ({
    ...noopStartRum(),
    ...startRumResult,
  }))
  replaceMockableWithSpy(startTelemetry).mockImplementation(createFakeTelemetryObject)
  replaceMockable(startSessionManager, createStartSessionManagerMock())
  const rumPublicApi = makeRumPublicApi(
    { ...noopRecorderApi, ...recorderApi },
    { ...noopProfilerApi, ...profilerApi },
    rumPublicApiOptions
  )

  return {
    startRumSpy,
    rumPublicApi,
  }
}
