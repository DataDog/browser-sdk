import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clocksNow } from '@datadog/js-core/time'
import { ConsoleApiName, Observable, noop } from '@datadog/js-core/util'
import type { MockFetch } from '../../test'
import {
  collectAsyncCalls,
  mockFetch,
  mockXhr,
  registerCleanupTask,
  replaceMockable,
  startMockTelemetry,
  waitNextMicrotask,
  withXhr,
} from '../../test'
import { resetFetchObservable } from '../browser/fetchObservable'
import { resetXhrObservable } from '../browser/xhrObservable'
import { resetConsoleObservable } from './console/consoleObservable'
import type { BufferedData } from './bufferedData'
import { BufferedDataType, startBufferingData } from './bufferedData'
import { ErrorHandling, ErrorSource, type RawError } from './error/error.types'
import { trackRuntimeError } from './error/trackRuntimeError'

describe('startBufferingData', () => {
  it('collects runtime errors', () =>
    new Promise<void>((done) => {
      const runtimeErrorObservable = new Observable<RawError>()
      replaceMockable(trackRuntimeError, () => runtimeErrorObservable)
      const { observable, stop } = startBufferingData()
      registerCleanupTask(stop)

      const rawError = {
        startClocks: clocksNow(),
        source: ErrorSource.SOURCE,
        type: 'Error',
        stack: 'Error: error!',
        handling: ErrorHandling.UNHANDLED,
        causes: undefined,
        fingerprint: undefined,
        message: 'error!',
      }

      runtimeErrorObservable.notify(rawError)

      observable.subscribe((data) => {
        expect(data).toEqual({
          type: BufferedDataType.RUNTIME_ERROR,
          data: rawError,
        })
        done()
      })
    }))

  it('collects fetch requests', async () => {
    mockFetch()
    const { observable, stop } = startBufferingData()
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const fetch = window.fetch as MockFetch
    const collected: BufferedData[] = []
    const bufferedDataCollectedSpy = vi.fn()

    registerCleanupTask(() => {
      stop()
      resetFetchObservable()
    })

    observable.subscribe((data) => {
      if (data.type === BufferedDataType.FETCH) {
        collected.push(data)
        bufferedDataCollectedSpy()
      }
    })

    fetch('http://fake-url/').resolveWith({ status: 200, responseText: 'ok' })

    await collectAsyncCalls(bufferedDataCollectedSpy, 2)

    expect(collected).toEqual([
      {
        type: BufferedDataType.FETCH,
        data: expect.objectContaining({
          state: 'start',
          url: 'http://fake-url/',
          method: 'GET',
        }),
      },
      {
        type: BufferedDataType.FETCH,
        data: expect.objectContaining({
          state: 'resolve',
          url: 'http://fake-url/',
          method: 'GET',
          status: 200,
        }),
      },
    ])
  })

  it('collects xhr requests', async () => {
    mockXhr()
    const { observable, stop } = startBufferingData()
    const collected: BufferedData[] = []
    const bufferedDataCollectedSpy = vi.fn()

    registerCleanupTask(() => {
      stop()
      resetXhrObservable()
    })

    withXhr({
      setup(xhr) {
        xhr.open('GET', 'http://fake-url/')
        xhr.send()
        xhr.complete(200, 'ok')
      },
      onComplete: noop,
    })

    observable.subscribe((data) => {
      if (data.type === BufferedDataType.XHR) {
        collected.push(data)
        bufferedDataCollectedSpy()
      }
    })

    await collectAsyncCalls(bufferedDataCollectedSpy, 2)

    expect(collected).toEqual([
      {
        type: BufferedDataType.XHR,
        data: expect.objectContaining({
          state: 'start',
          url: 'http://fake-url/',
          method: 'GET',
        }),
      },
      {
        type: BufferedDataType.XHR,
        data: expect.objectContaining({
          state: 'complete',
          url: 'http://fake-url/',
          method: 'GET',
          status: 200,
        }),
      },
    ])
  })

  it('collects console logs', () =>
    new Promise<void>((done) => {
      vi.spyOn(console, 'error').mockImplementation(noop)
      const { observable, stop } = startBufferingData()

      registerCleanupTask(() => {
        stop()
        resetConsoleObservable()
      })

      observable.subscribe((data) => {
        if (data.type === BufferedDataType.CONSOLE && data.data.api === ConsoleApiName.error) {
          expect(data.data.message).toContain('buffered data test error')
          done()
        }
      })

      /* eslint-disable no-console */
      console.error('buffered data test error')
      /* eslint-enable no-console */
    }))

  describe('console APIs', () => {
    /* eslint-disable no-console */
    let originalConsoleLog: typeof console.log
    let originalConsoleError: typeof console.error

    beforeEach(() => {
      vi.spyOn(console, 'log').mockReturnValue(undefined)
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      originalConsoleLog = console.log
      originalConsoleError = console.error
    })

    async function collectConsoleMessages(observable: ReturnType<typeof startBufferingData>['observable']) {
      const messages: string[] = []
      observable.subscribe((data) => {
        if (data.type === BufferedDataType.CONSOLE) {
          messages.push(data.data.message)
        }
      })
      // buffered data is replayed in a microtask
      await waitNextMicrotask()
      return messages
    }

    it('instruments all console APIs by default', () => {
      const { stop } = startBufferingData()
      registerCleanupTask(stop)

      expect(console.log).not.toBe(originalConsoleLog)
      expect(console.error).not.toBe(originalConsoleError)
    })

    it('only instruments the provided console APIs', async () => {
      const { observable, stop } = startBufferingData([ConsoleApiName.error])
      registerCleanupTask(stop)

      expect(console.log).toBe(originalConsoleLog)

      console.log('not collected')
      console.error('collected')

      expect(await collectConsoleMessages(observable)).toEqual(['collected'])
    })

    it('stops instrumenting the console APIs excluded by restrictConsoleApis', async () => {
      const { observable, restrictConsoleApis, stop } = startBufferingData()
      registerCleanupTask(stop)

      console.log('collected before restriction')
      restrictConsoleApis([ConsoleApiName.error])
      console.log('not collected')
      console.error('collected')

      expect(console.log).toBe(originalConsoleLog)
      expect(await collectConsoleMessages(observable)).toEqual(['collected before restriction', 'collected'])
    })

    it('restores all console APIs on stop after a restriction', () => {
      const { restrictConsoleApis, stop } = startBufferingData()

      restrictConsoleApis([ConsoleApiName.error])
      stop()

      expect(console.log).toBe(originalConsoleLog)
      expect(console.error).toBe(originalConsoleError)
    })

    it('keeps console APIs instrumented while another consumer needs them', async () => {
      const first = startBufferingData([ConsoleApiName.error])
      const second = startBufferingData()
      registerCleanupTask(() => {
        first.stop()
        second.stop()
      })

      second.restrictConsoleApis([])
      console.error('collected')

      expect(console.log).toBe(originalConsoleLog)
      expect(await collectConsoleMessages(first.observable)).toEqual(['collected'])
    })
    /* eslint-enable no-console */
  })

  describe('dropped data telemetry', () => {
    it('reports the number of dropped values, and the number of dropped and notified values per type', async () => {
      const telemetry = startMockTelemetry()
      mockFetch()
      mockXhr()
      vi.spyOn(console, 'log').mockReturnValue(undefined)
      const runtimeErrorObservable = new Observable<RawError>()
      replaceMockable(trackRuntimeError, () => runtimeErrorObservable)
      const { observable, stop } = startBufferingData([ConsoleApiName.log])
      registerCleanupTask(() => {
        stop()
        resetFetchObservable()
        resetXhrObservable()
        resetConsoleObservable()
      })

      // Use a different number of values per type, notified oldest first, so that the values of
      // each type are counted under the right name: 1 fetch, 2 XHR, 3 errors are dropped.
      void window.fetch('http://fake-url/')
      withXhr({
        setup(xhr) {
          xhr.open('GET', 'http://fake-url/')
          xhr.send()
          xhr.complete(200, 'ok')
        },
        onComplete: noop,
      })
      await waitNextMicrotask()
      for (let i = 0; i < 3; i++) {
        runtimeErrorObservable.notify({} as RawError)
      }
      for (let i = 0; i < 500; i++) {
        /* eslint-disable-next-line no-console */
        console.log('buffered data test log')
      }
      observable.unbuffer()
      await waitNextMicrotask()

      expect(await telemetry.getEvents()).toEqual([
        expect.objectContaining({
          message: 'Early data collection dropped data on unbuffer',
          count: 6,
          dropped: { runtimeError: 3, fetch: 1, xhr: 2, console: 0 },
          notified: { runtimeError: 3, fetch: 1, xhr: 2, console: 500 },
        }),
      ])
    })

    it('counts the values notified between unbuffer and the drop report', async () => {
      const telemetry = startMockTelemetry()
      vi.spyOn(console, 'log').mockReturnValue(undefined)
      const runtimeErrorObservable = new Observable<RawError>()
      replaceMockable(trackRuntimeError, () => runtimeErrorObservable)
      const { observable, stop } = startBufferingData([ConsoleApiName.log])
      registerCleanupTask(() => {
        stop()
        resetConsoleObservable()
      })

      for (let i = 0; i < 501; i++) {
        /* eslint-disable-next-line no-console */
        console.log('buffered data test log')
      }
      observable.unbuffer()
      runtimeErrorObservable.notify({} as RawError)
      await waitNextMicrotask()

      expect(await telemetry.getEvents()).toEqual([
        expect.objectContaining({
          count: 2,
          dropped: { runtimeError: 0, fetch: 0, xhr: 0, console: 2 },
          notified: { runtimeError: 1, fetch: 0, xhr: 0, console: 501 },
        }),
      ])
    })

    it('does not report anything when no value is dropped', async () => {
      const telemetry = startMockTelemetry()
      const { observable, stop } = startBufferingData([])
      registerCleanupTask(stop)

      observable.unbuffer()
      await waitNextMicrotask()

      expect(await telemetry.hasEvents()).toBe(false)
    })
  })
})
