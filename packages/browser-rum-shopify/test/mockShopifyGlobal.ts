import type { ExtensionApi, ShopifyGlobal } from '@shopify/web-pixels-extension'
import { registerCleanupTask } from '@datadog/browser-core/test'
import { resetShopifyApi } from '../src/domain/shopifyApi'

/**
 * Fakes the `shopify` global of the Web Pixel sandbox: `extend` calls back with the given API.
 */
export function mockShopifyGlobal(api: Partial<ExtensionApi>) {
  const shopify: ShopifyGlobal = {
    extend: jasmine
      .createSpy('extend')
      .and.callFake((_target: string, callback: (api: ExtensionApi) => void) => callback(api as ExtensionApi)),
  }
  ;(window as { shopify?: ShopifyGlobal }).shopify = shopify
  registerCleanupTask(() => {
    delete (window as { shopify?: ShopifyGlobal }).shopify
    resetShopifyApi()
  })
  return shopify
}
