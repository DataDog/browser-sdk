import type { LoggerConfiguration, LogsInitConfiguration } from '@datadog/browser-logs'
import {
  LifeCycle,
  LifeCycleEventType,
  Logger,
  buildCommonContext,
  createHooks,
  startLogsEventCollection,
  startRUMInternalContext,
  startReportError,
  startSessionContext,
  startTrackingConsentContext,
  validateAndBuildLogsConfiguration,
} from '@datadog/browser-logs/internal'
import type { RumPlugin, RumPublicApi, RumPluginOnInitOptions } from '@datadog/browser-rum-core'
import {
  display,
  sanitize,
  sendToExtension,
  startAccountContextHook,
  startBufferingData,
  startGlobalContextHook,
  startUserContextHook,
} from '@datadog/browser-core'
import { monitor } from '@datadog/js-core/monitor'
import { BufferedObservable, ConsoleApiName, globalObject, noop } from '@datadog/js-core/util'
import { timeStampNow } from '@datadog/js-core/time'

const BUFFER_LIMIT = 500

/**
 * Options of {@link logsPlugin}. Every other Logs option comes from RUM's init configuration, except `plugins`,
 * which doesn't apply to the plugin.
 *
 * @experimental
 */
export type LogsPluginOptions = Pick<
  LogsInitConfiguration,
  'forwardErrorsToLogs' | 'forwardConsoleLogs' | 'forwardReports' | 'beforeSend' | 'service' | 'sessionSampleRate'
>

/**
 * A plugin that collects logs through the RUM browser SDK.
 *
 * @experimental
 */
export interface LogsRumPlugin extends RumPlugin {
  /** The default logger, like `DD_LOGS.logger`. */
  logger: Logger
  /** Creates a named logger, like `DD_LOGS.createLogger()`. */
  createLogger: (name: string, conf?: LoggerConfiguration) => Logger
}

type HandleLog = ReturnType<typeof startLogsEventCollection>['handleLog']

// Capture starts when the code loads, like standalone Logs, so no early data is missed
export const bufferedData = startBufferingData()

/**
 * Creates the Logs plugin, which runs Logs inside the RUM SDK and sends logs through RUM's
 * batch.
 *
 * Most of the Logs configuration comes from RUM's init configuration, plus the given options.
 * `service` defaults to RUM's `service`, then to RUM's `applicationId`. `sessionSampleRate`
 * defaults to RUM's `sessionSampleRate`, not to Logs' default of 100. RUM's `beforeSend` does
 * not apply to logs: use the `beforeSend` option instead.
 *
 * @experimental
 * @example
 * ```js
 * const logs = logsPlugin({ forwardConsoleLogs: ['error'] })
 * datadogRum.init({
 *   // ...
 *   plugins: [logs],
 * })
 * logs.logger.info('Hello from the Logs plugin')
 * ```
 */
export function logsPlugin(options: LogsPluginOptions = {}): LogsRumPlugin {
  // Runs before Logs validates the options, so an invalid value must not throw here
  bufferedData.restrictConsoleApis(
    options.forwardConsoleLogs === 'all'
      ? Object.values(ConsoleApiName)
      : Array.isArray(options.forwardConsoleLogs)
        ? options.forwardConsoleLogs
        : []
  )

  const callQueue = new BufferedObservable<() => void>(BUFFER_LIMIT)

  let publicApi: RumPublicApi
  let isTrackingConsentGranted: RumPluginOnInitOptions['isTrackingConsentGranted']

  // Swapped for the started one once RUM has started
  let handleLog: HandleLog = (logsMessage, logger, handlingStack) => {
    const commonContext = buildCommonContext()
    const date = timeStampNow()
    callQueue.notify(() => handleLog(logsMessage, logger, handlingStack, commonContext, date))
  }

  const forwardLog: HandleLog = (...params) => handleLog(...params)

  const logger = new Logger(forwardLog)

  return {
    name: 'logs',
    getConfigurationTelemetry: () => ({
      forward_errors_to_logs: options.forwardErrorsToLogs,
      forward_console_logs: options.forwardConsoleLogs,
      forward_reports: options.forwardReports,
      use_before_send: !!options.beforeSend,
      session_sample_rate: options.sessionSampleRate,
    }),
    logger,
    createLogger: monitor(
      (name, conf = {}) =>
        new Logger(forwardLog, sanitize(name), conf.handler, conf.level, sanitize(conf.context) as object)
    ),
    onInit(onInitOptions) {
      publicApi = onInitOptions.publicApi
      isTrackingConsentGranted = onInitOptions.isTrackingConsentGranted
      // Missing on older RUM versions: onRumStart then reports the version mismatch
      onInitOptions.registerCallQueue?.(callQueue)

      if ('DD_LOGS' in globalObject) {
        display.warn(
          'Both the Logs SDK (DD_LOGS) and the Logs plugin are loaded, so logs may be sent twice. Use only one of them.'
        )
      }
    },
    onRumStart({ sessionManager, startBatch }) {
      // RUM drains the call queue anyway, so the pre-start version would notify it again forever
      handleLog = noop

      if (!startBatch) {
        display.error('The Logs plugin needs the same version of the RUM SDK.')
        return
      }

      const rumInitConfiguration = publicApi.getInitConfiguration()!
      const configuration = validateAndBuildLogsConfiguration({
        ...rumInitConfiguration,
        ...options,
        service: options.service ?? rumInitConfiguration.service ?? rumInitConfiguration.applicationId,
        sessionSampleRate: options.sessionSampleRate ?? rumInitConfiguration.sessionSampleRate,
        beforeSend: options.beforeSend,
        plugins: undefined,
      })
      if (!configuration) {
        return
      }

      const hooks = createHooks()
      const lifeCycle = new LifeCycle()
      const reportError = startReportError(lifeCycle)
      const batch = startBatch('logs')
      lifeCycle.subscribe(LifeCycleEventType.LOG_COLLECTED, (log) => {
        sendToExtension('logs', log)
        batch.add(log)
      })

      const { assembleEventDefaults: assembleHook } = hooks
      startSessionContext(assembleHook, configuration, sessionManager)
      startAccountContextHook(assembleHook, () => publicApi.getAccount())
      startUserContextHook(assembleHook, configuration, sessionManager, () => publicApi.getUser())
      startGlobalContextHook(assembleHook, () => publicApi.getGlobalContext(), false)
      startRUMInternalContext(hooks, (startTime) => publicApi.getInternalContext(startTime))
      startTrackingConsentContext(hooks, { isGranted: isTrackingConsentGranted })

      handleLog = startLogsEventCollection(
        lifeCycle,
        hooks,
        configuration,
        buildCommonContext,
        bufferedData.observable,
        reportError
      ).handleLog
    },
  }
}
