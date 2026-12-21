import type { DeflateWorker } from '@datadog/browser-core'
import { startWorker } from '../../browser-worker/src/boot/startWorker'

/**
 * Creates a worker running the real worker code (compression, canvas capture) on the page instead
 * of a dedicated worker thread.
 *
 * Playwright pauses each new dedicated worker until the Vitest process tells it to run. When that
 * process is busy, as it often is in CI, the worker starts seconds late, and tests waiting for its
 * responses time out.
 *
 * Messages go through a MessageChannel, so like with a real worker they are delivered
 * asynchronously, and cloned or transferred.
 */
export function createInPageWorker(): DeflateWorker {
  const { port1: pagePort, port2: workerPort } = new MessageChannel()

  startWorker({
    addEventListener: (eventName, listener) => workerPort.addEventListener(eventName, listener),
    postMessage: (response) => workerPort.postMessage(response),
  })
  workerPort.start()
  pagePort.start()

  return Object.assign(pagePort, {
    onerror: null,
    terminate() {
      pagePort.close()
      workerPort.close()
    },
  }) as unknown as DeflateWorker
}
