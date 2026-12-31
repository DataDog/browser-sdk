import { describe, expect, it, vi } from 'vitest'
import { display } from '@datadog/browser-core'
import type { RumInitConfiguration } from '@datadog/browser-rum-core'
import { createFakeAssembleEvent, createFakeRumPublicApi } from '../../test/mockRumApi'
import { CHECKOUT_URL, checkoutEvent, createFakeAnalytics, pageViewedEvent } from '../../test/mockShopifyAnalytics'
import { SHOPIFY_INIT_DATA, mockShopifyGlobal } from '../../test/mockShopifyGlobal'
import { shopifyAppPixelPlugin } from './shopifyAppPixelPlugin'
import { getShopifyApi } from './shopifyApi'

function setup(settings: Record<string, unknown> = {}, pageUrl = CHECKOUT_URL) {
  const { analytics, emit } = createFakeAnalytics()
  const { registerAssembleEventHook, assembleEvent } = createFakeAssembleEvent()
  const { rumPublicApi, startView, addAction } = createFakeRumPublicApi()
  const api = {
    analytics,
    init: { context: { document: { location: { href: pageUrl } } }, data: SHOPIFY_INIT_DATA },
    settings: { rumConfig: JSON.stringify({ clientToken: 'token', applicationId: 'app-id' }), ...settings },
  }
  const shopify = mockShopifyGlobal(api)
  const initConfiguration = { plugins: [{ name: 'some-plugin' }] } as RumInitConfiguration

  const onInitResult = shopifyAppPixelPlugin().onInit!({
    initConfiguration,
    publicApi: rumPublicApi,
    registerAssembleEventHook,
  } as any)

  return { api, shopify, emit, assembleEvent, startView, addAction, initConfiguration, onInitResult }
}

describe('shopifyAppPixelPlugin', () => {
  describe('initialization', () => {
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

    it('registers the pixel once and shares the Web Pixel API with the session store', async () => {
      const { api, shopify, onInitResult } = setup()

      expect(await onInitResult).toBeUndefined()
      expect((await getShopifyApi()).settings).toBe(api.settings)
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(shopify.extend).toHaveBeenCalledExactlyOnceWith('WebPixel::Render', expect.any(Function))
    })
  })

  describe('configuration', () => {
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
  })

  describe('events and context', () => {
    it('starts a view with the page URL on page_viewed', async () => {
      const { emit, startView, onInitResult } = setup()

      expect(await onInitResult).toBeUndefined()
      emit('page_viewed', pageViewedEvent(CHECKOUT_URL))

      expect(startView).toHaveBeenCalledExactlyOnceWith({ url: CHECKOUT_URL })
    })

    it('does not attach shopify context when attachedContext is none', async () => {
      const { assembleEvent, onInitResult } = setup({ attachedContext: 'none' })
      await onInitResult

      expect(assembleEvent('view')).toBeUndefined()
    })

    it('attaches initial shopify context during onInit and updates checkout context before checkout actions', async () => {
      const { emit, assembleEvent, addAction, onInitResult } = setup({
        trackedEvents: 'checkout_completed',
        attachedContext: 'shop.name,checkout.token,checkout.order.id',
      })
      await onInitResult

      expect(assembleEvent('view')).toEqual({
        type: 'view',
        context: { shopify: { shop: { name: 'Shop' } } },
      })

      addAction.mockImplementation(() => {
        expect(assembleEvent('action')).toEqual({
          type: 'action',
          context: {
            shopify: {
              shop: { name: 'Shop' },
              checkout: { token: 'checkout-token', order: { id: 'order-id' } },
            },
          },
        })
      })

      emit(
        'checkout_completed',
        checkoutEvent('checkout_completed', { token: 'checkout-token', order: { id: 'order-id' } })
      )

      expect(addAction).toHaveBeenCalledExactlyOnceWith('checkout_completed')
    })
  })
})
