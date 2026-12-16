import { ONE_HOUR, ONE_MINUTE } from '@datadog/js-core/time'
import { SESSION_EXPIRATION_DELAY } from '@datadog/browser-core'
import type { LogsRumPlugin, LogsPluginOptions } from '@datadog/browser-plugin-logs'
import { test, expect } from '@playwright/test'
import { DEFAULT_REQUEST_ERROR_RESPONSE_LENGTH_LIMIT } from '../../../packages/browser-logs/src/domain/networkError/networkErrorCollection'
import { createTest, createWorker, html, npmSetup } from '../lib/framework'
import { APPLICATION_ID } from '../lib/helpers/configuration'

const UNREACHABLE_URL = 'http://localhost:9999/unreachable'

declare global {
  interface Window {
    myServiceWorker: ServiceWorkerRegistration
    myWorker?: Worker
    DD_WASM_PLUGIN?: () => { name: string }
    DD_LOGS_PLUGIN?: (options?: LogsPluginOptions) => LogsRumPlugin
    logsPlugin?: LogsRumPlugin
  }
}

test.describe('logs', () => {
  test.describe('service workers', () => {
    createTest('service worker with worker logs - esm')
      .withWorker(createWorker().withLogs())
      .run(async ({ flushEvents, intakeRegistry, browserName, evaluateInWorker }) => {
        test.skip(browserName !== 'chromium', 'Non-Chromium browsers do not support ES modules in Service Workers')

        await evaluateInWorker(() => {
          self.DD_LOGS!.logger.log('Some message')
        })

        await flushEvents()

        expect(intakeRegistry.logsRequests).toHaveLength(1)
        expect(intakeRegistry.logsEvents[0].message).toBe('Some message')
        expect(intakeRegistry.logsEvents[0].session_id).toBeDefined()
      })

    createTest('service worker with worker logs - importScripts')
      .withWorker(createWorker({ importScripts: true }).withLogs())
      .run(async ({ flushEvents, intakeRegistry, browserName, evaluateInWorker }) => {
        test.skip(
          browserName === 'webkit',
          'BrowserStack overrides the localhost URL with bs-local.com and cannot be used to install a Service Worker'
        )

        await evaluateInWorker(() => {
          self.DD_LOGS!.logger.log('Other message')
        })

        await flushEvents()

        expect(intakeRegistry.logsRequests).toHaveLength(1)
        expect(intakeRegistry.logsEvents[0].message).toBe('Other message')
        expect(intakeRegistry.logsEvents[0].session_id).toBeDefined()
      })

    createTest('service worker console forwarding')
      .withWorker(createWorker({ importScripts: true }).withLogs({ forwardConsoleLogs: 'all' }))
      .run(async ({ flushEvents, intakeRegistry, evaluateInWorker, browserName }) => {
        test.skip(
          browserName === 'webkit',
          'BrowserStack overrides the localhost URL with bs-local.com and cannot be used to install a Service Worker'
        )

        await evaluateInWorker(() => {
          console.log('SW console log test')
        })

        await flushEvents()

        // Expect logs for console, error, and report events from service worker
        expect(intakeRegistry.logsRequests).toHaveLength(1)
        expect(intakeRegistry.logsEvents[0].message).toBe('SW console log test')
        expect(intakeRegistry.logsEvents[0].session_id).toBeDefined()
      })
  })

  createTest('send logs')
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.DD_LOGS!.logger.log('hello')
      })
      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].message).toBe('hello')
    })

  createTest('send logs with read-only fetch')
    .withSetup(npmSetup)
    .withHead(html`
      <script>
        Object.defineProperty(window, 'fetch', { writable: false, configurable: false })
      </script>
    `)
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.DD_LOGS!.logger.log('hello with read-only fetch')
      })
      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].message).toBe('hello with read-only fetch')
    })

  createTest('display logs in the console')
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, page, withBrowserLogs }) => {
      await page.evaluate(() => {
        window.DD_LOGS!.logger.setHandler('console')
        window.DD_LOGS!.logger.warn('hello')
      })
      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(0)

      withBrowserLogs((logs) => {
        expect(logs).toHaveLength(1)
        expect(logs[0].level).toBe('warning')
        expect(logs[0].message).not.toEqual(expect.stringContaining('Datadog Browser SDK'))
        expect(logs[0].message).toEqual(expect.stringContaining('hello'))
      })
    })

  createTest('send console errors with forwardConsoleLogs set to ["error"]')
    .withLogs({ forwardConsoleLogs: ['error'] })
    .run(async ({ intakeRegistry, flushEvents, page, withBrowserLogs }) => {
      await page.evaluate(() => {
        console.error('oh snap')
      })
      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].message).toBe('oh snap')
      withBrowserLogs((browserLogs) => {
        expect(browserLogs).toHaveLength(1)
      })
    })

  createTest('send XHR network errors')
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, withBrowserLogs, page }) => {
      await page.evaluate(
        (unreachableUrl) =>
          new Promise<void>((resolve) => {
            const xhr = new XMLHttpRequest()
            xhr.addEventListener('error', () => resolve())
            xhr.open('GET', unreachableUrl)
            xhr.send()
          }),
        UNREACHABLE_URL
      )

      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].message).toBe(`XHR error GET ${UNREACHABLE_URL}`)
      expect(intakeRegistry.logsEvents[0].origin).toBe('network')

      withBrowserLogs((browserLogs) => {
        // Some browser report two errors:
        // * failed to load resource
        // * blocked by CORS policy
        expect(browserLogs.length).toBeGreaterThanOrEqual(1)
      })
    })

  createTest('send fetch network errors')
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, page, withBrowserLogs }) => {
      await page.evaluate((unreachableUrl) => fetch(unreachableUrl).catch(() => undefined), UNREACHABLE_URL)

      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].message).toBe(`Fetch error GET ${UNREACHABLE_URL}`)
      expect(intakeRegistry.logsEvents[0].origin).toBe('network')

      withBrowserLogs((browserLogs) => {
        // Some browser report two errors:
        // * failed to load resource
        // * blocked by CORS policy
        expect(browserLogs.length).toBeGreaterThanOrEqual(1)
      })
    })

  createTest('do not send XHR network errors for aborted requests')
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            const xhr = new XMLHttpRequest()
            xhr.addEventListener('loadend', () => resolve())
            xhr.open('GET', '/')
            xhr.send()
            xhr.abort()
          })
      )

      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(0)
    })

  createTest('do not send fetch network errors for aborted requests')
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        const controller = new AbortController()
        const p = fetch('/', { signal: controller.signal }).catch(() => undefined)
        controller.abort()
        return p
      })

      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(0)
    })

  createTest('keep only the first bytes of the response')
    .withLogs()
    .run(async ({ intakeRegistry, baseUrl, servers, flushEvents, page, withBrowserLogs, browserName }) => {
      await page.evaluate(() => fetch('/throw-large-response'))

      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].message).toBe(`Fetch error GET ${new URL('/throw-large-response', baseUrl)}`)
      expect(intakeRegistry.logsEvents[0].origin).toBe('network')

      const ellipsisSize = 3
      expect(intakeRegistry.logsEvents[0].error?.stack).toHaveLength(
        DEFAULT_REQUEST_ERROR_RESPONSE_LENGTH_LIMIT + ellipsisSize
      )

      expect(servers.base.app.getLargeResponseWroteSize()).toBeGreaterThanOrEqual(
        DEFAULT_REQUEST_ERROR_RESPONSE_LENGTH_LIMIT
      )

      withBrowserLogs((browserLogs) => {
        if (browserName === 'firefox') {
          // Firefox does not report the error message
          expect(browserLogs).toHaveLength(0)
        } else {
          expect(browserLogs).toHaveLength(1)
          expect(browserLogs[0].message).toContain('the server responded with a status of 500')
        }
      })
    })

  createTest('track fetch error')
    .withLogs()
    .run(async ({ intakeRegistry, baseUrl, flushEvents, flushBrowserLogs, page }) => {
      await page.evaluate(
        (unreachableUrl) =>
          new Promise<void>((resolve) => {
            let count = 0
            fetch('/throw')
              .then(() => (count += 1))
              .catch((err) => console.error(err))
            fetch('/unknown')
              .then(() => (count += 1))
              .catch((err) => console.error(err))
            fetch(unreachableUrl).catch(() => (count += 1))
            fetch('/ok')
              .then(() => (count += 1))
              .catch((err) => console.error(err))

            const interval = setInterval(() => {
              if (count === 4) {
                clearInterval(interval)
                resolve()
              }
            }, 500)
          }),
        UNREACHABLE_URL
      )

      flushBrowserLogs()
      await flushEvents()

      expect(intakeRegistry.logsEvents).toHaveLength(2)

      const unreachableRequest = intakeRegistry.logsEvents.find((log) => log.http!.url.includes('/unreachable'))!
      const throwRequest = intakeRegistry.logsEvents.find((log) => log.http!.url.includes('/throw'))!

      expect(throwRequest.message).toEqual(`Fetch error GET ${new URL('/throw', baseUrl)}`)
      expect(throwRequest.http!.status_code).toEqual(500)
      expect(throwRequest.error!.stack).toMatch(/Server error/)

      expect(unreachableRequest.message).toEqual(`Fetch error GET ${UNREACHABLE_URL}`)
      expect(unreachableRequest.http!.status_code).toEqual(0)
      expect(unreachableRequest.error!.stack).toContain('TypeError')
    })

  createTest('send runtime errors happening before initialization')
    .withLogs()
    .withLogsInit((configuration) => {
      // Use a setTimeout to:
      // * have a constant stack trace regardless of the setup used
      // * avoid the exception to be swallowed by the `onReady` logic
      setTimeout(() => {
        throw new Error('oh snap')
      })
      // Simulate a late initialization of the RUM SDK
      setTimeout(() => window.DD_LOGS!.init(configuration))
    })
    .run(async ({ intakeRegistry, flushEvents, withBrowserLogs }) => {
      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].message).toBe('oh snap')
      withBrowserLogs((browserLogs) => {
        expect(browserLogs).toHaveLength(1)
      })
    })

  createTest('send WebAssembly runtime errors with module metadata')
    .withSetup(npmSetup)
    .withLogs()
    .withWasmUnsafeEval()
    .withLogsInit((configuration) => {
      // The wasm plugin is only available in the npm setup, where the SDK and the plugin share
      // the same browser-core instance (and thus the same wasm module registry).
      configuration.plugins = [window.DD_WASM_PLUGIN!()]
      window.DD_LOGS!.init(configuration)
    })
    .run(async ({ baseUrl, intakeRegistry, flushEvents, page, withBrowserLogs }) => {
      test.skip(
        test.info().project.name === 'webkit' || test.info().project.name === 'chromium-pinned',
        'These browser versions do not expose uncaught WebAssembly traps through the runtime error event'
      )

      await page.evaluate(async () => {
        const { instance } = await WebAssembly.instantiateStreaming(fetch('/test-module.wasm'))

        // Schedule the trap outside page.evaluate() so it is reported through
        // the browser's uncaught runtime-error path.
        setTimeout(() => (instance.exports.run as () => void)())
      })

      await flushEvents()
      const expectedWasmModules = [
        { url: new URL('/test-module.wasm', baseUrl).href, build_id: 'abcd', debug_info_type: 'dwarf' },
      ]

      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].error?.source_type).toBe('browser+wasm')
      expect(intakeRegistry.logsEvents[0].error?.wasm_modules).toEqual(expectedWasmModules)
      withBrowserLogs((browserLogs) => {
        expect(browserLogs).toHaveLength(1)
      })
    })

  createTest('send WebAssembly source map metadata')
    .withSetup(npmSetup)
    .withLogs()
    .withWasmUnsafeEval()
    .withLogsInit((configuration) => {
      configuration.plugins = [window.DD_WASM_PLUGIN!()]
      window.DD_LOGS!.init(configuration)
    })
    .run(async ({ baseUrl, intakeRegistry, flushEvents, page, withBrowserLogs }) => {
      test.skip(
        test.info().project.name === 'webkit' || test.info().project.name === 'chromium-pinned',
        'These browser versions do not expose uncaught WebAssembly traps through the runtime error event'
      )

      await page.evaluate(async () => {
        const { instance } = await WebAssembly.instantiateStreaming(fetch('/test-module-sourcemap.wasm'))
        setTimeout(() => (instance.exports.run as () => void)())
      })

      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].error?.source_type).toBe('browser+wasm')
      expect(intakeRegistry.logsEvents[0].error?.wasm_modules).toEqual([
        {
          url: new URL('/test-module-sourcemap.wasm', baseUrl).href,
          build_id: '',
          debug_info_type: 'sourcemap',
        },
      ])
      withBrowserLogs((browserLogs) => {
        expect(browserLogs).toHaveLength(1)
      })
    })

  createTest('add RUM internal context to logs')
    .withRum()
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.DD_LOGS!.logger.log('hello')
      })
      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].view.id).toBeDefined()
      expect(intakeRegistry.logsEvents[0].application_id).toBe(APPLICATION_ID)
    })

  createTest('add default tags to logs')
    .withLogs({
      service: 'foo',
      env: 'dev',
      version: '1.0.0',
    })
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.DD_LOGS!.logger.log('hello world!')
      })
      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].ddtags).toMatch(/sdk_version:(.*),env:dev,service:foo,version:1.0.0$/)
    })

  createTest('add tags to the logger')
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.DD_LOGS!.logger.addTag('planet', 'mars')
        window.DD_LOGS!.logger.log('hello world!')
      })

      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].ddtags).toMatch(/sdk_version:(.*),planet:mars$/)
    })

  createTest('ignore tags from message context and logger context')
    .withLogs()
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.DD_LOGS!.logger.setContextProperty('ddtags', 'planet:mars')
        window.DD_LOGS!.logger.log('hello world!', { ddtags: 'planet:earth' })
      })

      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].ddtags).toMatch(/sdk_version:(.*)$/)
    })

  createTest('allow to modify events')
    .withLogs({
      beforeSend: (event) => {
        event.foo = 'bar'
        return true
      },
    })
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.DD_LOGS!.logger.log('hello', {})
      })
      await flushEvents()
      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].foo).toBe('bar')
    })

  test.describe('session expiration', () => {
    createTest('logs should keep being sent forever, even long after the session has expired')
      .withLogs()
      .withMockClock()
      .run(async ({ intakeRegistry, flushEvents, page }) => {
        // Logs should keep being sent indefinitely, with or without a session attached, even
        // long after the session has expired.

        // Let the session expire from inactivity (no click/scroll/keydown/touch).
        await page.clock.fastForward(SESSION_EXPIRATION_DELAY + ONE_MINUTE)

        await page.evaluate(() => {
          window.DD_LOGS!.logger.log('shortly after session expiration')
        })

        // Fast-forward well past the point where the session is expired.
        await page.clock.fastForward(24 * ONE_HOUR)

        await page.evaluate(() => {
          window.DD_LOGS!.logger.log('long after session expiration')
        })

        await flushEvents()

        expect(intakeRegistry.logsEvents).toHaveLength(2)

        expect(intakeRegistry.logsEvents[0].message).toBe('shortly after session expiration')
        expect(intakeRegistry.logsEvents[0].session_id).toBeUndefined()

        expect(intakeRegistry.logsEvents[1].message).toBe('long after session expiration')
        expect(intakeRegistry.logsEvents[1].session_id).toBeUndefined()
      })
  })
})

test.describe('logs plugin', () => {
  // The plugin package ships no CDN bundle, so it is only available in the npm setup.
  createTest('send logs through RUM with the RUM context')
    .withSetup(npmSetup)
    .withRum({ service: 'rum-service' })
    .withRumInit((configuration) => {
      window.logsPlugin = window.DD_LOGS_PLUGIN!()
      configuration.plugins = [window.logsPlugin]
      window.DD_RUM!.init(configuration)
    })
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.logsPlugin!.logger.info('plugin log')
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
    .withSetup(npmSetup)
    .withRum()
    .withRumInit((configuration) => {
      configuration.plugins = [window.DD_LOGS_PLUGIN!({ forwardConsoleLogs: ['error'] })]
      window.DD_RUM!.init(configuration)
    })
    .run(async ({ intakeRegistry, flushEvents, page, withBrowserLogs }) => {
      await page.evaluate(() => {
        console.error('boom')
      })
      await flushEvents()

      expect(intakeRegistry.logsEvents).toHaveLength(1)
      expect(intakeRegistry.logsEvents[0].message).toBe('boom')
      withBrowserLogs((browserLogs) => {
        // The npm app also bundles the Logs SDK, which makes the plugin warn about the double load
        expect(browserLogs.map((log) => log.message)).toEqual([expect.stringContaining('Logs plugin'), 'boom'])
      })
    })
})
