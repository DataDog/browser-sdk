import { describe, expect, it, vi } from 'vitest'
import { createIdentityEncoder, DeflateEncoderStreamId } from '@datadog/browser-core'
import { mockEventBridge, createNewEvent, interceptRequests, registerCleanupTask } from '@datadog/browser-core/test'
import { Observable, noop } from '@datadog/js-core/util'

import { mockRumConfiguration } from '../../test'
import { startPluginBatches } from './startPluginBatches'

describe('startPluginBatches', () => {
  it('sends events to the logs intake', () => {
    const interceptor = interceptRequests()
    const { startBatch, stop } = startPluginBatches(
      mockRumConfiguration(),
      noop,
      new Observable<void>(),
      createIdentityEncoder
    )
    registerCleanupTask(stop)

    startBatch('logs').add({ message: 'foo' })
    window.dispatchEvent(createNewEvent('pagehide', { persisted: false }))

    expect(interceptor.requests.length).toBe(1)
    expect(interceptor.requests[0].url).toContain('/api/v2/logs')
    expect(JSON.parse(interceptor.requests[0].body)).toEqual({ message: 'foo' })
  })

  it('also sends to the replica when one is configured', () => {
    const interceptor = interceptRequests()
    const { startBatch, stop } = startPluginBatches(
      mockRumConfiguration({ replica: { clientToken: 'replica-token' } }),
      noop,
      new Observable<void>(),
      createIdentityEncoder
    )
    registerCleanupTask(stop)

    startBatch('logs').add({ message: 'foo' })
    window.dispatchEvent(createNewEvent('pagehide', { persisted: false }))

    expect(interceptor.requests.length).toBe(2)
    expect(interceptor.requests[1].url).toContain('replica-token')
  })

  it('uses the encoder with the logs stream id', () => {
    const createEncoder = vi.fn(createIdentityEncoder)
    const { startBatch, stop } = startPluginBatches(mockRumConfiguration(), noop, new Observable<void>(), createEncoder)
    registerCleanupTask(stop)

    startBatch('logs')

    expect(createEncoder).toHaveBeenCalledExactlyOnceWith(DeflateEncoderStreamId.LOGS)
  })

  it('returns the same batch when called twice', () => {
    const createEncoder = vi.fn(createIdentityEncoder)
    const { startBatch, stop } = startPluginBatches(mockRumConfiguration(), noop, new Observable<void>(), createEncoder)
    registerCleanupTask(stop)

    expect(startBatch('logs')).toBe(startBatch('logs'))
    expect(createEncoder).toHaveBeenCalledTimes(1)
  })

  it('flushes when the session expires', () => {
    const interceptor = interceptRequests()
    const sessionExpireObservable = new Observable<void>()
    const { startBatch, stop } = startPluginBatches(
      mockRumConfiguration(),
      noop,
      sessionExpireObservable,
      createIdentityEncoder
    )
    registerCleanupTask(stop)

    startBatch('logs').add({ message: 'foo' })
    sessionExpireObservable.notify()

    expect(interceptor.requests.length).toBe(1)
  })

  it('stops with RUM', () => {
    const interceptor = interceptRequests()
    const sessionExpireObservable = new Observable<void>()
    const { startBatch, stop } = startPluginBatches(
      mockRumConfiguration(),
      noop,
      sessionExpireObservable,
      createIdentityEncoder
    )

    startBatch('logs').add({ message: 'foo' })
    stop()
    sessionExpireObservable.notify()
    window.dispatchEvent(createNewEvent('pagehide', { persisted: false }))

    expect(interceptor.requests.length).toBe(0)
  })

  it('sends through the event bridge when there is one', () => {
    const interceptor = interceptRequests()
    const createEncoder = vi.fn(createIdentityEncoder)
    const bridge = mockEventBridge()
    const send = vi.spyOn(bridge, 'send')
    const { startBatch, stop } = startPluginBatches(mockRumConfiguration(), noop, new Observable<void>(), createEncoder)
    registerCleanupTask(stop)

    startBatch('logs').add({ message: 'foo' })

    expect(JSON.parse(send.mock.lastCall![0])).toEqual({ eventType: 'log', event: { message: 'foo' } })
    expect(interceptor.requests.length).toBe(0)
    expect(createEncoder).not.toHaveBeenCalled()
  })
})
