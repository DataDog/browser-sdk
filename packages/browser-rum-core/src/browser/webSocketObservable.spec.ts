import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Subscription } from '@datadog/js-core/util'
import { setAllowUntrustedEvents } from '@datadog/js-core/dom'
import { createMockWebSocket, mockWebSocket, MockWebSocket, registerCleanupTask } from '@datadog/browser-core/test'
import type { WebSocketContext } from './webSocketObservable'
import { initWebSocketObservable, resetWebSocketObservable } from './webSocketObservable'

describe('webSocketObservable', () => {
  let contexts: WebSocketContext[]
  let subscription: Subscription | undefined

  beforeEach(() => {
    mockWebSocket()
    contexts = []

    registerCleanupTask(() => {
      subscription?.unsubscribe()
      subscription = undefined
      resetWebSocketObservable()
    })
  })

  function startTracking() {
    setAllowUntrustedEvents(true)
    subscription = initWebSocketObservable().subscribe((context) => {
      contexts.push(context)
    })
  }

  function getContexts<T extends WebSocketContext['state']>(state: T) {
    return contexts.filter((context): context is Extract<WebSocketContext, { state: T }> => context.state === state)
  }

  describe('when tracking is started', () => {
    beforeEach(() => {
      startTracking()
    })

    describe('connecting context', () => {
      it('emits a "connecting" context when a WebSocket is constructed', () => {
        const url = 'wss://example.com/socket'
        const ws = createMockWebSocket(url)

        const connectingContexts = getContexts('connecting')
        expect(connectingContexts.length).toBe(1)
        expect(connectingContexts[0].url).toBe(url)
        expect(connectingContexts[0].instance).toBe(ws as unknown as WebSocket)
        expect(connectingContexts[0].startClocks.timeStamp).toEqual(expect.any(Number))
      })

      it('reports the resolved instance.url rather than the raw constructor argument', () => {
        const ws = createMockWebSocket('/socket')

        const connectingContext = getContexts('connecting')[0]
        expect(connectingContext.url).not.toBe('/socket')
        expect(connectingContext.url).toBe(ws.url)
      })

      it('does not include protocols in the "connecting" context when omitted', () => {
        createMockWebSocket('wss://example.com/socket')

        expect(getContexts('connecting')[0].protocols).toBeUndefined()
      })

      it('includes string protocols in the "connecting" context', () => {
        const url = 'wss://example.com/socket'
        const protocols = 'chat.v1'
        createMockWebSocket(url, protocols)

        expect(getContexts('connecting')[0].protocols).toBe(protocols)
      })

      it('includes array protocols in the "connecting" context', () => {
        const url = 'wss://example.com/socket'
        const protocols = ['chat.v1', 'json']
        createMockWebSocket(url, protocols)

        expect(getContexts('connecting')[0].protocols).toEqual(protocols)
      })
    })

    describe('preservation of native behavior', () => {
      it('does not clobber a customer-set onmessage handler', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        const customerHandler = vi.fn()
        ws.onmessage = customerHandler

        ws.simulateIncomingMessage('hello')

        expect(customerHandler).toHaveBeenCalledTimes(1)
        expect(getContexts('message-in').length).toBe(1)
      })

      it('does not clobber a customer-set onopen handler', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        const customerHandler = vi.fn()
        ws.onopen = customerHandler

        ws.simulateOpen()

        expect(customerHandler).toHaveBeenCalledTimes(1)
        expect(getContexts('open').length).toBe(1)
      })

      it('does not clobber a customer-set onclose handler', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        const customerHandler = vi.fn()
        ws.onclose = customerHandler

        ws.simulateClose(1000, 'bye', true)

        expect(customerHandler).toHaveBeenCalledTimes(1)
        expect(getContexts('closed').length).toBe(1)
      })

      it('forwards the sent payload to the native send unaltered', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        const payload = 'hello'

        ws.send(payload)

        expect(ws.sentData).toEqual([payload])
        expect(getContexts('message-out').length).toBe(1)
      })

      it('forwards the close code and reason to the native close unaltered', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()

        ws.close(1000, 'bye')

        expect(ws.closeCalls).toEqual([{ code: 1000, reason: 'bye' }])
        expect(ws.readyState).toBe(MockWebSocket.CLOSING)
      })
    })

    describe('open context', () => {
      it('emits an "open" context when the WebSocket opens', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        const negotiatedProtocol = 'chat.v1'
        ws.protocol = negotiatedProtocol
        ws.simulateOpen()

        const openContexts = getContexts('open')
        expect(openContexts.length).toBe(1)
        expect(openContexts[0].protocol).toBe(negotiatedProtocol)
        expect(openContexts[0].instance).toBe(ws as unknown as WebSocket)
        expect(openContexts[0].openClocks.timeStamp).toEqual(expect.any(Number))
      })

      it('emits an "open" context with empty protocol when no sub-protocol negotiated', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()

        const openContexts = getContexts('open')
        expect(openContexts.length).toBe(1)
        expect(openContexts[0].protocol).toBe('')
      })

      it('includes the extensions the server selected', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        const negotiatedExtensions = 'permessage-deflate; client_max_window_bits'
        ws.extensions = negotiatedExtensions
        ws.simulateOpen()

        expect(getContexts('open')[0].extensions).toBe(negotiatedExtensions)
      })

      it('emits empty extensions when the server negotiated none', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()

        expect(getContexts('open')[0].extensions).toBe('')
      })
    })

    describe('message-in context', () => {
      it('emits "message-in" with byte-length size for string payloads', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        const payload = 'hello world'
        ws.simulateIncomingMessage(payload)

        const messageInContexts = getContexts('message-in')
        expect(messageInContexts.length).toBe(1)
        expect(messageInContexts[0].size).toBe(payload.length)
      })

      it('emits "message-in" with UTF-8 byte length for multi-byte strings', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        // 'é' is 2 bytes in UTF-8 and 'あ' is 3 bytes; total is 5 bytes for 2 chars
        const payload = 'éあ'
        ws.simulateIncomingMessage(payload)

        expect(getContexts('message-in')[0].size).toBe(new TextEncoder().encode(payload).byteLength)
      })

      it('emits "message-in" with byteLength for ArrayBuffer payloads', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        const byteLength = 16
        ws.simulateIncomingMessage(new ArrayBuffer(byteLength))

        expect(getContexts('message-in')[0].size).toBe(byteLength)
      })

      it('emits "message-in" with byteLength for ArrayBufferView payloads', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        const viewByteLength = 12
        ws.simulateIncomingMessage(new Uint8Array(new ArrayBuffer(32), 4, viewByteLength))

        expect(getContexts('message-in')[0].size).toBe(viewByteLength)
      })

      it('emits "message-in" with size for Blob payloads', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        const blob = new Blob(['hello'])
        ws.simulateIncomingMessage(blob)

        expect(getContexts('message-in')[0].size).toBe(blob.size)
      })
    })

    describe('message-out context', () => {
      it('emits "message-out" with size and bufferedAmountPreSend for string payloads', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        const bufferedAmountPreSend = 42
        ws.bufferedAmount = bufferedAmountPreSend
        const payload = 'hello'
        ws.send(payload)

        const messageOutContexts = getContexts('message-out')
        expect(messageOutContexts.length).toBe(1)
        expect(messageOutContexts[0].size).toBe(payload.length)
        expect(messageOutContexts[0].bufferedAmountPreSend).toBe(bufferedAmountPreSend)
        expect(messageOutContexts[0].at.timeStamp).toEqual(expect.any(Number))
      })

      it('emits "message-out" with byteLength for ArrayBuffer payloads', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        const byteLength = 8
        ws.send(new ArrayBuffer(byteLength))

        expect(getContexts('message-out')[0].size).toBe(byteLength)
      })

      it('emits "message-out" with byteLength for ArrayBufferView payloads', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        const viewByteLength = 10
        ws.send(new Uint8Array(new ArrayBuffer(20), 2, viewByteLength))

        expect(getContexts('message-out')[0].size).toBe(viewByteLength)
      })

      it('emits "message-out" with size for Blob payloads', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        const blob = new Blob(['hello world'])
        ws.send(blob)

        expect(getContexts('message-out')[0].size).toBe(blob.size)
      })

      it('emits nothing for a send the socket rejected before the handshake completed', () => {
        const ws = createMockWebSocket('wss://example.com/socket')

        expect(() => ws.send('hello')).toThrowError(DOMException)

        expect(ws.sentData).toEqual([])
        expect(getContexts('message-out').length).toBe(0)
      })

      it('emits nothing for a send the socket discarded once the closing handshake started', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        ws.close()

        ws.send('hello')

        expect(ws.sentData).toEqual([])
        expect(getContexts('message-out').length).toBe(0)
      })

      it('emits nothing for a send the socket discarded once it had closed', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        ws.simulateClose(1000, 'bye', true)

        ws.send('hello')

        expect(ws.sentData).toEqual([])
        expect(getContexts('message-out').length).toBe(0)
      })
    })

    describe('closing context', () => {
      it('emits a "closing" context when close() is called on a connecting socket', () => {
        const ws = createMockWebSocket('wss://example.com/socket')

        ws.close()

        const closingContexts = getContexts('closing')
        expect(closingContexts.length).toBe(1)
        expect(closingContexts[0].instance).toBe(ws as unknown as WebSocket)
        expect(closingContexts[0].at.timeStamp).toEqual(expect.any(Number))
      })

      it('emits a "closing" context when close() is called on an open socket', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()

        ws.close()

        expect(getContexts('closing').length).toBe(1)
      })

      // the first call is what left the socket closing, so this is both the CLOSING row of the
      // truth table and what keeps a defensive double close() from being reported twice
      it('emits nothing for a close() on a socket its own previous close() left closing', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        ws.close()

        ws.close()

        expect(ws.readyState).toBe(MockWebSocket.CLOSING)
        expect(ws.closeCalls.length).toBe(2)
        expect(getContexts('closing').length).toBe(1)
      })

      it('emits nothing when close() is called on a socket that is already closed', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateClose(1000, 'bye', true)

        ws.close()

        expect(getContexts('closing').length).toBe(0)
      })
    })

    describe('closed context', () => {
      it('emits a "closed" context with code, reason, and wasClean', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        const closeCode = 1000
        const closeReason = 'bye'
        const wasClean = true
        ws.simulateClose(closeCode, closeReason, wasClean)

        const closeContexts = getContexts('closed')
        expect(closeContexts.length).toBe(1)
        expect(closeContexts[0].code).toBe(closeCode)
        expect(closeContexts[0].reason).toBe(closeReason)
        expect(closeContexts[0].wasClean).toBe(wasClean)
        expect(closeContexts[0].at.timeStamp).toEqual(expect.any(Number))
      })

      it('reports the bytes still queued in the send buffer at close', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        const bufferedAmount = 1024
        ws.bufferedAmount = bufferedAmount
        ws.simulateClose(1006, '', false)

        expect(getContexts('closed')[0].bufferedAmountAtClose).toBe(bufferedAmount)
      })

      it('reports a zero buffered amount when the send buffer drained', () => {
        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateClose(1000, 'bye', true)

        expect(getContexts('closed')[0].bufferedAmountAtClose).toBe(0)
      })
    })

    describe('subscription lifecycle', () => {
      it('restores the native WebSocket constructor when all subscribers unsubscribe', () => {
        subscription?.unsubscribe()
        subscription = undefined

        expect(window.WebSocket as unknown).toBe(MockWebSocket)
      })

      it('does not emit any further events after all subscribers unsubscribe', () => {
        subscription?.unsubscribe()
        subscription = undefined

        const ws = createMockWebSocket('wss://example.com/socket')
        ws.simulateOpen()
        ws.send('hello')
        ws.close()

        expect(contexts.length).toBe(0)
      })

      it('does not emit events from sockets constructed before all subscribers unsubscribed', () => {
        // Instrumented at creation
        const ws = createMockWebSocket('wss://example.com/socket')
        // Should clean up existing instrumentation
        subscription?.unsubscribe()

        startTracking()
        contexts = []

        ws.simulateOpen()
        ws.simulateIncomingMessage('hello')
        ws.simulateClose(1000, 'done', true)

        expect(contexts.length).toBe(0)
      })
    })
  })
})
