import { describe, expect, it, vi } from 'vitest'
import { display } from '@datadog/browser-core'
import {
  MOCK_SESSION_ID,
  createSessionManagerMockWithSampleRate,
  mockClock,
  registerCleanupTask,
} from '@datadog/browser-core/test'
import type { Context } from '@datadog/js-core/util'
import { BufferedObservable, ConsoleApiName } from '@datadog/js-core/util'
import type { OnRumStartOptions, RumPluginOnInitOptions } from '@datadog/browser-rum-core'
import type { LogsPluginOptions } from './logsPlugin'
import { bufferedData, logsPlugin } from './logsPlugin'

interface SetupOptions {
  rumInit?: Record<string, unknown>
  isTrackingConsentGranted?: () => boolean
}

function setup(
  options?: LogsPluginOptions,
  { rumInit = {}, isTrackingConsentGranted = () => true }: SetupOptions = {}
) {
  const plugin = logsPlugin(options)
  const registerCallQueue = vi.fn<(queue: BufferedObservable<() => void>) => void>()
  const publicApi = {
    getInitConfiguration: () => ({ clientToken: 'xxx', applicationId: 'app-id', ...rumInit }),
    getUser: () => ({ id: 'user-id' }),
    getAccount: () => ({ id: 'account-id' }),
    getGlobalContext: () => ({ foo: 'bar' }),
    getInternalContext: () => ({ application_id: 'app-id', view: { id: 'view-id' } }),
  }
  void plugin.onInit!({ registerCallQueue, publicApi, isTrackingConsentGranted } as unknown as RumPluginOnInitOptions)

  const queuedCalls: Array<() => void> = []
  registerCallQueue.mock.calls[0]?.[0].subscribe((call) => queuedCalls.push(call))

  const add = vi.fn<(event: Context) => void>()
  const startBatch = vi.fn(() => ({ add }))
  const sessionManager = createSessionManagerMockWithSampleRate(100)
  const start = () => plugin.onRumStart!({ sessionManager, startBatch } as unknown as OnRumStartOptions)

  return { plugin, registerCallQueue, queuedCalls, add, startBatch, start }
}

describe('logsPlugin', () => {
  it('should register a call queue in onInit', () => {
    const { registerCallQueue } = setup()

    expect(registerCallQueue).toHaveBeenCalledTimes(1)
    expect(registerCallQueue.mock.calls[0][0]).toBeInstanceOf(BufferedObservable)
  })

  it('should queue logger calls until RUM starts', async () => {
    const { plugin, queuedCalls } = setup()

    plugin.logger.info('foo')
    await Promise.resolve()

    expect(queuedCalls).toHaveLength(1)
  })

  it('should return a named logger from createLogger', async () => {
    const { plugin, queuedCalls } = setup()

    const logger = plugin.createLogger('checkout')
    logger.info('foo')
    await Promise.resolve()

    expect(logger.getContext()).toEqual({ logger: { name: 'checkout' } })
    expect(queuedCalls).toHaveLength(1)
  })

  it('should warn when DD_LOGS is on the page', () => {
    const warn = vi.spyOn(display, 'warn').mockImplementation(() => undefined)
    ;(window as any).DD_LOGS = {}
    registerCleanupTask(() => {
      delete (window as any).DD_LOGS
    })

    setup()

    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain('DD_LOGS')
  })

  it('should stop listening to console levels it does not forward', () => {
    const restrictConsoleApis = vi.spyOn(bufferedData, 'restrictConsoleApis')

    logsPlugin({ forwardConsoleLogs: ['error'] })

    expect(restrictConsoleApis).toHaveBeenCalledWith(['error'])
  })

  it('should stop listening to all console levels by default', () => {
    const restrictConsoleApis = vi.spyOn(bufferedData, 'restrictConsoleApis')

    logsPlugin()

    expect(restrictConsoleApis).toHaveBeenCalledWith([])
  })

  it('should keep all console levels when forwarding all', () => {
    const restrictConsoleApis = vi.spyOn(bufferedData, 'restrictConsoleApis')

    logsPlugin({ forwardConsoleLogs: 'all' })

    expect(restrictConsoleApis).toHaveBeenCalledWith(Object.values(ConsoleApiName))
  })

  it('should stop listening to all console levels when forwardConsoleLogs is invalid', () => {
    const restrictConsoleApis = vi.spyOn(bufferedData, 'restrictConsoleApis')

    expect(() => logsPlugin({ forwardConsoleLogs: true as any })).not.toThrow()

    expect(restrictConsoleApis).toHaveBeenCalledWith([])
  })

  it('should not throw in onInit when RUM has no registerCallQueue', () => {
    const plugin = logsPlugin()

    expect(() => plugin.onInit!({ publicApi: {} } as unknown as RumPluginOnInitOptions)).not.toThrow()
  })

  describe('onRumStart', () => {
    describe.each([
      {
        title: 'without startBatch',
        options: {},
        withStartBatch: false,
        expectedError: 'same version of the RUM SDK',
      },
      {
        title: 'with an invalid option',
        options: { sessionSampleRate: 'x' as any },
        withStartBatch: true,
        expectedError: '"sessionSampleRate" must be a number between 0 and 100',
      },
    ])('$title', ({ options, withStartBatch, expectedError }) => {
      it('should report the error and not queue logger calls once RUM drained the queue', async () => {
        const error = vi.spyOn(display, 'error').mockImplementation(() => undefined)
        const { plugin, registerCallQueue, add, startBatch } = setup(options)

        plugin.onRumStart!({
          sessionManager: createSessionManagerMockWithSampleRate(100),
          startBatch: withStartBatch ? startBatch : undefined,
        } as unknown as OnRumStartOptions)
        expect(error).toHaveBeenCalledTimes(1)
        expect(error.mock.calls[0][0]).toContain(expectedError)
        const queue = registerCallQueue.mock.calls[0][0]
        const runCall = vi.fn((call: () => void) => call())
        queue.subscribe(runCall)
        queue.unbuffer()
        await Promise.resolve()

        plugin.logger.info('foo')

        expect(runCall).not.toHaveBeenCalled()
        expect(add).not.toHaveBeenCalled()
      })
    })

    it('should send logger calls through the RUM batch', () => {
      const { plugin, add, startBatch, start } = setup()
      start()

      plugin.logger.info('foo')

      expect(startBatch).toHaveBeenCalledWith('logs')
      expect(add).toHaveBeenCalledTimes(1)
      expect(add.mock.calls[0][0]).toMatchObject({
        message: 'foo',
        status: 'info',
        session_id: MOCK_SESSION_ID,
        application_id: 'app-id',
        view: { id: 'view-id' },
      })
    })

    it('should run the queued calls with their call-time context and date', async () => {
      const clock = mockClock()
      const originalUrl = window.location.href
      registerCleanupTask(() => history.replaceState(null, '', originalUrl))
      history.replaceState(null, '', '/call-time-url')
      const callTimeUrl = window.location.href
      const { plugin, queuedCalls, add, start } = setup()

      plugin.logger.info('foo')
      await Promise.resolve()
      clock.tick(4000)
      history.replaceState(null, '', '/start-time-url')
      start()
      queuedCalls.forEach((call) => call())

      expect(add).toHaveBeenCalledTimes(1)
      expect(add.mock.calls[0][0].date).toBe(clock.timeStamp(0))
      expect((add.mock.calls[0][0] as any).view.url).toBe(callTimeUrl)
    })

    it("should take RUM's options after Remote Configuration", () => {
      const { plugin, add, start } = setup({}, { rumInit: { env: 'prod', version: '1.2' } })
      start()

      plugin.logger.info('foo')

      expect(add.mock.calls[0][0].ddtags).toContain('env:prod')
      expect(add.mock.calls[0][0].ddtags).toContain('version:1.2')
    })

    it.each([
      { title: 'the plugin service', options: { service: 'plugin' }, rumInit: { service: 'rum' }, expected: 'plugin' },
      { title: "RUM's service", options: {}, rumInit: { service: 'rum' }, expected: 'rum' },
      { title: 'the applicationId', options: {}, rumInit: {}, expected: 'app-id' },
    ])('should use $title as the service', ({ options, rumInit, expected }) => {
      const { plugin, add, start } = setup(options, { rumInit })
      start()

      plugin.logger.info('foo')

      expect(add.mock.calls[0][0].service).toBe(expected)
    })

    it('should apply the plugin sessionSampleRate', () => {
      const { plugin, add, start } = setup({ sessionSampleRate: 0 }, { rumInit: { sessionSampleRate: 100 } })
      start()

      plugin.logger.info('foo')

      expect(add).not.toHaveBeenCalled()
    })

    it("should ignore RUM's beforeSend and apply the plugin's", () => {
      const rumBeforeSend = vi.fn(() => true)
      const beforeSend = vi.fn(() => false)
      const { plugin, add, start } = setup({ beforeSend }, { rumInit: { beforeSend: rumBeforeSend } })
      start()

      plugin.logger.info('foo')

      expect(beforeSend).toHaveBeenCalledTimes(1)
      expect(rumBeforeSend).not.toHaveBeenCalled()
      expect(add).not.toHaveBeenCalled()
    })

    it("should add the user, the account and RUM's global context", () => {
      const { plugin, add, start } = setup()
      start()

      plugin.logger.info('foo')

      expect(add.mock.calls[0][0]).toMatchObject({ usr: { id: 'user-id' }, account: { id: 'account-id' }, foo: 'bar' })
    })

    it('should not send logs without tracking consent', () => {
      const { plugin, add, start } = setup({}, { isTrackingConsentGranted: () => false })
      start()

      plugin.logger.info('foo')

      expect(add).not.toHaveBeenCalled()
    })

    it('should send each log to the extension', () => {
      const callback = vi.fn()
      ;(window as any).__ddBrowserSdkExtensionCallback = callback
      registerCleanupTask(() => {
        delete (window as any).__ddBrowserSdkExtensionCallback
      })
      const { plugin, start } = setup()
      start()

      plugin.logger.info('foo')

      expect(callback).toHaveBeenCalledWith({ type: 'logs', payload: expect.objectContaining({ message: 'foo' }) })
    })
  })

  it('should report its options in the configuration telemetry', () => {
    const beforeSend = () => true
    const { plugin } = setup({
      forwardErrorsToLogs: true,
      forwardConsoleLogs: ['error'],
      forwardReports: 'all',
      beforeSend,
      sessionSampleRate: 50,
    })

    expect(plugin.getConfigurationTelemetry!()).toEqual({
      forward_errors_to_logs: true,
      forward_console_logs: ['error'],
      forward_reports: 'all',
      use_before_send: true,
      session_sample_rate: 50,
    })
  })
})
