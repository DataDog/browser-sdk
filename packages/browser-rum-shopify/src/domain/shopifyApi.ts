import { register } from '@shopify/web-pixels-extension'
import type { ExtensionApi, ShopifyGlobal } from '@shopify/web-pixels-extension'
import { globalObject } from '@datadog/js-core/util'

let shopifyApi: Promise<ExtensionApi> | undefined

/**
 * Registers the pixel with Shopify once and resolves with the Web Pixel API. Returns undefined
 * outside a Shopify Web Pixel extension.
 */
export function getShopifyApi(): Promise<ExtensionApi> | undefined {
  if (!shopifyApi) {
    shopifyApi = new Promise((resolve) => register(resolve))
  }
  return shopifyApi
}

export function resetShopifyApi() {
  shopifyApi = undefined
}
