import { describe, expect, it, vi } from 'vitest'
import { display } from '@datadog/browser-core'
import type { RumInitConfiguration, RumPluginOnInitOptions, RumPublicApi } from '@datadog/browser-rum-core'
import { createFakeAnalytics, pageViewedEvent } from '../../test/mockShopifyAnalytics'
import { mockShopifyGlobal } from '../../test/mockShopifyGlobal'
import { shopifyAppPixelPlugin } from './shopifyAppPixelPlugin'
import { getShopifyApi } from './shopifyApi'

const CHECKOUT_URL = 'https://shop.example/checkouts/cn/abc'

function setup(settings: Record<string, unknown> = {}, pageUrl = CHECKOUT_URL) {
  const { analytics, emit } = createFakeAnalytics()
  const api = {
    analytics,
    init: { context: { document: { location: { href: pageUrl } } } },
    settings: { rumConfig: JSON.stringify({ clientToken: 'token', applicationId: 'app-id' }), ...settings },
  }
  const shopify = mockShopifyGlobal(api)
  const publicApi: Partial<RumPublicApi> = { startView: vi.fn() }
  const initConfiguration = { plugins: [{ name: 'some-plugin' }] } as RumInitConfiguration

  const onInitResult = shopifyAppPixelPlugin().onInit!({
    initConfiguration,
    publicApi,
  } as RumPluginOnInitOptions)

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
})
