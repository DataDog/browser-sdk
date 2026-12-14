import { Zlib } from 'fflate'
import type { SdkWorkerAction, SdkWorkerResponse } from '@datadog/browser-core'
import type { Uint8ArrayBuffer } from '@datadog/js-core/util'
import { concatBuffers } from '@datadog/js-core/util'
import { captureCanvas } from '../domain/canvas'

declare const __BUILD_ENV__SDK_VERSION__: string

export interface WorkerScope {
  addEventListener(eventName: 'message', listener: (event: MessageEvent<SdkWorkerAction>) => void): void
  postMessage(response: SdkWorkerResponse): void
}

interface DeflateStream {
  zlib: Zlib
  chunks: Uint8ArrayBuffer[]
  adlerA: number
  adlerB: number
}

export function startWorker(workerScope: WorkerScope = self) {
  try {
    const streams = new Map<number, DeflateStream>()
    workerScope.addEventListener('message', (event: MessageEvent<SdkWorkerAction>) => {
      try {
        const response = handleAction(workerScope, streams, event.data)
        if (response) {
          workerScope.postMessage(response)
        }
      } catch (error) {
        sendError(workerScope, error, event.data && 'streamId' in event.data ? event.data.streamId : undefined)
      }
    })
  } catch (error) {
    sendError(workerScope, error)
  }
}

function sendError(workerScope: WorkerScope, error: unknown, streamId?: number) {
  try {
    workerScope.postMessage({
      type: 'errored',
      error: error as Error,
      streamId,
    })
  } catch {
    // DATA_CLONE_ERR, cf https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Structured_clone_algorithm
    workerScope.postMessage({
      type: 'errored',
      error: String(error),
      streamId,
    })
  }
}

function handleAction(
  workerScope: WorkerScope,
  streams: Map<number, DeflateStream>,
  message: SdkWorkerAction
): SdkWorkerResponse | undefined {
  switch (message.action) {
    case 'init':
      return {
        type: 'initialized',
        version: __BUILD_ENV__SDK_VERSION__,
      }

    case 'write': {
      let stream = streams.get(message.streamId)
      if (!stream) {
        const chunks: Uint8ArrayBuffer[] = []
        stream = {
          zlib: new Zlib((chunk) => {
            chunks.push(chunk)
          }),
          chunks,
          adlerA: 1,
          adlerB: 0,
        }
        streams.set(message.streamId, stream)
      }

      const binaryData = new TextEncoder().encode(message.data)
      updateAdler32(stream, binaryData)
      stream.zlib.push(binaryData)
      stream.zlib.flush(true)

      return {
        type: 'wrote',
        id: message.id,
        streamId: message.streamId,
        result: concatBuffers(stream.chunks.splice(0)),
        trailer: makeTrailer(stream),
        additionalBytesCount: binaryData.length,
      }
    }

    case 'reset':
      streams.delete(message.streamId)
      break

    case 'captureCanvas':
      void captureCanvas(message).then((response) => workerScope.postMessage(response))
      break
  }
}

/**
 * Creates a buffer of bytes to append to the end of the Zlib stream to finish it. It is composed of
 * two parts:
 * * an empty deflate block as specified in https://www.rfc-editor.org/rfc/rfc1951.html#page-13 ,
 * which happens to be always 3, 0
 * * an adler32 checksum as specified in https://www.rfc-editor.org/rfc/rfc1950.html#page-4
 *
 * This is essentially what a zlib encoder writes to the stream when finishing it after some data
 * has been pushed and sync-flushed, but doing so ends the stream and no more data can be pushed
 * into it.
 *
 * Since we want to let the main thread end the stream synchronously at any point without needing to
 * send a message to the worker to flush it, we send back a trailer in each "wrote" response so the
 * main thread can just append it to the compressed data to end the stream.
 *
 * Beside creating a valid zlib stream, those 6 bytes are expected to be here so the Datadog backend
 * can merge streams together (see internal doc).
 */
function makeTrailer(stream: DeflateStream): Uint8ArrayBuffer {
  /* eslint-disable no-bitwise */
  return new Uint8Array([
    // Empty deflate block
    3,
    0,
    // Adler32 checksum
    (stream.adlerB >>> 8) & 0xff,
    stream.adlerB & 0xff,
    (stream.adlerA >>> 8) & 0xff,
    stream.adlerA & 0xff,
  ])
  /* eslint-enable no-bitwise */
}

function updateAdler32(stream: DeflateStream, data: Uint8Array) {
  let a = stream.adlerA
  let b = stream.adlerB
  for (let i = 0; i < data.length;) {
    const end = Math.min(i + 5552, data.length)
    for (; i < end; i++) {
      a += data[i]
      b += a
    }
    a %= 65521
    b %= 65521
  }
  stream.adlerA = a
  stream.adlerB = b
}
