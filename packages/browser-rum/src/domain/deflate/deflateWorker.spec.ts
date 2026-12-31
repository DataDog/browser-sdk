import type { TrustedScriptURL } from 'trusted-types/lib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { display } from '@datadog/browser-core'
import { mockRumConfiguration } from '@datadog/browser-rum-core/test'
import type { RumConfiguration } from '@datadog/browser-rum-core'
import type { Clock, MockTelemetry } from '@datadog/browser-core/test'
import { mockClock, startMockTelemetry, replaceMockableWithSpy, registerCleanupTask } from '@datadog/browser-core/test'
import { MockWorker } from '../../../test'
import type { CreateDeflateWorker, WorkerName } from './deflateWorker'
import {
  startDeflateWorker,
  resetDeflateWorkerState,
  getDeflateWorkerStatus,
  DeflateWorkerStatus,
  INITIALIZATION_TIME_OUT_DELAY,
  createDeflateWorker,
} from './deflateWorker'

// Arbitrary stream ids used for tests
const TEST_STREAM_ID = 5

describe('createDeflateWorker', () => {
  it('passes a genuine TrustedScriptURL to Worker unchanged', () => {
    const workerUrl = { toString: () => '/worker.js' } as TrustedScriptURL
    const trustedTypesDescriptor = Object.getOwnPropertyDescriptor(window, 'trustedTypes')
    Object.defineProperty(window, 'trustedTypes', {
      configurable: true,
      value: { isScriptURL: (value: unknown) => value === workerUrl },
    })
    registerCleanupTask(() => {
      if (trustedTypesDescriptor) {
        Object.defineProperty(window, 'trustedTypes', trustedTypesDescriptor)
      } else {
        delete (window as Window & { trustedTypes?: unknown }).trustedTypes
      }
    })

    const workerSpy = vi.spyOn(window, 'Worker').mockImplementation(function () {
      return new MockWorker() as Worker
    })
    const configuration = mockRumConfiguration({
      compressIntakeRequests: true,
      sessionReplaySampleRate: 0,
      workerUrl,
    })

    createDeflateWorker(configuration)

    expect(workerSpy).toHaveBeenCalledTimes(1)
    expect<unknown>(workerSpy.mock.lastCall?.[0]).toBe(workerUrl)
  })

  it('passes a string worker URL unchanged', () => {
    const workerSpy = vi.spyOn(window, 'Worker').mockImplementation(function () {
      return new MockWorker() as Worker
    })
    createDeflateWorker({ workerUrl: '/worker.js' } as RumConfiguration)
    expect(workerSpy).toHaveBeenCalledTimes(1)
    expect(workerSpy).toHaveBeenCalledWith('/worker.js')
  })
})

describe('startDeflateWorker', () => {
  let mockWorker: MockWorker
  let createDeflateWorkerSpy: Mock<CreateDeflateWorker>
  let onInitializationFailureSpy: Mock<() => void>

  function startDeflateWorkerWithDefaults({
    configuration = {},
    source = 'Session Replay',
    name,
  }: {
    configuration?: Partial<RumConfiguration>
    source?: string
    name?: WorkerName
  } = {}) {
    return startDeflateWorker(configuration as RumConfiguration, source, onInitializationFailureSpy, name)
  }

  beforeEach(() => {
    mockWorker = new MockWorker()
    onInitializationFailureSpy = vi.fn()
    createDeflateWorkerSpy = replaceMockableWithSpy(createDeflateWorker).mockImplementation(() => mockWorker)
  })

  afterEach(() => {
    resetDeflateWorkerState()
  })

  it('creates a deflate worker', () => {
    const worker = startDeflateWorkerWithDefaults()
    expect(createDeflateWorkerSpy).toHaveBeenCalledTimes(1)
    expect(worker).toBe(mockWorker)

    mockWorker.processAllMessages()
    expect(onInitializationFailureSpy).not.toHaveBeenCalled()
  })

  it('uses the previously created worker during loading', () => {
    const worker1 = startDeflateWorkerWithDefaults()
    const worker2 = startDeflateWorkerWithDefaults()
    expect(createDeflateWorkerSpy).toHaveBeenCalledTimes(1)
    expect(worker1).toBe(worker2)
  })

  it('uses the previously created worker once initialized', () => {
    const worker1 = startDeflateWorkerWithDefaults()
    mockWorker.processAllMessages()

    const worker2 = startDeflateWorkerWithDefaults()
    expect(createDeflateWorkerSpy).toHaveBeenCalledTimes(1)
    expect(worker1).toBe(worker2)

    mockWorker.processAllMessages()
    expect(onInitializationFailureSpy).not.toHaveBeenCalled()
  })

  for (const initialized of [false, true]) {
    it(`terminates ${initialized ? 'initialized' : 'loading'} workers when resetting their state`, () => {
      const canvasMockWorker = new MockWorker()
      const terminateDeflateWorkerSpy = vi.spyOn(mockWorker, 'terminate').mockReturnValue(undefined)
      const terminateCanvasWorkerSpy = vi.spyOn(canvasMockWorker, 'terminate').mockReturnValue(undefined)
      createDeflateWorkerSpy.mockReturnValueOnce(mockWorker).mockReturnValueOnce(canvasMockWorker)
      startDeflateWorkerWithDefaults()
      startDeflateWorkerWithDefaults({ name: 'canvas' })
      if (initialized) {
        mockWorker.processAllMessages()
        canvasMockWorker.processAllMessages()
      }

      resetDeflateWorkerState()

      expect(terminateDeflateWorkerSpy).toHaveBeenCalledTimes(1)
      expect(terminateCanvasWorkerSpy).toHaveBeenCalledTimes(1)
      expect(mockWorker.messageListenersCount).toBe(0)
      expect(canvasMockWorker.messageListenersCount).toBe(0)
      expect(getDeflateWorkerStatus()).toBe(DeflateWorkerStatus.Nil)
      expect(getDeflateWorkerStatus('canvas')).toBe(DeflateWorkerStatus.Nil)
    })
  }

  describe('parallel workers', () => {
    it('creates one worker per name', () => {
      const canvasMockWorker = new MockWorker()
      createDeflateWorkerSpy.mockReturnValueOnce(mockWorker).mockReturnValueOnce(canvasMockWorker)

      expect(startDeflateWorkerWithDefaults()).toBe(mockWorker)
      expect(startDeflateWorkerWithDefaults({ name: 'canvas' })).toBe(canvasMockWorker)
      expect(startDeflateWorkerWithDefaults({ name: 'canvas' })).toBe(canvasMockWorker)
      expect(createDeflateWorkerSpy).toHaveBeenCalledTimes(2)
    })

    it('tracks the status of each worker separately', () => {
      const canvasMockWorker = new MockWorker()
      createDeflateWorkerSpy.mockReturnValueOnce(mockWorker).mockReturnValueOnce(canvasMockWorker)
      vi.spyOn(display, 'error').mockReturnValue(undefined)

      startDeflateWorkerWithDefaults()
      startDeflateWorkerWithDefaults({ name: 'canvas' })
      mockWorker.processAllMessages()
      canvasMockWorker.dispatchErrorEvent()

      expect(getDeflateWorkerStatus()).toBe(DeflateWorkerStatus.Initialized)
      expect(getDeflateWorkerStatus('canvas')).toBe(DeflateWorkerStatus.Error)
    })
  })

  describe('worker CSP error', () => {
    let telemetry: MockTelemetry
    // mimic Chrome behavior
    let CSP_ERROR: DOMException
    let displaySpy: Mock

    beforeEach(() => {
      displaySpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
      telemetry = startMockTelemetry()
      CSP_ERROR = new DOMException(
        "Failed to construct 'Worker': Access to the script at 'blob:https://example.org/9aadbb61-effe-41ee-aa76-fc607053d642' is denied by the document's Content Security Policy."
      )
    })

    describe('Chrome and Safari behavior: exception during worker creation', () => {
      it('returns undefined when the worker creation throws an exception', () => {
        createDeflateWorkerSpy.mockImplementation(() => {
          throw CSP_ERROR
        })
        const worker = startDeflateWorkerWithDefaults()
        expect(worker).toBeUndefined()
      })

      it('displays CSP instructions when the worker creation throws a CSP error', () => {
        createDeflateWorkerSpy.mockImplementation(() => {
          throw CSP_ERROR
        })
        startDeflateWorkerWithDefaults()
        expect(displaySpy).toHaveBeenCalledWith(expect.stringContaining('Please make sure CSP is correctly configured'))
      })

      it('does not report CSP errors to telemetry', async () => {
        createDeflateWorkerSpy.mockImplementation(() => {
          throw CSP_ERROR
        })
        startDeflateWorkerWithDefaults()
        expect(await telemetry.hasEvents()).toBe(false)
      })

      it('does not try to create a worker again after the creation failed', () => {
        createDeflateWorkerSpy.mockImplementation(() => {
          throw CSP_ERROR
        })
        startDeflateWorkerWithDefaults()
        createDeflateWorkerSpy.mockClear()
        startDeflateWorkerWithDefaults()
        expect(createDeflateWorkerSpy).not.toHaveBeenCalled()
      })
    })

    describe('Firefox behavior: error during worker loading', () => {
      it('displays ErrorEvent as CSP error', () => {
        startDeflateWorkerWithDefaults()
        mockWorker.dispatchErrorEvent()
        expect(displaySpy).toHaveBeenCalledWith(expect.stringContaining('Please make sure CSP is correctly configured'))
      })

      it('calls the initialization failure callback when of an error occurs during loading', () => {
        startDeflateWorkerWithDefaults()
        mockWorker.dispatchErrorEvent()
        expect(onInitializationFailureSpy).toHaveBeenCalledTimes(1)
      })

      it('returns undefined if an error occurred in a previous loading', () => {
        startDeflateWorkerWithDefaults()
        mockWorker.dispatchErrorEvent()
        onInitializationFailureSpy.mockClear()

        const worker = startDeflateWorkerWithDefaults()

        expect(worker).toBeUndefined()
        expect(onInitializationFailureSpy).not.toHaveBeenCalled()
      })

      it('adjusts the error message when a workerUrl is set', () => {
        startDeflateWorkerWithDefaults({
          configuration: {
            workerUrl: '/worker.js',
          },
        })
        mockWorker.dispatchErrorEvent()
        expect(displaySpy).toHaveBeenCalledWith(
          expect.stringContaining(
            'Please make sure the worker URL /worker.js is correct and CSP is correctly configured.'
          )
        )
      })

      it('calls all registered callbacks when the worker initialization fails', () => {
        startDeflateWorkerWithDefaults()
        startDeflateWorkerWithDefaults()
        mockWorker.dispatchErrorEvent()
        expect(onInitializationFailureSpy).toHaveBeenCalledTimes(2)
      })
    })
  })

  describe('initialization timeout', () => {
    let displaySpy: Mock
    let clock: Clock

    beforeEach(() => {
      displaySpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
      // Leave the mock worker's init message pending to simulate an unresponsive worker.
      createDeflateWorkerSpy.mockImplementation(() => new MockWorker())
      clock = mockClock()
    })

    it('displays an error message when the worker does not respond to the init action', () => {
      startDeflateWorkerWithDefaults()
      clock.tick(INITIALIZATION_TIME_OUT_DELAY)
      expect(displaySpy).toHaveBeenCalledExactlyOnceWith(
        'Session Replay failed to start: a timeout occurred while initializing the Worker'
      )
    })

    it('displays a customized error message', () => {
      startDeflateWorkerWithDefaults({ source: 'Foo' })
      clock.tick(INITIALIZATION_TIME_OUT_DELAY)
      expect(displaySpy).toHaveBeenCalledExactlyOnceWith(
        'Foo failed to start: a timeout occurred while initializing the Worker'
      )
    })

    it('ignores the timeout of a worker started before a reset', () => {
      startDeflateWorkerWithDefaults()
      resetDeflateWorkerState()
      clock.tick(INITIALIZATION_TIME_OUT_DELAY / 2)

      startDeflateWorkerWithDefaults()
      clock.tick(INITIALIZATION_TIME_OUT_DELAY / 2)
      expect(displaySpy).not.toHaveBeenCalled()
      expect(getDeflateWorkerStatus()).toBe(DeflateWorkerStatus.Loading)

      clock.tick(INITIALIZATION_TIME_OUT_DELAY / 2)
      expect(displaySpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('worker unknown error', () => {
    let telemetry: MockTelemetry
    const UNKNOWN_ERROR = new Error('boom')
    let displaySpy: Mock

    beforeEach(() => {
      displaySpy = vi.spyOn(display, 'error').mockReturnValue(undefined)
      telemetry = startMockTelemetry()
    })

    it('displays an error message when the worker creation throws an unknown error', () => {
      createDeflateWorkerSpy.mockImplementation(() => {
        throw UNKNOWN_ERROR
      })
      startDeflateWorkerWithDefaults()
      expect(displaySpy).toHaveBeenCalledExactlyOnceWith(
        'Session Replay failed to start: an error occurred while initializing the worker:',
        UNKNOWN_ERROR
      )
    })

    it('displays a customized error message', () => {
      createDeflateWorkerSpy.mockImplementation(() => {
        throw UNKNOWN_ERROR
      })
      startDeflateWorkerWithDefaults({ source: 'Foo' })
      expect(displaySpy).toHaveBeenCalledExactlyOnceWith(
        'Foo failed to start: an error occurred while initializing the worker:',
        UNKNOWN_ERROR
      )
    })

    it('reports unknown errors to telemetry', async () => {
      createDeflateWorkerSpy.mockImplementation(() => {
        throw UNKNOWN_ERROR
      })
      startDeflateWorkerWithDefaults()
      expect(await telemetry.getEvents()).toEqual([
        {
          type: 'log',
          status: 'error',
          message: 'boom',
          error: { kind: 'Error', stack: expect.any(String) },
        },
      ])
    })

    it('does not display error messages as CSP error', () => {
      startDeflateWorkerWithDefaults()
      mockWorker.dispatchErrorMessage('foo')
      expect(displaySpy).not.toHaveBeenCalledWith(expect.stringContaining('CSP'))
    })

    it('reports errors occurring after loading to telemetry', async () => {
      startDeflateWorkerWithDefaults()
      mockWorker.processAllMessages()

      mockWorker.dispatchErrorMessage('boom', TEST_STREAM_ID)
      expect(await telemetry.getEvents()).toEqual([
        {
          type: 'log',
          status: 'error',
          message: 'Uncaught "boom"',
          error: { stack: expect.any(String) },
          worker_version: 'dev',
          stream_id: TEST_STREAM_ID,
        },
      ])
    })
  })
})
