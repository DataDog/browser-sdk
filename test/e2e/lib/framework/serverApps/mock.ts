import type { IncomingMessage, ServerResponse } from 'http'
import type { Duplex } from 'stream'
import * as url from 'url'
import type { WebSocket } from 'ws'
import { WebSocketServer } from 'ws'
import cors from 'cors'
import qs from 'qs'
import express from 'express'
import { getSdkBundlePath, getTestAppBundlePath } from '../sdkBuilds'
import type { MockServerApp, Servers } from '../httpServers'
import { DEV_SERVER_BASE_URL } from '../../helpers/playwright'
import type { SetupOptions } from '../pageSetups'
import { workerSetup } from '../pageSetups'
import { rawDataToString } from '../../helpers/rawDataToString'

export const LARGE_RESPONSE_MIN_BYTE_SIZE = 100_000
const WASM_MODULE_WITH_BUILD_ID = [
  0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 7, 7, 1, 3, 114, 117, 110, 0, 0, 10, 5, 1, 3, 0, 0, 11, 0,
  11, 8, 98, 117, 105, 108, 100, 95, 105, 100, 0xab, 0xcd,
]
const WASM_MODULE_WITH_SOURCE_MAP = [
  0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 7, 7, 1, 3, 114, 117, 110, 0, 0, 10, 5, 1, 3, 0, 0, 11, 0,
  18, 16, 115, 111, 117, 114, 99, 101, 77, 97, 112, 112, 105, 110, 103, 85, 82, 76, 0,
]

export function createMockServerApp(servers: Servers, setup: string, setupOptions?: SetupOptions): MockServerApp {
  const { remoteConfiguration, worker, allowWasmUnsafeEval } = setupOptions ?? {}
  const app = express()
  let largeResponseBytesWritten = 0

  const { webSocketUrl, handleUpgrade, closeEchoWebSockets } = setupEchoWebSockets(servers.base.origin)

  app.use(cors())
  app.disable('etag') // disable automatic resource caching

  app.set('query parser', (str: string) => qs.parse(str))

  app.get('/empty', (_req, res) => {
    res.end()
  })

  app.get('/favicon.ico', (_req, res) => {
    res.end()
  })

  app.get('/throw', (_req, res) => {
    res.status(500).send('Server error')
  })

  app.get('/throw-large-response', (_req, res) => {
    res.status(500)

    const chunkText = 'Server error\n'.repeat(50)
    generateLargeResponse(res, chunkText)
  })

  app.get('/large-response', (_req, res) => {
    const chunkText = 'foofoobarbar\n'.repeat(50)
    generateLargeResponse(res, chunkText)
  })

  app.get('/test-module.wasm', (_req, res) => {
    res.type('application/wasm').send(Buffer.from(WASM_MODULE_WITH_BUILD_ID))
  })

  app.get('/test-module-sourcemap.wasm', (_req, res) => {
    res.type('application/wasm').send(Buffer.from(WASM_MODULE_WITH_SOURCE_MAP))
  })

  app.get('/sw.js', (_req, res) => {
    if (_req.query['js-profiling'] === 'true') {
      res.header('Document-Policy', 'js-profiling')
    }
    res.contentType('application/javascript').send(
      workerSetup(
        {
          ...setupOptions!,
          worker: { ...worker!, importScripts: Boolean(_req.query.importScripts) },
        },
        servers
      )
    )
  })

  function generateLargeResponse(res: ServerResponse, chunkText: string) {
    let bytesWritten = 0
    let timeoutId: NodeJS.Timeout

    res.on('close', () => {
      largeResponseBytesWritten = bytesWritten
      clearTimeout(timeoutId)
    })

    function writeMore() {
      res.write(chunkText, (error) => {
        if (error) {
          console.log('Write error', error)
        } else {
          bytesWritten += chunkText.length
          if (bytesWritten < LARGE_RESPONSE_MIN_BYTE_SIZE) {
            timeoutId = setTimeout(writeMore, 10)
          } else {
            res.end()
          }
        }
      })
    }

    writeMore()
  }

  app.get('/unknown', (_req, res) => {
    res.status(404).send('Not found')
  })

  app.get('/empty.css', (_req, res) => {
    // 50ms delay: WebKit clamps PerformanceResourceTiming timestamps to 1ms. Without a delay,
    // a zero-byte response on fast (Linux CI) loopback occasionally completes within a single
    // tick, collapsing every timestamp to the same value and making the SDK report duration: 0
    // — which made `rum resources › retrieve early requests timings` the top flaky E2E this week.
    setTimeout(() => res.header('content-type', 'text/css').end(), 50)
  })

  app.get('/flush', (_req, res) => {
    // The RUM session replay recorder uses a Web Worker to format request data, so it cannot send
    // its last segment during the "beforeunload" event — only a few milliseconds after. If the next
    // page loads too quickly, the segment may be lost. /flush responds after 200ms to give the
    // recorder time to send, and returns HTML with an empty favicon to avoid a spurious favicon request.
    setTimeout(() => res.send('<!doctype html><html><head><link rel="icon" href="data:,"/></head></html>'), 200)
  })

  app.all('/ok', (req, res) => {
    // Express will automatically append charset to the Content-Type header
    res.header('Content-Type', 'text/plain')
    if (req.query['timing-allow-origin'] === 'true') {
      res.set('Timing-Allow-Origin', '*')
    }

    const responseHeaders = req.query['response-headers']
    if (responseHeaders) {
      for (const [header, value] of Object.entries(responseHeaders)) {
        if (typeof value === 'string') {
          res.header(header, value)
        }
      }
    }

    const timeoutDuration = req.query.duration ? Number(req.query.duration) : 0

    setTimeout(() => res.send('ok'), timeoutDuration)
  })

  app.post('/graphql', (req, res) => {
    res.header('Content-Type', 'application/json')

    const scenario = req.query.scenario as string | undefined

    if (scenario === 'validation-error') {
      res.json({
        data: null,
        errors: [
          {
            message: 'Field "unknownField" does not exist',
            extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
            locations: [{ line: 2, column: 5 }],
            path: ['user', 'unknownField'],
          },
        ],
      })
    } else if (scenario === 'multiple-errors') {
      res.json({
        data: { user: null },
        errors: [
          { message: 'User not found' },
          { message: 'Insufficient permissions', extensions: { code: 'UNAUTHORIZED' } },
        ],
      })
    } else {
      res.json({ data: { result: 'success' } })
    }
  })

  app.get('/graphql', (_req, res) => {
    res.header('Content-Type', 'application/json')
    res.json({ data: { result: 'success' } })
  })

  app.get('/redirect', (req, res) => {
    const redirectUri = url.parse(req.originalUrl)
    res.redirect(`ok${redirectUri.search!}`)
  })

  app.get('/headers', (req, res) => {
    res.send(JSON.stringify(req.headers))
  })

  app.get('/', (req, res) => {
    res.header(
      'Content-Security-Policy',
      [
        `connect-src ${servers.datadogHttpApi.origin} ${servers.base.origin} ${webSocketUrl} ${servers.crossOrigin.origin} https://quota.browser-intake-datadoghq.com`,
        `script-src 'self' 'unsafe-inline'${allowWasmUnsafeEval ? " 'wasm-unsafe-eval'" : ''} ${servers.crossOrigin.origin}`,
        "worker-src blob: 'self'",
      ].join(';')
    )
    if (req.query['js-profiling'] === 'true') {
      res.header('Document-Policy', 'js-profiling')
    }
    res.send(setup)
    res.end()
  })

  app.get('/no-blob-worker-csp', (_req, res) => {
    res.header(
      'Content-Security-Policy',
      [
        `connect-src ${servers.datadogHttpApi.origin} ${servers.base.origin} ${servers.crossOrigin.origin} https://quota.browser-intake-datadoghq.com`,
        `script-src 'self' 'unsafe-inline' ${servers.crossOrigin.origin}`,
      ].join(';')
    )
    res.send(setup)
    res.end()
  })

  // Web Worker Profiling subpath bundles: must be matched before the generic
  // `datadog-<package>.js` route below, which would otherwise derive a wrong package name
  // (`browser-rum-worker-profiling-worker`) from the URL.
  app.get(/^\/(?:chunks\/)?(?:[\w-]+-)?datadog-rum-worker-profiling(?:-worker)?\.js$/, (req, res) => {
    if (process.env.CI) {
      res.sendFile(getSdkBundlePath('browser-rum', req.originalUrl))
    } else {
      forwardToDevServer(req.originalUrl, res)
    }
  })

  app.get(/datadog-(?<packageName>[a-z-]*)\.js/, (req, res) => {
    const { originalUrl, params } = req

    if (process.env.CI) {
      res.sendFile(getSdkBundlePath(`browser-${params.packageName}`, originalUrl))
    } else {
      forwardToDevServer(req.originalUrl, res)
    }
  })

  app.get('/worker.js', (req, res) => {
    if (process.env.CI) {
      res.sendFile(getSdkBundlePath('browser-worker', req.originalUrl))
    } else {
      forwardToDevServer(req.originalUrl, res)
    }
  })

  app.get(/(?<appName>app|react-[\w-]+|angular-[\w-]+|tanstack-[\w-]+).js$/, (req, res) => {
    const { originalUrl, params } = req
    res.sendFile(getTestAppBundlePath(params.appName, originalUrl))
  })

  app.get(/^\/microfrontend\/.*/, (req, res) => {
    const { originalUrl } = req
    // Remove the /microfrontend prefix from the URL since getTestAppBundlePath adds the app path
    const filePath = originalUrl.replace(/^\/microfrontend/, '')
    res.sendFile(getTestAppBundlePath('microfrontend', filePath))
  })

  app.get('/config', (_req, res) => {
    res.send(JSON.stringify(remoteConfiguration))
  })

  return Object.assign(app, {
    getLargeResponseWroteSize() {
      return largeResponseBytesWritten
    },
    handleUpgrade,
    closeEchoWebSockets,
  })
}

// We fetch and pipe the file content instead of redirecting to avoid creating different behavior between CI and local dev
// This way both environments serve the files from the same origin with the same CSP rules
function forwardToDevServer(originalUrl: string, res: ServerResponse) {
  const url = `${DEV_SERVER_BASE_URL}${originalUrl}`

  fetch(url)
    .then(({ body, headers }) => {
      void body?.pipeTo(
        new WritableStream({
          start() {
            headers.forEach((value, key) => res.setHeader(key, value))
          },
          write(chunk) {
            res.write(chunk)
          },
          close() {
            res.end()
          },
        })
      )
    })
    .catch(() => console.error(`Error fetching ${url}, did you run 'yarn dev'?`))
}

function setupEchoWebSockets(httpOrigin: string) {
  const webSocketUrl = httpOriginToWebsocketUrl(httpOrigin)

  const echoWebSockets = new Set<WebSocket>()
  const wss = new WebSocketServer({ noServer: true })
  wss.on('connection', (ws) => {
    echoWebSockets.add(ws)
    ws.on('close', () => {
      echoWebSockets.delete(ws)
    })
    ws.on('message', (data) => {
      ws.send(`echo: ${rawDataToString(data)}`)
    })
  })

  function httpOriginToWebsocketUrl(httpOrigin: string) {
    const parsed = new URL(httpOrigin)
    const wsScheme = parsed.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${wsScheme}//${parsed.host}`
  }

  function handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname
    if (pathname === '/ws-echo') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req)
      })
    } else {
      socket.destroy()
    }
  }

  function closeEchoWebSockets() {
    for (const client of echoWebSockets) {
      client.close()
    }
  }

  return { webSocketUrl, handleUpgrade, closeEchoWebSockets }
}
