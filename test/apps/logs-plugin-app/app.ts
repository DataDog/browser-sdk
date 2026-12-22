import { datadogRum } from '@datadog/browser-rum'
import type { LogsPluginOptions, LogsRumPlugin } from '@datadog/browser-plugin-logs'
import { logsPlugin } from '@datadog/browser-plugin-logs'

declare global {
  interface Window {
    RUM_CONFIGURATION?: any
    LOGS_PLUGIN_OPTIONS?: LogsPluginOptions
    LOGS_PLUGIN?: LogsRumPlugin
  }
}

window.LOGS_PLUGIN = logsPlugin(window.LOGS_PLUGIN_OPTIONS)
datadogRum.init({ ...window.RUM_CONFIGURATION, plugins: [window.LOGS_PLUGIN] })
