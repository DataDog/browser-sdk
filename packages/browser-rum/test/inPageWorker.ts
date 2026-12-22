import type { DeflateWorker, SdkWorkerAction } from '@datadog/browser-core'
import { createNewEvent, MockEventTarget } from '../../browser-core/test'
import { startWorker } from '../../browser-worker/src/boot/startWorker'

/**
 * A worker running the real worker code (compression, canvas capture) on the page instead of in a
 * dedicated worker thread.
 *
 * Playwright pauses each new dedicated worker until the Vitest process tells it to run. When that
 * process is busy, as it often is in CI, the worker starts seconds late, and tests waiting for its
 * responses time out.
 *
 * Messages go through a MessageChannel, so like with a real worker they are delivered
 * asynchronously, and cloned or transferred. Once terminated, the worker ignores the messages still
 * in flight (some browsers deliver them after the ports are closed), like a terminated worker.
 */
export class InPageWorker extends MockEventTarget implements DeflateWorker {
  public onmessage = null
  public onmessageerror = null
  public onerror = null

  private terminated = false
  private readonly pagePort: MessagePort
  private readonly workerPort: MessagePort

  constructor() {
    super()
    const { port1, port2 } = new MessageChannel()
    this.pagePort = port1
    this.workerPort = port2

    let workerListener: ((event: MessageEvent<SdkWorkerAction>) => void) | undefined
    startWorker({
      addEventListener: (_eventName, listener) => {
        workerListener = listener
      },
      postMessage: (response) => this.workerPort.postMessage(response),
    })

    // Assigning `onmessage` starts the ports
    this.workerPort.onmessage = (event: MessageEvent<SdkWorkerAction>) => {
      if (!this.terminated) {
        workerListener?.(event)
      }
    }
    this.pagePort.onmessage = ({ data }: MessageEvent) => {
      if (!this.terminated) {
        this.dispatchEvent(createNewEvent('message', { data }))
      }
    }
  }

  postMessage(message: SdkWorkerAction, transfer: Transferable[] = []): void {
    this.pagePort.postMessage(message, transfer)
  }

  terminate(): void {
    this.terminated = true
    this.pagePort.close()
    this.workerPort.close()
  }
}

export function createInPageWorker(): DeflateWorker {
  return new InPageWorker()
}
