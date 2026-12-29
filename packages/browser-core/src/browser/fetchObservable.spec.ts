import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import type { Subscription } from '@datadog/js-core/util'
import { noop } from '@datadog/js-core/util'
import type { MockFetch, MockFetchManager, MockXhr } from '../../test'
import { registerCleanupTask, mockFetch, mockXhr, collectAsyncCalls } from '../../test'
import type { FetchResolveContext, FetchContext, FetchStartContext } from './fetchObservable'
import { initFetchObservable, resetFetchObservable, ResponseBodyAction } from './fetchObservable'
import type { XhrContext } from './xhrObservable'
import { initXhrObservable } from './xhrObservable'

describe('fetch proxy', () => {
  const FAKE_URL = 'http://fake-url/'
  const FAKE_RELATIVE_URL = '/fake-path'
  const NORMALIZED_FAKE_RELATIVE_URL = `${location.origin}/fake-path`
  let mockFetchManager: MockFetchManager
  let requestsTrackingSubscription: Subscription
  let contextEditionSubscription: Subscription | undefined
  let requests: FetchResolveContext[]
  let originalMockFetch: typeof window.fetch
  let fetch: MockFetch

  beforeEach(() => {
    mockFetchManager = mockFetch()
    // eslint-disable-next-line @typescript-eslint/unbound-method
    originalMockFetch = window.fetch

    requests = []
    requestsTrackingSubscription = initFetchObservable().subscribe((context) => {
      if (context.state === 'resolve') {
        requests.push(context)
      }
    })
    // eslint-disable-next-line @typescript-eslint/unbound-method
    fetch = window.fetch as MockFetch

    registerCleanupTask(() => {
      requestsTrackingSubscription.unsubscribe()
      contextEditionSubscription?.unsubscribe()
      resetFetchObservable()
    })
  })

  it('should track server error', () =>
    new Promise<void>((done) => {
      fetch(FAKE_URL).resolveWith({ status: 500, responseText: 'fetch error' })

      mockFetchManager.whenAllComplete(() => {
        const request = requests[0]
        expect(request.method).toEqual('GET')
        expect(request.url).toEqual(FAKE_URL)
        expect(request.status).toEqual(500)
        expect(request.isAborted).toBe(false)
        expect(request.handlingStack).toBeDefined()
        done()
      })
    }))

  it('should track refused fetch', () =>
    new Promise<void>((done) => {
      fetch(FAKE_URL).rejectWith(new Error('fetch error'))

      mockFetchManager.whenAllComplete(() => {
        const request = requests[0]
        expect(request.method).toEqual('GET')
        expect(request.url).toEqual(FAKE_URL)
        expect(request.status).toEqual(0)
        expect(request.isAborted).toBe(false)
        expect(request.error).toEqual(new Error('fetch error'))
        expect(request.handlingStack).toBeDefined()
        done()
      })
    }))

  it('should track aborted fetch', () =>
    new Promise<void>((done) => {
      fetch(FAKE_URL).abort()

      mockFetchManager.whenAllComplete(() => {
        const request = requests[0]
        expect(request.method).toEqual('GET')
        expect(request.url).toEqual(FAKE_URL)
        expect(request.status).toEqual(0)
        expect(request.isAborted).toBe(true)
        expect(request.error).toEqual(new DOMException('The user aborted a request', 'AbortError'))
        expect(request.handlingStack).toBeDefined()
        done()
      })
    }))

  it('should track fetch aborted by AbortController', () =>
    new Promise<void>((done) => {
      const controller = new AbortController()
      void fetch(FAKE_URL, { signal: controller.signal })
      controller.abort('AbortError')

      mockFetchManager.whenAllComplete(() => {
        const request = requests[0]
        expect(request.method).toEqual('GET')
        expect(request.url).toEqual(FAKE_URL)
        expect(request.status).toEqual(0)
        expect(request.isAborted).toBe(true)
        expect(request.error).toEqual(controller.signal.reason)
        expect(request.handlingStack).toBeDefined()
        done()
      })
    }))

  it('should track opaque fetch', () =>
    new Promise<void>((done) => {
      // https://fetch.spec.whatwg.org/#concept-filtered-response-opaque
      fetch(FAKE_URL).resolveWith({ status: 0, type: 'opaque' })

      mockFetchManager.whenAllComplete(() => {
        const request = requests[0]
        expect(request.method).toEqual('GET')
        expect(request.url).toEqual(FAKE_URL)
        expect(request.status).toEqual(0)
        expect(request.isAborted).toBe(false)
        done()
      })
    }))

  it('should track client error', () =>
    new Promise<void>((done) => {
      fetch(FAKE_URL).resolveWith({ status: 400, responseText: 'Not found' })

      mockFetchManager.whenAllComplete(() => {
        const request = requests[0]
        expect(request.method).toEqual('GET')
        expect(request.url).toEqual(FAKE_URL)
        expect(request.status).toEqual(400)
        expect(request.isAborted).toBe(false)
        done()
      })
    }))

  it('should get method from input', () =>
    new Promise<void>((done) => {
      fetch(FAKE_URL).resolveWith({ status: 500 })
      fetch(new Request(FAKE_URL)).resolveWith({ status: 500 })
      fetch(new Request(FAKE_URL, { method: 'PUT' })).resolveWith({ status: 500 })
      fetch(new Request(FAKE_URL, { method: 'PUT' }), { method: 'POST' }).resolveWith({ status: 500 })
      fetch(new Request(FAKE_URL), { method: 'POST' }).resolveWith({ status: 500 })
      fetch(FAKE_URL, { method: 'POST' }).resolveWith({ status: 500 })
      fetch(FAKE_URL, { method: 'post' }).resolveWith({ status: 500 })
      fetch(null as any).resolveWith({ status: 500 })
      fetch({ method: 'POST' } as any).resolveWith({ status: 500 })
      fetch(FAKE_URL, { method: null as any }).resolveWith({ status: 500 })
      fetch(FAKE_URL, { method: undefined }).resolveWith({ status: 500 })

      mockFetchManager.whenAllComplete(() => {
        expect(requests[0].method).toEqual('GET')
        expect(requests[1].method).toEqual('GET')
        expect(requests[2].method).toEqual('PUT')
        expect(requests[3].method).toEqual('POST')
        expect(requests[4].method).toEqual('POST')
        expect(requests[5].method).toEqual('POST')
        expect(requests[6].method).toEqual('POST')
        expect(requests[7].method).toEqual('GET')
        expect(requests[8].method).toEqual('GET')
        expect(requests[9].method).toEqual('NULL')
        expect(requests[10].method).toEqual('GET')

        done()
      })
    }))

  it('should get the normalized url from input', () =>
    new Promise<void>((done) => {
      fetch(FAKE_URL).rejectWith(new Error('fetch error'))
      fetch(new Request(FAKE_URL)).rejectWith(new Error('fetch error'))
      fetch(null as any).rejectWith(new Error('fetch error'))
      fetch({
        toString() {
          return FAKE_RELATIVE_URL
        },
      } as any).rejectWith(new Error('fetch error'))
      fetch(FAKE_RELATIVE_URL).rejectWith(new Error('fetch error'))
      fetch(new Request(FAKE_RELATIVE_URL)).rejectWith(new Error('fetch error'))

      mockFetchManager.whenAllComplete(() => {
        expect(requests[0].url).toEqual(FAKE_URL)
        expect(requests[1].url).toEqual(FAKE_URL)
        expect(requests[2].url).toMatch(/\/null$/)
        expect(requests[3].url).toEqual(NORMALIZED_FAKE_RELATIVE_URL)
        expect(requests[4].url).toEqual(NORMALIZED_FAKE_RELATIVE_URL)
        expect(requests[5].url).toEqual(NORMALIZED_FAKE_RELATIVE_URL)
        done()
      })
    }))

  it('should keep promise resolved behavior for Response', () =>
    new Promise<void>((done) => {
      const mockFetchPromise = fetch(FAKE_URL)
      const spy = vi.fn()
      mockFetchPromise.then(spy).catch(() => {
        expect.unreachable('Should not have thrown an error!')
      })
      mockFetchPromise.resolveWith({ status: 500 })

      setTimeout(() => {
        expect(spy).toHaveBeenCalled()
        done()
      })
    }))

  it('should keep promise resolved behavior for any other type', () =>
    new Promise<void>((done) => {
      const mockFetchPromise = fetch(FAKE_URL)
      const spy = vi.fn()
      mockFetchPromise.then(spy).catch(() => {
        expect.unreachable('Should not have thrown an error!')
      })
      mockFetchPromise.resolveWith('response' as any)

      setTimeout(() => {
        expect(spy).toHaveBeenCalled()
        done()
      })
    }))

  it('should keep promise rejected behavior for Error', () =>
    new Promise<void>((done) => {
      const mockFetchPromise = fetch(FAKE_URL)
      const spy = vi.fn()
      mockFetchPromise.catch(spy)
      mockFetchPromise.rejectWith(new Error('fetch error'))

      setTimeout(() => {
        expect(spy).toHaveBeenCalled()
        done()
      })
    }))

  it('should keep promise rejected behavior for any other type', () =>
    new Promise<void>((done) => {
      const mockFetchPromise = fetch(FAKE_URL)
      const spy = vi.fn()
      mockFetchPromise.catch(spy)
      mockFetchPromise.rejectWith('fetch error' as any)

      setTimeout(() => {
        expect(spy).toHaveBeenCalled()
        done()
      })
    }))

  it('should allow to enhance the context', () =>
    new Promise<void>((done) => {
      type CustomContext = FetchContext & { foo: string }
      contextEditionSubscription = initFetchObservable().subscribe((rawContext) => {
        const context = rawContext as CustomContext
        if (context.state === 'start') {
          context.foo = 'bar'
        }
      })
      fetch(FAKE_URL).resolveWith({ status: 500, responseText: 'fetch error' })

      mockFetchManager.whenAllComplete(() => {
        expect((requests[0] as CustomContext).foo).toBe('bar')
        done()
      })
    }))

  describe('when unsubscribing', () => {
    it('should stop tracking requests', () =>
      new Promise<void>((done) => {
        requestsTrackingSubscription.unsubscribe()

        fetch(FAKE_URL).resolveWith({ status: 200, responseText: 'ok' })

        mockFetchManager.whenAllComplete(() => {
          expect(requests).toEqual([])
          done()
        })
      }))

    it('should restore original window.fetch', () => {
      requestsTrackingSubscription.unsubscribe()

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(window.fetch).toBe(originalMockFetch)
    })
  })
})

describe('fetch polyfill', () => {
  beforeEach(() => {
    mockFetch()
  })

  it('should observe an XHR-backed polyfill only through XHR', async () => {
    mockXhr()
    window.fetch = Object.assign(
      (input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((resolve) => {
          const xhr = new XMLHttpRequest()
          xhr.open(init?.method || 'GET', input as string)
          xhr.addEventListener('load', () => resolve(new Response(xhr.responseText, { status: xhr.status })))
          xhr.send()
          ;(xhr as unknown as MockXhr).complete(200, 'ok')
        }),
      { polyfill: true }
    )
    const requests: Array<FetchContext | XhrContext> = []
    const fetchSubscription = initFetchObservable().subscribe((context) => requests.push(context))
    const xhrSubscription = initXhrObservable().subscribe((context) => requests.push(context))
    registerCleanupTask(() => {
      fetchSubscription.unsubscribe()
      xhrSubscription.unsubscribe()
    })

    const response = await window.fetch('/polyfilled-request', { method: 'POST' })

    expect(await response.text()).toBe('ok')
    expect(requests).toEqual([
      expect.objectContaining({ state: 'start', method: 'POST', url: `${location.origin}/polyfilled-request` }),
      expect.objectContaining({ state: 'complete', status: 200, responseBody: 'ok' }),
    ])
  })

  ;[undefined, false, 'true'].forEach((polyfill) => {
    it(`should observe fetch when its polyfill marker is ${String(polyfill)}`, async () => {
      // eslint-disable-next-line @typescript-eslint/unbound-method
      Object.assign(window.fetch, { polyfill })
      const onFetch = vi.fn()
      const subscription = initFetchObservable().subscribe(onFetch)
      registerCleanupTask(() => subscription.unsubscribe())

      const responsePromise = (window.fetch as MockFetch)('/request')
      responsePromise.resolveWith({ status: 200 })
      await responsePromise

      expect(onFetch).toHaveBeenCalledWith(expect.objectContaining({ state: 'start' }))
      expect(onFetch).toHaveBeenCalledWith(expect.objectContaining({ state: 'resolve', status: 200 }))
    })
  })

  it('should observe a marked polyfill when XHR is unavailable', async () => {
    // eslint-disable-next-line @typescript-eslint/unbound-method
    Object.assign(window.fetch, { polyfill: true })
    const originalXhr = window.XMLHttpRequest
    delete (window as any).XMLHttpRequest
    registerCleanupTask(() => {
      window.XMLHttpRequest = originalXhr
    })
    const onFetch = vi.fn()
    const subscription = initFetchObservable().subscribe(onFetch)
    registerCleanupTask(() => subscription.unsubscribe())

    const responsePromise = (window.fetch as MockFetch)('/request')
    responsePromise.resolveWith({ status: 200 })
    await responsePromise

    expect(onFetch).toHaveBeenCalledWith(expect.objectContaining({ state: 'start' }))
    expect(onFetch).toHaveBeenCalledWith(expect.objectContaining({ state: 'resolve', status: 200 }))
  })
})

describe('fetch proxy with ResponseBodyAction', () => {
  const FAKE_URL = 'http://fake-url/'
  let mockFetchManager: MockFetchManager
  let requestsTrackingSubscription: Subscription
  let requests: FetchResolveContext[]
  let fetch: MockFetch

  function setupFetchTracking(responseBodyAction: () => ResponseBodyAction) {
    mockFetchManager = mockFetch()
    requests = []
    requestsTrackingSubscription = initFetchObservable({ responseBodyAction }).subscribe((context) => {
      if (context.state === 'resolve') {
        requests.push(context)
      }
    })
    // eslint-disable-next-line @typescript-eslint/unbound-method
    fetch = window.fetch as MockFetch
  }

  afterEach(() => {
    requestsTrackingSubscription?.unsubscribe()
    resetFetchObservable()
  })

  it('should collect response body with COLLECT action', () =>
    new Promise<void>((done) => {
      setupFetchTracking(() => ResponseBodyAction.COLLECT)

      fetch(FAKE_URL).resolveWith({ status: 200, responseText: 'response body content' })

      mockFetchManager.whenAllComplete(() => {
        expect(requests[0].responseBody).toBe('response body content')
        done()
      })
    }))

  it('should not collect response body with IGNORE action', () =>
    new Promise<void>((done) => {
      setupFetchTracking(() => ResponseBodyAction.IGNORE)

      fetch(FAKE_URL).resolveWith({ status: 200, responseText: 'response body content' })

      mockFetchManager.whenAllComplete(() => {
        expect(requests[0].responseBody).toBeUndefined()
        done()
      })
    }))

  it('should not collect response body when body is already used', () =>
    new Promise<void>((done) => {
      setupFetchTracking(() => ResponseBodyAction.COLLECT)

      fetch(FAKE_URL).resolveWith({ status: 200, responseText: 'response body content', bodyUsed: true })

      mockFetchManager.whenAllComplete(() => {
        expect(requests[0].responseBody).toBeUndefined()
        done()
      })
    }))

  it('should not collect response body when body is disturbed', () =>
    new Promise<void>((done) => {
      setupFetchTracking(() => ResponseBodyAction.COLLECT)

      fetch(FAKE_URL).resolveWith({ status: 200, responseText: 'response body content', bodyDisturbed: true })

      mockFetchManager.whenAllComplete(() => {
        expect(requests[0].responseBody).toBeUndefined()
        done()
      })
    }))

  it('should use the highest priority action when multiple getters are registered', () =>
    new Promise<void>((done) => {
      setupFetchTracking(() => ResponseBodyAction.IGNORE)

      initFetchObservable({
        responseBodyAction: () => ResponseBodyAction.COLLECT,
      })

      registerCleanupTask(() => {
        requestsTrackingSubscription.unsubscribe()
      })

      // eslint-disable-next-line @typescript-eslint/unbound-method
      fetch = window.fetch as MockFetch
      fetch(FAKE_URL).resolveWith({ status: 200, responseText: 'response body content' })

      mockFetchManager.whenAllComplete(() => {
        expect(requests[0].responseBody).toBe('response body content')
        done()
      })
    }))
})

describe('fetch proxy arguments', () => {
  const FAKE_URL = 'http://fake-url/'
  const REPLACED_URL = 'http://replaced-url/'
  let originalFetchSpy: Mock

  function setupFetchTracking(onStart: (context: FetchStartContext) => void = noop) {
    originalFetchSpy = vi.spyOn(window, 'fetch').mockReturnValue(Promise.resolve(new Response()))
    const subscription = initFetchObservable().subscribe((context) => {
      if (context.state === 'start') {
        onStart(context)
      }
    })
    registerCleanupTask(() => {
      subscription.unsubscribe()
      resetFetchObservable()
    })
  }

  it('should not add arguments to the original fetch call', () => {
    setupFetchTracking()

    void window.fetch(FAKE_URL)

    expect(originalFetchSpy).toHaveBeenCalledExactlyOnceWith(FAKE_URL)
  })

  it('should pass the input replaced by a subscriber to the original fetch', () => {
    setupFetchTracking((context) => {
      context.input = REPLACED_URL
    })

    void window.fetch(FAKE_URL)

    expect(originalFetchSpy).toHaveBeenCalledExactlyOnceWith(REPLACED_URL)
  })

  it('should pass the init replaced by a subscriber to the original fetch', () => {
    const replacedInit = { method: 'POST' }
    setupFetchTracking((context) => {
      context.init = replacedInit
    })

    void window.fetch(FAKE_URL)

    expect(originalFetchSpy).toHaveBeenCalledExactlyOnceWith(FAKE_URL, replacedInit)
  })
})

describe('fetch proxy with a fetch override resolving without a Response', () => {
  it('should track the request with a status 0', async () => {
    vi.spyOn(window, 'fetch').mockReturnValue(Promise.resolve(undefined as unknown as Response))
    const resolveSpy = vi.fn<(context: FetchResolveContext) => void>()
    const subscription = initFetchObservable().subscribe((context) => {
      if (context.state === 'resolve') {
        resolveSpy(context)
      }
    })
    registerCleanupTask(() => {
      subscription.unsubscribe()
      resetFetchObservable()
    })

    await window.fetch('http://fake-url/')

    await collectAsyncCalls(resolveSpy, 1)
    expect(resolveSpy.mock.lastCall![0]).toEqual(expect.objectContaining({ status: 0, isAborted: false }))
  })
})
