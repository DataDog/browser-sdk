import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { inflate } from 'pako'
import type { SdkWorkerAction, SdkWorkerResponse } from '@datadog/browser-core'
import type { Uint8ArrayBuffer } from '@datadog/js-core/util'
import { concatBuffers } from '@datadog/js-core/util'
import { collectAsyncCalls } from '@datadog/browser-core/test'
import { createAction } from '../domain/canvas.specHelper'
import type { WorkerScope } from './startWorker'
import { startWorker } from './startWorker'

// Arbitrary stream ids used for tests
const TEST_STREAM_ID = 5
const OTHER_TEST_STREAM_ID = 6

// Zlib streams using a default compression are starting with bytes 120 156 (0x78 0x9c)
// https://stackoverflow.com/a/9050274
const STREAM_START = [120, 156]

// Deflate block generated when compressing "foo" alone
const FOO_COMPRESSED = [74, 203, 207, 7, 0, 0, 0, 255, 255]
// Zlib trailer when finishing the stream after compressing "foo"
const FOO_COMPRESSED_TRAILER = [3, 0, 2, 130, 1, 69] // empty deflate block + adler32 checksum

// Deflate block generated when compressing "bar" alone
const BAR_COMPRESSED = [74, 74, 44, 2, 0, 0, 0, 255, 255]
// Zlib trailer when finishing the stream after compressing "bar"
const BAR_COMPRESSED_TRAILER = [3, 0, 2, 93, 1, 54]

// Deflate block generated when compressing "baz" alone
const BAZ_COMPRESSED = [74, 74, 172, 2, 0, 0, 0, 255, 255]

// Zlib trailer when finishing the stream after compressing "foo" then "bar"
const FOO_BAR_COMPRESSED_TRAILER = [3, 0, 8, 171, 2, 122]
// Zlib trailer when finishing the stream after compressing "foo" then "bar" then "baz"
const FOO_BAR_BAZ_COMPRESSED_TRAILER = [3, 0, 18, 123, 3, 183]
// Zlib trailer when finishing the stream after compressing "foo" then "baz"
const FOO_BAZ_COMPRESSED_TRAILER = [3, 0, 8, 179, 2, 130]

describe('startWorker', () => {
  let workerScope: {
    addEventListener: Mock<WorkerScope['addEventListener']>
    postMessage: Mock<WorkerScope['postMessage']>
  }

  beforeEach(() => {
    workerScope = {
      addEventListener: vi.fn(),
      postMessage: vi.fn(),
    }
    startWorker(workerScope)
  })

  function emulateAction(message: SdkWorkerAction): SdkWorkerResponse | undefined {
    workerScope.postMessage.mockClear()
    workerScope.addEventListener.mock.calls.forEach(([eventName, listener]) => {
      if (eventName === 'message') {
        listener({ data: message } as MessageEvent)
      }
    })
    return workerScope.postMessage.mock.lastCall?.[0]
  }

  it('buffers data and responds with the buffer deflated result when writing', () => {
    expect(emulateAction({ id: 0, streamId: TEST_STREAM_ID, action: 'write', data: 'foo' })).toEqual({
      type: 'wrote',
      id: 0,
      streamId: TEST_STREAM_ID,
      result: new Uint8Array([...STREAM_START, ...FOO_COMPRESSED]),
      trailer: new Uint8Array(FOO_COMPRESSED_TRAILER),
      additionalBytesCount: 3,
    })

    expect(emulateAction({ id: 1, streamId: TEST_STREAM_ID, action: 'write', data: 'bar' })).toEqual({
      type: 'wrote',
      id: 1,
      streamId: TEST_STREAM_ID,
      result: new Uint8Array(BAR_COMPRESSED),
      trailer: new Uint8Array(FOO_BAR_COMPRESSED_TRAILER),
      additionalBytesCount: 3,
    })

    expect(emulateAction({ id: 2, streamId: TEST_STREAM_ID, action: 'write', data: 'baz' })).toEqual({
      type: 'wrote',
      id: 2,
      streamId: TEST_STREAM_ID,
      result: new Uint8Array(BAZ_COMPRESSED),
      trailer: new Uint8Array(FOO_BAR_BAZ_COMPRESSED_TRAILER),
      additionalBytesCount: 3,
    })
  })

  // The byte-exact tests above only cover 3-byte ASCII inputs. These tests decompress the full
  // output + trailer with a real zlib decoder to exercise multi-block sync flushes (>64 KB,
  // incompressible data) and incremental Adler-32 trailer calculation.
  describe('zlib stream integrity', () => {
    it('handles empty string writes', () => {
      const first = emulateAction({ id: 0, streamId: TEST_STREAM_ID, action: 'write', data: '' })
      const second = emulateAction({ id: 1, streamId: TEST_STREAM_ID, action: 'write', data: 'foo' })

      expect(first?.type).toBe('wrote')
      expect(second?.type).toBe('wrote')
      if (first?.type === 'wrote' && second?.type === 'wrote') {
        expect(decompressZlib([first.result, second.result, second.trailer])).toBe('foo')
      }
    })

    it('compresses large and multiple chunks into a valid zlib stream', () => {
      const chunk1 = 'a'.repeat(70_000)
      const chunk2 = Array.from({ length: 10_000 }, (_, i) => String.fromCharCode(32 + ((i * 31) % 95))).join('')
      const chunk3 = 'end-marker-€-🎉'

      const res1 = emulateAction({ id: 0, streamId: TEST_STREAM_ID, action: 'write', data: chunk1 })
      const res2 = emulateAction({ id: 1, streamId: TEST_STREAM_ID, action: 'write', data: chunk2 })
      const res3 = emulateAction({ id: 2, streamId: TEST_STREAM_ID, action: 'write', data: chunk3 })

      expect(res1?.type).toBe('wrote')
      expect(res2?.type).toBe('wrote')
      expect(res3?.type).toBe('wrote')
      if (res1?.type === 'wrote' && res2?.type === 'wrote' && res3?.type === 'wrote') {
        expect(decompressZlib([res1.result, res1.trailer])).toBe(chunk1)
        expect(decompressZlib([res1.result, res2.result, res2.trailer])).toBe(chunk1 + chunk2)
        expect(decompressZlib([res1.result, res2.result, res3.result, res3.trailer])).toBe(chunk1 + chunk2 + chunk3)
      }
    })
  })

  it('resets the stream state', () => {
    expect(emulateAction({ action: 'write', id: 0, streamId: TEST_STREAM_ID, data: 'foo' })).toEqual({
      type: 'wrote',
      id: 0,
      streamId: TEST_STREAM_ID,
      result: new Uint8Array([...STREAM_START, ...FOO_COMPRESSED]),
      trailer: new Uint8Array(FOO_COMPRESSED_TRAILER),
      additionalBytesCount: 3,
    })
    expect(emulateAction({ action: 'reset', streamId: TEST_STREAM_ID })).toBeUndefined()
    expect(emulateAction({ action: 'write', id: 1, streamId: TEST_STREAM_ID, data: 'bar' })).toEqual({
      type: 'wrote',
      id: 1,
      streamId: TEST_STREAM_ID,
      // As the result starts with the beginning of a stream, we are sure that `reset` was
      // effective
      result: new Uint8Array([...STREAM_START, ...BAR_COMPRESSED]),
      trailer: new Uint8Array(BAR_COMPRESSED_TRAILER),
      additionalBytesCount: 3,
    })
    expect(emulateAction({ action: 'reset', streamId: TEST_STREAM_ID })).toBeUndefined()
  })

  it('support writing to different streams at the same time', () => {
    expect(
      emulateAction({
        id: 0,
        streamId: TEST_STREAM_ID,
        action: 'write',
        data: 'foo',
      })
    ).toEqual({
      type: 'wrote',
      id: 0,
      streamId: TEST_STREAM_ID,
      result: new Uint8Array([...STREAM_START, ...FOO_COMPRESSED]),
      trailer: new Uint8Array(FOO_COMPRESSED_TRAILER),
      additionalBytesCount: 3,
    })

    expect(
      emulateAction({
        id: 1,
        streamId: OTHER_TEST_STREAM_ID,
        action: 'write',
        data: 'bar',
      })
    ).toEqual({
      type: 'wrote',
      id: 1,
      streamId: OTHER_TEST_STREAM_ID,
      result: new Uint8Array([...STREAM_START, ...BAR_COMPRESSED]),
      trailer: new Uint8Array(BAR_COMPRESSED_TRAILER),
      additionalBytesCount: 3,
    })

    expect(
      emulateAction({
        streamId: OTHER_TEST_STREAM_ID,
        action: 'reset',
      })
    ).toBeUndefined()

    expect(
      emulateAction({
        id: 2,
        streamId: TEST_STREAM_ID,
        action: 'write',
        data: 'baz',
      })
    ).toEqual({
      type: 'wrote',
      id: 2,
      streamId: TEST_STREAM_ID,
      result: new Uint8Array(BAZ_COMPRESSED),
      trailer: new Uint8Array(FOO_BAZ_COMPRESSED_TRAILER),
      additionalBytesCount: 3,
    })
  })

  it('reports an error when an unexpected exception occurs', () => {
    expect(emulateAction(null as any)).toEqual({
      type: 'errored',
      error: expect.any(TypeError),
      streamId: undefined,
    })
  })

  it('reports an error when an unexpected exception occurs while writing on a stream', () => {
    vi.spyOn(TextEncoder.prototype, 'encode').mockImplementation(() => {
      throw new Error('Something went wrong!')
    })
    expect(
      emulateAction({
        id: 2,
        streamId: TEST_STREAM_ID,
        action: 'write',
        data: 'baz',
      })
    ).toEqual({
      type: 'errored',
      error: new Error('Something went wrong!'),
      streamId: TEST_STREAM_ID,
    })
  })

  it('use the string representation of the error when it fails to send it through postMessage', () => {
    workerScope.postMessage.mockImplementation((response) => {
      if (response.type === 'errored' && response.error instanceof Error) {
        throw new DOMException("Failed to execute 'postMessage' on 'WorkerScope'")
      }
    })
    expect(emulateAction(null as any)).toEqual({
      type: 'errored',
      error: expect.stringContaining('TypeError'),
      streamId: undefined,
    })
  })

  describe('captureCanvas', () => {
    beforeEach((ctx) => {
      if (typeof OffscreenCanvas === 'undefined') {
        ctx.skip('OffscreenCanvas not supported')
      }
    })

    it('responds asynchronously with the capture result', async () => {
      expect(emulateAction(createAction('red', { id: 3 }))).toBeUndefined()

      const calls = await collectAsyncCalls(workerScope.postMessage, 1)
      expect(calls[0][0]).toEqual({
        type: 'canvasCaptured',
        id: 3,
        hash: expect.any(String),
        image: expect.any(Blob),
      })
    })
  })
})

function decompressZlib(parts: Uint8ArrayBuffer[]): string {
  return inflate(concatBuffers(parts), { toText: true })
}
