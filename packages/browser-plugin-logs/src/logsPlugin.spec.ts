import { describe, expect, it, vi } from 'vitest'
import { display } from '@datadog/browser-core'
import { registerCleanupTask } from '@datadog/browser-core/test'
import { BufferedObservable, ConsoleApiName } from '@datadog/js-core/util'
import type { RumPluginOnInitOptions } from '@datadog/browser-rum-core'
import type { LogsPluginOptions } from './logsPlugin'
import { bufferedData, logsPlugin } from './logsPlugin'

function setup(options?: LogsPluginOptions) {
  const plugin = logsPlugin(options)
  const registerCallQueue = vi.fn<(queue: BufferedObservable<() => void>) => void>()
  void plugin.onInit!({ registerCallQueue } as unknown as RumPluginOnInitOptions)

  const queuedCalls: Array<() => void> = []
  registerCallQueue.mock.calls[0]?.[0].subscribe((call) => queuedCalls.push(call))

  return { plugin, registerCallQueue, queuedCalls }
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

  it('should keep all console levels when forwarding all', () => {
    const restrictConsoleApis = vi.spyOn(bufferedData, 'restrictConsoleApis')

    logsPlugin({ forwardConsoleLogs: 'all' })

    expect(restrictConsoleApis).toHaveBeenCalledWith(Object.values(ConsoleApiName))
  })
})
