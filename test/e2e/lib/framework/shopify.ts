import type { Page } from '@playwright/test'
import type { RumInitConfiguration, RumPlugin, RumPublicApi } from '@datadog/browser-rum-core'
import { getShopifyStorePassword } from '../../../../scripts/lib/secrets.ts'

// A Datadog-owned dev store, password-protected, used only to exercise browser-rum-shopify
// against a real storefront + checkout + Custom Pixel sandbox.
export const SHOPIFY_STORE_URL = 'https://custom-pixel-e2e.myshopify.com/'

// Dev stores gate every page behind a storefront password until unlocked for the session.
const PASSWORD_PATH = /\/password\/?$/

export async function unlockShopifyStorePassword(page: Page, password?: string): Promise<void> {
  if (!PASSWORD_PATH.test(new URL(page.url()).pathname)) {
    return
  }

  await page.getByRole('textbox', { name: /password/i }).fill(password ?? getShopifyStorePassword())
  await page.getByRole('button', { name: /enter/i }).click()
  await page.waitForURL((url) => !PASSWORD_PATH.test(url.pathname))
}

/**
 * Worker `rumInit` for the app pixel: fakes the Shopify Web Pixel sandbox, then starts RUM with
 * `shopifyAppPixelPlugin()`.
 */
export function initShopifyAppPixel(configuration: RumInitConfiguration) {
  // `browser.cookie` persists nothing, so the session is in memory
  const api = {
    init: { context: { document: { location: { href: 'https://shop.example/checkouts/cn/abc' } } } },
    settings: { rumConfig: JSON.stringify(configuration) },
    browser: { cookie: { get: () => Promise.resolve(''), set: () => Promise.resolve('') } },
    analytics: { subscribe: () => undefined },
  }
  ;(self as unknown as { shopify: unknown }).shopify = {
    extend: (_target: string, render: (pixelApi: typeof api) => void) => render(api),
  }

  const datadogRum = self.DD_RUM as RumPublicApi & { shopifyAppPixelPlugin: () => RumPlugin }
  datadogRum.init({ ...configuration, plugins: [datadogRum.shopifyAppPixelPlugin()] })
}
