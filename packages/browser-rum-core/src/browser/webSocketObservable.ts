import { instrumentConstructor, instrumentMethod } from '@datadog/browser-core'
import { addEventListener } from '@datadog/js-core/dom'
import type { ClocksState } from '@datadog/js-core/time'
import { clocksNow } from '@datadog/js-core/time'
import type { GlobalObject } from '@datadog/js-core/util'
import { computeBytesCount, globalObject, isNodeLikeEnvironment, Observable } from '@datadog/js-core/util'

type GlobalWithWebSocket = GlobalObject & { WebSocket: typeof WebSocket }

// Redefined here in case a 3rd party modified them on the original
const READY_STATE_OPEN = 1
const READY_STATE_CLOSING = 2
const READY_STATE_CLOSED = 3

function isGlobalWithWebSocket(global: GlobalObject): global is GlobalWithWebSocket {
  return typeof (global as { WebSocket?: unknown }).WebSocket === 'function'
}

export interface WebSocketConnectingContext {
  state: 'connecting'
  instance: WebSocket
  url: string
  protocols?: string | string[]
  startClocks: ClocksState
}

export interface WebSocketOpenContext {
  state: 'open'
  instance: WebSocket
  openClocks: ClocksState
  protocol: string
  extensions: string
}

export interface WebSocketMessageInContext {
  state: 'message-in'
  instance: WebSocket
  size: number
  at: ClocksState
}

export interface WebSocketMessageOutContext {
  state: 'message-out'
  instance: WebSocket
  size: number
  bufferedAmountPreSend: number
  at: ClocksState
}

export interface WebSocketClosingContext {
  state: 'closing'
  instance: WebSocket
  at: ClocksState
}

export interface WebSocketClosedContext {
  state: 'closed'
  instance: WebSocket
  code: number
  reason: string
  wasClean: boolean
  /** Bytes still queued in the send buffer when the connection closed. */
  bufferedAmountAtClose: number
  at: ClocksState
}

export type WebSocketContext =
  | WebSocketConnectingContext
  | WebSocketOpenContext
  | WebSocketMessageInContext
  | WebSocketMessageOutContext
  | WebSocketClosingContext
  | WebSocketClosedContext

let webSocketObservable: Observable<WebSocketContext> | undefined

export function initWebSocketObservable(): Observable<WebSocketContext> {
  if (!webSocketObservable) {
    webSocketObservable = createWebSocketObservable()
  }

  return webSocketObservable
}

function createWebSocketObservable() {
  return new Observable<WebSocketContext>((observable) => {
    if (globalObject.window === undefined || isNodeLikeEnvironment() || !isGlobalWithWebSocket(globalObject)) {
      return undefined
    }

    const instanceListenersStops = new Set<() => void>()

    const { stop: stopInstrumentingConstructor } = instrumentConstructor(
      globalObject,
      'WebSocket',
      ({ parameters, onPostCall }) => {
        const protocols = Array.isArray(parameters[1]) ? ([] as string[]).concat(parameters[1]) : parameters[1]
        const startClocks = clocksNow()

        onPostCall((instance) => {
          observable.notify({
            state: 'connecting',
            instance,
            url: instance.url,
            protocols,
            startClocks,
          })

          attachInstanceListeners(instance, observable, instanceListenersStops)
        })
      }
    )

    const { stop: stopInstrumentingSend } = instrumentMethod(
      globalObject.WebSocket.prototype,
      'send',
      ({ target: instance, parameters: [data], onPostCall }) => {
        // only an OPEN socket sends: per spec the payload is rejected before the handshake completed
        // and silently discarded once the socket is closing or closed, and a payload that never
        // reached the wire is not an outbound message
        if (instance.readyState !== READY_STATE_OPEN) {
          return
        }

        const size = computePayloadSize(data)
        const bufferedAmountPreSend = instance.bufferedAmount

        onPostCall(() => {
          observable.notify({
            state: 'message-out',
            instance,
            size,
            bufferedAmountPreSend,
            at: clocksNow(),
          })
        })
      }
    )

    const { stop: stopInstrumentingClose } = instrumentMethod(
      globalObject.WebSocket.prototype,
      'close',
      ({ target: instance, onPostCall }) => {
        if (instance.readyState === READY_STATE_CLOSING || instance.readyState === READY_STATE_CLOSED) {
          return
        }

        onPostCall(() => {
          observable.notify({
            state: 'closing',
            instance,
            at: clocksNow(),
          })
        })
      }
    )

    return () => {
      stopInstrumentingConstructor()
      stopInstrumentingSend()
      stopInstrumentingClose()
      instanceListenersStops.forEach((stop) => stop())
    }
  })
}

function attachInstanceListeners(
  instance: WebSocket,
  observable: Observable<WebSocketContext>,
  instanceListenersStops: Set<() => void>
) {
  const { stop: stopOpen } = addEventListener(instance, 'open', () => {
    observable.notify({
      state: 'open',
      instance,
      openClocks: clocksNow(),
      protocol: instance.protocol || '',
      extensions: instance.extensions || '',
    })

    stopOpen()
  })

  const { stop: stopMessage } = addEventListener(instance, 'message', (event) => {
    observable.notify({
      state: 'message-in',
      instance,
      size: computePayloadSize(event.data),
      at: clocksNow(),
    })
  })

  const { stop: stopClose } = addEventListener(instance, 'close', (event) => {
    observable.notify({
      state: 'closed',
      instance,
      code: event.code,
      reason: event.reason,
      wasClean: event.wasClean,
      bufferedAmountAtClose: instance.bufferedAmount,
      at: clocksNow(),
    })

    stop()
  })

  function stop() {
    stopOpen()
    stopMessage()
    stopClose()
    instanceListenersStops.delete(stop)
  }

  instanceListenersStops.add(stop)
}

function computePayloadSize(data: unknown): number {
  if (typeof data === 'string') {
    return computeBytesCount(data)
  }
  if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
    return data.byteLength
  }
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return data.size
  }
  return 0
}

/**
 * Reset the WebSocket observable global state. Test-only.
 *
 * @internal
 */
export function resetWebSocketObservable() {
  webSocketObservable = undefined
}
