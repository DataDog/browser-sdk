import { vi } from 'vitest'
import type { ExtensionApi, ShopifyGlobal } from '@shopify/web-pixels-extension'
import { registerCleanupTask } from '@datadog/browser-core/test'
import { resetShopifyApi } from '../src/domain/shopifyApi'

export const SHOPIFY_INIT_DATA = {
  shop: { name: 'Shop', myshopifyDomain: 'shop.myshopify.com', countryCode: 'ES' },
  customer: null,
} as any

/**
 * Fakes the `shopify` global of the Web Pixel sandbox: `extend` calls back with the given API.
 */
export function mockShopifyGlobal(api: object) {
  const shopify: ShopifyGlobal = {
    extend: vi.fn((_target: string, callback: (api: ExtensionApi) => void) => callback(api as ExtensionApi)),
  }
  ;(window as { shopify?: ShopifyGlobal }).shopify = shopify
  registerCleanupTask(() => {
    delete (window as { shopify?: ShopifyGlobal }).shopify
    resetShopifyApi()
  })
  return shopify
}
