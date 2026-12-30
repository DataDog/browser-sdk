import { describe, expect, it, vi } from 'vitest'
import { createFakeRumPublicApi } from '../../test/mockRumApi'
import { CHECKOUT_URL, checkoutEvent, createFakeAnalytics, pageViewedEvent } from '../../test/mockShopifyAnalytics'
import { initAppPixelBindings, initShopifyBindings } from './shopifyBindings'

describe('initShopifyBindings', () => {
  it('does nothing when the Shopify analytics global is not available', () => {
    const { rumPublicApi, startView } = createFakeRumPublicApi()

    expect(() => initShopifyBindings(rumPublicApi, undefined)).not.toThrow()
    expect(startView).not.toHaveBeenCalled()
  })

  describe('page_viewed', () => {
    function emitPageViewed(url: string | undefined) {
      const { rumPublicApi, startView } = createFakeRumPublicApi()
      const { analytics, emit } = createFakeAnalytics()

      initShopifyBindings(rumPublicApi, analytics)
      emit('page_viewed', pageViewedEvent(url))

      return startView
    }

    it('maps "page_viewed" to startView with the url on checkout pages', () => {
      expect(emitPageViewed(CHECKOUT_URL)).toHaveBeenCalledExactlyOnceWith({ url: CHECKOUT_URL })
    })

    it('starts a view on /checkout, /checkouts/*, locale-prefixed, and shop-id-prefixed checkout paths', () => {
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

  describe('clicked', () => {
    it('maps "clicked" to a zero-duration startAction/stopAction pair named after the element id', () => {
      const { rumPublicApi, startAction, stopAction } = createFakeRumPublicApi()
      const { analytics, emit } = createFakeAnalytics()

      initShopifyBindings(rumPublicApi, analytics)
      emit('clicked', {
        ...pageViewedEvent(CHECKOUT_URL),
        name: 'clicked',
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
        ...pageViewedEvent(CHECKOUT_URL),
        name: 'clicked',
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
        ...pageViewedEvent('https://shop.example/products/foo'),
        name: 'clicked',
        data: { element: { id: 'add-to-cart-button' } },
      })

      expect(startAction).not.toHaveBeenCalled()
      expect(stopAction).not.toHaveBeenCalled()
    })
  })

  describe('ui_extension_errored', () => {
    it('maps "ui_extension_errored" to addError with the flattened extension context', () => {
      const { rumPublicApi, addError } = createFakeRumPublicApi()
      const { analytics, emit } = createFakeAnalytics()

      initShopifyBindings(rumPublicApi, analytics)
      emit('ui_extension_errored', {
        ...pageViewedEvent(CHECKOUT_URL),
        name: 'ui_extension_errored',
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
})

describe('initAppPixelBindings', () => {
  describe('event filtering', () => {
    it('only subscribes to always tracked events when trackedEvents is not provided', () => {
      const { rumPublicApi } = createFakeRumPublicApi()
      const { analytics } = createFakeAnalytics()

      initAppPixelBindings(rumPublicApi, analytics)

      const subscribedEvents = vi.mocked(analytics.subscribe).mock.calls.map(([eventName]) => eventName)
      expect(subscribedEvents).toEqual(['page_viewed', 'ui_extension_errored'])
    })

    it('only subscribes to the events of trackedEvents and the always tracked ones', () => {
      const { rumPublicApi } = createFakeRumPublicApi()
      const { analytics } = createFakeAnalytics()

      initAppPixelBindings(rumPublicApi, analytics, { trackedEvents: ['input_changed', 'unknown_event'] })

      const subscribedEvents = vi.mocked(analytics.subscribe).mock.calls.map(([eventName]) => eventName)
      expect(subscribedEvents).toEqual(['page_viewed', 'ui_extension_errored', 'input_changed'])
    })
  })

  describe('checkout events', () => {
    it('calls onCheckout before collecting tracked checkout events as custom actions', () => {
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

    it('calls onCheckout for untracked checkout events without emitting an action', () => {
      const { rumPublicApi, addAction } = createFakeRumPublicApi()
      const { analytics, emit } = createFakeAnalytics()
      const onCheckout = vi.fn()

      initAppPixelBindings(rumPublicApi, analytics, { onCheckout })
      emit('checkout_started', checkoutEvent('checkout_started', { token: 'checkout-token' }))

      expect(addAction).not.toHaveBeenCalled()
      expect(onCheckout).toHaveBeenCalledExactlyOnceWith({ token: 'checkout-token' })
    })
  })

  describe('alert, form and input events', () => {
    it('collects alert_displayed without the field value', () => {
      const { rumPublicApi, addAction } = createFakeRumPublicApi()
      const { analytics, emit } = createFakeAnalytics()

      initAppPixelBindings(rumPublicApi, analytics, { trackedEvents: ['alert_displayed'] })
      emit('alert_displayed', {
        ...pageViewedEvent(CHECKOUT_URL),
        name: 'alert_displayed',
        data: { alert: { type: 'error', target: 'email', message: 'Invalid email', value: 'not-an-email' } },
      })

      expect(addAction).toHaveBeenCalledExactlyOnceWith('alert_displayed', {
        alert: { type: 'error', target: 'email', message: 'Invalid email' },
      })
    })

    it('collects form_submitted without form elements', () => {
      const { rumPublicApi, addAction } = createFakeRumPublicApi()
      const { analytics, emit } = createFakeAnalytics()

      initAppPixelBindings(rumPublicApi, analytics, { trackedEvents: ['form_submitted'] })
      emit('form_submitted', {
        ...pageViewedEvent(CHECKOUT_URL),
        name: 'form_submitted',
        data: { element: { id: 'checkout-form', action: '/checkout', elements: [{ value: 'secret' }] } },
      })

      expect(addAction).toHaveBeenCalledExactlyOnceWith('form_submitted', {
        element: { id: 'checkout-form', action: '/checkout' },
      })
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
})
