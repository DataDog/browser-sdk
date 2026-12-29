import { describe, expect, it, vi } from 'vitest'
import { display } from '@datadog/browser-core'
import type { RumInitConfiguration, RumPluginOnInitOptions, RumPublicApi } from '@datadog/browser-rum-core'
import { createFakeAnalytics, pageViewedEvent } from '../../test/mockShopifyAnalytics'
import { mockShopifyGlobal } from '../../test/mockShopifyGlobal'
import type { ShopifyPixelEvent } from './shopifyAnalytics'
import { shopifyAppPixelPlugin } from './shopifyAppPixelPlugin'
import { getShopifyApi } from './shopifyApi'

const CHECKOUT_URL = 'https://shop.example/checkouts/cn/abc'

function setup(settings: Record<string, unknown> = {}, pageUrl = CHECKOUT_URL) {
  const { analytics, emit } = createFakeAnalytics()
  const api = {
    analytics,
    init: {
      context: { document: { location: { href: pageUrl } } },
      data: { shop: { name: 'Shop', myshopifyDomain: 'shop.myshopify.com', countryCode: 'ES' }, customer: null },
    },
    settings: { rumConfig: JSON.stringify({ clientToken: 'token', applicationId: 'app-id' }), ...settings },
  }
  const shopify = mockShopifyGlobal(api)
  const publicApi = {
    startView: vi.fn(),
    startAction: vi.fn(),
    stopAction: vi.fn(),
    addAction: vi.fn(),
    setGlobalContextProperty: vi.fn(),
  } satisfies Partial<RumPublicApi>
  const initConfiguration = { plugins: [{ name: 'some-plugin' }] } as RumInitConfiguration

  const onInitResult = shopifyAppPixelPlugin().onInit!({
    initConfiguration,
    publicApi,
  } as unknown as RumPluginOnInitOptions)

  return { api, shopify, emit, publicApi, initConfiguration, onInitResult }
}

describe('shopifyAppPixelPlugin', () => {
  for (const pageUrl of [
    'https://shop.example/products/shirt',
    'https://shop.example/customer_authentication/login?return_to=/checkout',
  ]) {
    it(`aborts initialization outside of checkout pages (${pageUrl})`, async () => {
      const { initConfiguration, onInitResult } = setup({}, pageUrl)

      expect(await onInitResult).toBe(false)
      expect(initConfiguration.applicationId).toBeUndefined()
    })
  }

  it('initializes on checkout pages with query parameters', async () => {
    const { initConfiguration, onInitResult } = setup({}, 'https://shop.example/checkout?locale=en')

    expect(await onInitResult).toBeUndefined()
    expect(initConfiguration.applicationId).toBe('app-id')
  })

  for (const rumConfig of [undefined, 'not json', 'null', '[]', '"token"']) {
    it(`aborts initialization when rumConfig is ${String(rumConfig)}`, async () => {
      const displaySpy = vi.spyOn(display, 'error').mockReturnValue(undefined)

      const { onInitResult } = setup({ rumConfig })

      expect(await onInitResult).toBe(false)
      expect(displaySpy).toHaveBeenCalledExactlyOnceWith('Shopify settings.rumConfig must contain a JSON object')
    })
  }

  it('merges rumConfig into the init configuration and forces the worker configuration', async () => {
    const { initConfiguration, onInitResult } = setup()

    expect(await onInitResult).toBeUndefined()
    expect(initConfiguration).toEqual(
      expect.objectContaining({
        clientToken: 'token',
        applicationId: 'app-id',
        trackViewsManually: true,
        trackUserInteractions: false,
        trackResources: false,
        trackLongTasks: false,
        trackViewMetricsManually: true,
        sessionReplaySampleRate: 0,
        profilingSampleRate: 0,
      })
    )
  })

  it('keeps the plugins passed to init() when the rumConfig settings contain a plugins value', async () => {
    const { initConfiguration, onInitResult } = setup({ rumConfig: JSON.stringify({ plugins: [] }) })

    expect(await onInitResult).toBeUndefined()
    expect(initConfiguration.plugins).toEqual([{ name: 'some-plugin' }])
  })

  it('registers the pixel once and shares the Web Pixel API with the session store', async () => {
    const { api, shopify, onInitResult } = setup()

    expect(await onInitResult).toBeUndefined()
    expect((await getShopifyApi()).settings).toBe(api.settings)
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(shopify.extend).toHaveBeenCalledExactlyOnceWith('WebPixel::Render', expect.any(Function))
  })

  it('starts a view with the page URL on page_viewed', async () => {
    const { emit, publicApi, onInitResult } = setup()

    expect(await onInitResult).toBeUndefined()
    emit('page_viewed', pageViewedEvent('https://shop.example/checkouts/cn/abc'))

    expect(publicApi.startView).toHaveBeenCalledExactlyOnceWith({ url: 'https://shop.example/checkouts/cn/abc' })
  })

  describe('tracked events', () => {
    function checkoutEvent(name: string, checkout: object): ShopifyPixelEvent {
      return { ...pageViewedEvent(CHECKOUT_URL), name, data: { checkout } }
    }

    it('collects the checkout events as custom actions, after updating the checkout context', async () => {
      const { emit, publicApi, onInitResult } = setup()
      await onInitResult
      publicApi.addAction.mockImplementation(() => {
        expect(publicApi.setGlobalContextProperty).toHaveBeenLastCalledWith('shopify', {
          shop: { name: 'Shop', myshopifyDomain: 'shop.myshopify.com' },
          checkout: {
            token: 'checkout-token',
            order: { id: 'order-id' },
            totalPrice: { amount: 10 },
            currencyCode: 'EUR',
          },
        })
      })

      emit(
        'checkout_completed',
        checkoutEvent('checkout_completed', {
          token: 'checkout-token',
          order: { id: 'order-id' },
          totalPrice: { amount: 10 },
          currencyCode: 'EUR',
        })
      )

      expect(publicApi.addAction).toHaveBeenCalledExactlyOnceWith('checkout_completed')
    })

    it('only subscribes to the events of the trackedEvents setting, and the always tracked ones', async () => {
      const { api, onInitResult } = setup({ trackedEvents: 'input_changed,unknown_event' })
      await onInitResult

      const subscribedEvents = vi.mocked(api.analytics.subscribe).mock.calls.map(([eventName]) => eventName)
      expect(subscribedEvents).toContain('input_changed')
      expect(subscribedEvents).toContain('page_viewed')
      expect(subscribedEvents).toContain('ui_extension_errored')
      expect(subscribedEvents).not.toContain('clicked')
      expect(subscribedEvents).not.toContain('alert_displayed')
      expect(subscribedEvents).not.toContain('unknown_event')
    })

    it('keeps the checkout context up to date for untracked checkout events', async () => {
      const { emit, publicApi, onInitResult } = setup({ trackedEvents: 'none' })
      await onInitResult

      emit('checkout_started', checkoutEvent('checkout_started', { token: 'checkout-token' }))

      expect(publicApi.addAction).not.toHaveBeenCalled()
      expect(publicApi.setGlobalContextProperty).toHaveBeenLastCalledWith(
        'shopify',
        expect.objectContaining({ checkout: { token: 'checkout-token' } })
      )
    })

    it('collects the default events when the trackedEvents setting is not set', async () => {
      const { api, onInitResult } = setup()
      await onInitResult

      const subscribedEvents = vi.mocked(api.analytics.subscribe).mock.calls.map(([eventName]) => eventName)
      expect(subscribedEvents).toEqual(expect.arrayContaining(['clicked', 'alert_displayed', 'checkout_completed']))
      expect(subscribedEvents).not.toContain('input_changed')
      expect(subscribedEvents).not.toContain('form_submitted')
    })

    it('does not forward the buyer input of input events', async () => {
      const { emit, publicApi, onInitResult } = setup({ trackedEvents: 'input_changed' })
      await onInitResult

      emit('input_changed', {
        ...pageViewedEvent(CHECKOUT_URL),
        name: 'input_changed',
        data: { element: { id: 'email', name: 'email', type: 'email', tagName: 'INPUT', value: 'buyer@mail.com' } },
      })

      expect(publicApi.addAction).toHaveBeenCalledExactlyOnceWith('input_changed', {
        element: { id: 'email', name: 'email', type: 'email', tagName: 'INPUT' },
      })
    })
  })

  describe('attached context', () => {
    it('sets the data at the paths of the attachedContext setting as shopify global context', async () => {
      const { publicApi, onInitResult } = setup({ attachedContext: 'shop.countryCode,shop.name' })
      await onInitResult

      expect(publicApi.setGlobalContextProperty).toHaveBeenCalledExactlyOnceWith('shopify', {
        shop: { countryCode: 'ES', name: 'Shop' },
      })
    })

    it('leaves out missing and empty values', async () => {
      const { publicApi, onInitResult } = setup({
        attachedContext: 'customer.email,shop.missing.value,none',
      })
      await onInitResult

      expect(publicApi.setGlobalContextProperty).toHaveBeenCalledExactlyOnceWith('shopify', {})
    })
  })
})
