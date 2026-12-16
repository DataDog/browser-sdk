import type { LoggerConfiguration, LogsInitConfiguration } from '@datadog/browser-logs'
import type { CommonContext } from '@datadog/browser-logs/internal'
import { Logger, buildCommonContext } from '@datadog/browser-logs/internal'
import type { RumPlugin } from '@datadog/browser-rum-core'
import { display, sanitize, startBufferingData } from '@datadog/browser-core'
import { BufferedObservable, ConsoleApiName, globalObject } from '@datadog/js-core/util'
import type { TimeStamp } from '@datadog/js-core/time'
import { timeStampNow } from '@datadog/js-core/time'

const BUFFER_LIMIT = 500

export type LogsPluginOptions = Pick<
  LogsInitConfiguration,
  'forwardErrorsToLogs' | 'forwardConsoleLogs' | 'forwardReports' | 'beforeSend' | 'service' | 'sessionSampleRate'
>

/**
 * A plugin that collects logs through the RUM browser SDK.
 *
 * @experimental
 */
export interface LogsPlugin extends RumPlugin {
  logger: Logger
  createLogger: (name: string, conf?: LoggerConfiguration) => Logger
}

type HandleLog = (...args: [...Parameters<ConstructorParameters<typeof Logger>[0]>, CommonContext?, TimeStamp?]) => void

// Capture starts when the code loads, like standalone Logs, so no early data is missed
// eslint-disable-next-line local-rules/disallow-side-effects
export const bufferedData = startBufferingData()

export function logsPlugin(options: LogsPluginOptions = {}): LogsPlugin {
  bufferedData.restrictConsoleApis(
    options.forwardConsoleLogs === 'all' ? Object.values(ConsoleApiName) : (options.forwardConsoleLogs ?? [])
  )

  const callQueue = new BufferedObservable<() => void>(BUFFER_LIMIT)

  // Swapped for the started one once RUM has started
  // eslint-disable-next-line prefer-const
  let handleLog: HandleLog = (logsMessage, logger, handlingStack) => {
    const commonContext = buildCommonContext()
    const date = timeStampNow()
    callQueue.notify(() => handleLog(logsMessage, logger, handlingStack, commonContext, date))
  }

  const logger = new Logger((...params) => handleLog(...params))

  return {
    name: 'logs',
    logger,
    createLogger: (name, conf = {}) =>
      new Logger(
        (...params) => handleLog(...params),
        sanitize(name),
        conf.handler,
        conf.level,
        sanitize(conf.context) as object
      ),
    onInit({ registerCallQueue }) {
      registerCallQueue(callQueue)

      if ('DD_LOGS' in globalObject) {
        display.warn(
          'Both the Logs SDK (DD_LOGS) and the Logs plugin are loaded, so logs may be sent twice. Use only one of them.'
        )
      }
    },
  }
}
