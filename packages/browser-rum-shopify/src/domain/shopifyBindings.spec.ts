import { describe, expect, it, vi } from 'vitest'
import type { RumPublicApi } from '@datadog/browser-rum-core'
import { createFakeAnalytics, pageViewedEvent } from '../../test/mockShopifyAnalytics'
import type { ShopifyPixelEvent } from './shopifyAnalytics'
import { initAppPixelBindings, initShopifyBindings } from './shopifyBindings'

function createFakeRumPublicApi() {
  const startView = vi.fn()
  const addAction = vi.fn()
  const addError = vi.fn()
  const startAction = vi.fn()
  const stopAction = vi.fn()
  const rumPublicApi = { startView, addAction, addError, startAction, stopAction } as unknown as RumPublicApi
  return { rumPublicApi, startView, addAction, addError, startAction, stopAction }
}

describe('initShopifyBindings', () => {
  it('does nothing when the Shopify analytics global is not available', () => {
    const { rumPublicApi, startView } = createFakeRumPublicApi()

    expect(() => initShopifyBindings(rumPublicApi, undefined)).not.toThrow()
    expect(startView).not.toHaveBeenCalled()
  })

  it('maps "page_viewed" to startView with the url, when the page is a checkout page', () => {
    const { rumPublicApi, startView } = createFakeRumPublicApi()
    const { analytics, emit } = createFakeAnalytics()

    initShopifyBindings(rumPublicApi, analytics)
    emit('page_viewed', {
      name: 'page_viewed',
      id: '1',
      timestamp: '2026-07-06T00:00:00Z',
      context: { document: { title: 'Checkout', location: { href: 'https://shop.example/checkout' } } },
    })

    expect(startView).toHaveBeenCalledWith({ url: 'https://shop.example/checkout' })
  })

  describe('"page_viewed" checkout-path gating', () => {
    function emitPageViewed(url: string | undefined) {
      const { rumPublicApi, startView } = createFakeRumPublicApi()
      const { analytics, emit } = createFakeAnalytics()

      initShopifyBindings(rumPublicApi, analytics)
      emit('page_viewed', {
        name: 'page_viewed',
        id: '1',
        timestamp: '2026-07-06T00:00:00Z',
        context: { document: { title: 'Page', location: { href: url } } },
      })

      return startView
    }

    it('starts a view on /checkout, /checkouts/*, and locale-prefixed checkout paths', () => {
      const urls = [
        'https://shop.example/checkout',
        'https://shop.example/checkouts/abc123',
        'https://shop.example/en-us/checkout',
        'https://shop.example/checkout?locale=en',
        'https://shop.example/123456789/checkouts/abc',
      ]

      for (const url of urls) {
        expect(emitPageViewed(url)).toHaveBeenCalledTimes(1)
      }
    })

    it('does not start a view on storefront, /orders/*, Customer Account pages, an unparsable or an undefined url', () => {
      const urls = [
        'https://shop.example/products/foo',
        'https://shop.example/products/checkout',
        'https://shop.example/orders/abc123',
        'https://shop.example/account/orders',
        'https://shop.example/customer_authentication/login?return_to=/checkout',
        '/checkout',
        undefined,
      ]

      for (const url of urls) {
        expect(emitPageViewed(url)).not.toHaveBeenCalled()
      }
    })
  })

  const checkoutContext = { document: { location: { href: 'https://shop.example/checkout' } } }

  it('maps "clicked" to a zero-duration startAction/stopAction pair named after the element id', () => {
    const { rumPublicApi, startAction, stopAction } = createFakeRumPublicApi()
    const { analytics, emit } = createFakeAnalytics()

    initShopifyBindings(rumPublicApi, analytics)
    emit('clicked', {
      name: 'clicked',
      id: '11',
      timestamp: '2026-07-06T00:00:00Z',
      context: checkoutContext,
      data: { element: { id: 'add-to-cart-button', value: undefined, href: undefined } },
    })

    expect(startAction).toHaveBeenCalledWith('add-to-cart-button', { type: 'click' })
    expect(stopAction).toHaveBeenCalledWith('add-to-cart-button', { type: 'click' })
  })

  it('reports "clicked" when the element has no id', () => {
    const { rumPublicApi, startAction, stopAction } = createFakeRumPublicApi()
    const { analytics, emit } = createFakeAnalytics()

    initShopifyBindings(rumPublicApi, analytics)
    emit('clicked', {
      name: 'clicked',
      id: '12',
      timestamp: '2026-07-06T00:00:00Z',
      context: checkoutContext,
      data: { element: {} },
    })

    expect(startAction).toHaveBeenCalledWith('element-without-id', { type: 'click' })
    expect(stopAction).toHaveBeenCalledWith('element-without-id', { type: 'click' })
  })

  it('does not report "clicked" outside a checkout page', () => {
    const { rumPublicApi, startAction, stopAction } = createFakeRumPublicApi()
    const { analytics, emit } = createFakeAnalytics()

    initShopifyBindings(rumPublicApi, analytics)
    emit('clicked', {
      name: 'clicked',
      id: '13',
      timestamp: '2026-07-06T00:00:00Z',
      context: { document: { location: { href: 'https://shop.example/products/foo' } } },
      data: { element: { id: 'add-to-cart-button' } },
    })

    expect(startAction).not.toHaveBeenCalled()
    expect(stopAction).not.toHaveBeenCalled()
  })

  it('maps "ui_extension_errored" to addError with the flattened extension context', () => {
    const { rumPublicApi, addError } = createFakeRumPublicApi()
    const { analytics, emit } = createFakeAnalytics()

    initShopifyBindings(rumPublicApi, analytics)
    emit('ui_extension_errored', {
      name: 'ui_extension_errored',
      id: '10',
      timestamp: '2026-07-06T00:00:00Z',
      context: checkoutContext,
      data: {
        error: {
          message: 'Boom',
          trace: 'stack trace',
          extensionName: 'my-extension',
          extensionTarget: 'purchase.checkout.block.render',
          type: 'RUNTIME',
          appId: 'gid://shopify/App/1',
          appName: 'my-app',
          appVersion: '1.2.3',
        },
      },
    })

    expect(addError).toHaveBeenCalledWith(expect.objectContaining({ message: 'Boom', stack: 'stack trace' }), {
      extensionName: 'my-extension',
      extensionTarget: 'purchase.checkout.block.render',
      extensionErrorType: 'RUNTIME',
      appId: 'gid://shopify/App/1',
      appName: 'my-app',
      appVersion: '1.2.3',
    })
  })
})

describe('initAppPixelBindings', () => {
  const CHECKOUT_URL = 'https://shop.example/checkouts/cn/abc'

  function checkoutEvent(name: string, checkout: object): ShopifyPixelEvent {
    return { ...pageViewedEvent(CHECKOUT_URL), name, data: { checkout } }
  }

  it('calls onCheckout before collecting checkout events as custom actions', () => {
    const { rumPublicApi, addAction } = createFakeRumPublicApi()
    const { analytics, emit } = createFakeAnalytics()
    const onCheckout = vi.fn()
    const checkout = { token: 'checkout-token', order: { id: 'order-id' } }

    addAction.mockImplementation(() => {
      expect(onCheckout).toHaveBeenCalledExactlyOnceWith(checkout)
    })

    initAppPixelBindings(rumPublicApi, analytics, { trackedEvents: ['checkout_completed'], onCheckout })
    emit('checkout_completed', checkoutEvent('checkout_completed', checkout))

    expect(addAction).toHaveBeenCalledExactlyOnceWith('checkout_completed')
  })

  it('only subscribes to the events of trackedEvents, and the always tracked ones', () => {
    const { rumPublicApi } = createFakeRumPublicApi()
    const { analytics } = createFakeAnalytics()

    initAppPixelBindings(rumPublicApi, analytics, { trackedEvents: ['input_changed', 'unknown_event'] })

    const subscribedEvents = vi.mocked(analytics.subscribe).mock.calls.map(([eventName]) => eventName)
    expect(subscribedEvents).toContain('input_changed')
    expect(subscribedEvents).toContain('page_viewed')
    expect(subscribedEvents).toContain('ui_extension_errored')
    expect(subscribedEvents).not.toContain('clicked')
    expect(subscribedEvents).not.toContain('alert_displayed')
    expect(subscribedEvents).not.toContain('checkout_started')
    expect(subscribedEvents).not.toContain('unknown_event')
  })

  it('calls onCheckout for untracked checkout events without emitting an action', () => {
    const { rumPublicApi, addAction } = createFakeRumPublicApi()
    const { analytics, emit } = createFakeAnalytics()
    const onCheckout = vi.fn()

    initAppPixelBindings(rumPublicApi, analytics, { onCheckout })
    emit('checkout_started', checkoutEvent('checkout_started', { token: 'checkout-token' }))

    expect(addAction).not.toHaveBeenCalled()
    expect(onCheckout).toHaveBeenCalledExactlyOnceWith({ token: 'checkout-token' })
  })

  it('only subscribes to always tracked events when trackedEvents is not provided', () => {
    const { rumPublicApi } = createFakeRumPublicApi()
    const { analytics } = createFakeAnalytics()

    initAppPixelBindings(rumPublicApi, analytics)

    const subscribedEvents = vi.mocked(analytics.subscribe).mock.calls.map(([eventName]) => eventName)
    expect(subscribedEvents).toEqual(['page_viewed', 'ui_extension_errored'])
  })

  it('does not forward the buyer input of input events', () => {
    const { rumPublicApi, addAction } = createFakeRumPublicApi()
    const { analytics, emit } = createFakeAnalytics()

    initAppPixelBindings(rumPublicApi, analytics, { trackedEvents: ['input_changed'] })
    emit('input_changed', {
      ...pageViewedEvent(CHECKOUT_URL),
      name: 'input_changed',
      data: { element: { id: 'email', name: 'email', type: 'email', tagName: 'INPUT', value: 'buyer@mail.com' } },
    })

    expect(addAction).toHaveBeenCalledExactlyOnceWith('input_changed', {
      element: { id: 'email', name: 'email', type: 'email', tagName: 'INPUT' },
    })
  })
})
