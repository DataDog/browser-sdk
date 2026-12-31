import type { LogsPluginOptions, LogsRumPlugin } from '@datadog/browser-plugin-logs'
import { test, expect } from '@playwright/test'
import { createTest, html } from '../../lib/framework'

declare global {
  interface Window {
    LOGS_PLUGIN?: LogsRumPlugin
  }
}

function withPluginOptions(options: LogsPluginOptions) {
  return html`<script>
    window.LOGS_PLUGIN_OPTIONS = ${JSON.stringify(options)}
  </script>`
}

test.describe('logs plugin', () => {
  createTest('send logs through RUM with the RUM context')
    .withRum({ service: 'rum-service' })
    .withApp('logs-plugin-app')
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.LOGS_PLUGIN!.logger.info('plugin log')
      })
      await flushEvents()

      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.rumViewEvents.length).toBeGreaterThan(0)
      const view = intakeRegistry.rumViewEvents[0]
      expect(intakeRegistry.logsEvents[0]).toMatchObject({
        message: 'plugin log',
        status: 'info',
        service: 'rum-service',
        session_id: view.session.id,
        view: { id: view.view.id },
      })
    })

  createTest('send console errors with forwardConsoleLogs set to ["error"]')
    .withRum()
    .withHead(withPluginOptions({ forwardConsoleLogs: ['error'] }))
    .withApp('logs-plugin-app')
    .run(async ({ intakeRegistry, flushEvents, page, withBrowserLogs }) => {
      await page.evaluate(() => {
        console.error('boom')
      })
      await flushEvents()

      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].message).toBe('boom')
      withBrowserLogs((browserLogs) => {
        expect(browserLogs.map((log) => log.message)).toEqual(['boom'])
      })
    })
})
