import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { RumInitConfiguration, RumPlugin, RumPublicApi } from '@datadog/browser-rum-core'
import type { ExtensionApi, ShopifyGlobal } from '@shopify/web-pixels-extension'
import { getShopifyStorePassword } from '../../../../scripts/lib/secrets.ts'
import type { IntakeRegistry } from './intakeRegistry'

// Mirrors browser-rum-shopify's CHECKOUT_PATH_PATTERN (shopifyBindings.ts). Also matches the
// thank-you page, since its path still starts with /checkouts/.
export const SHOPIFY_CHECKOUT_PATH = /\/(([a-z]{2}(-[a-z0-9]+)?)\/)?(checkouts?)(\/|$)/i

// Product from Shopify's default generated test catalog, shared across dev stores.
const SHOPIFY_PRODUCT_PATH = 'products/the-multi-managed-snowboard'

export function getShopifyProductUrl(storeUrl: string): string {
  return new URL(SHOPIFY_PRODUCT_PATH, storeUrl).href
}

// Dev stores gate every page behind a storefront password until unlocked for the session.
const PASSWORD_PATH = /\/password\/?$/

export async function unlockShopifyStorePassword(page: Page): Promise<void> {
  if (!PASSWORD_PATH.test(new URL(page.url()).pathname)) {
    return
  }

  await page.getByRole('textbox', { name: /password/i }).fill(getShopifyStorePassword())
  await page.getByRole('button', { name: /enter/i }).click()
  await page.waitForURL((url) => !PASSWORD_PATH.test(url.pathname))
}

/**
 * Adds the current product to the cart and waits until Shopify persists it in `/cart.js`.
 */
export async function addToCart(page: Page): Promise<void> {
  // Wait for the product form's custom element to hydrate its AJAX submit handler, otherwise
  // clicking "Add to cart" below can fall through to a native form submission instead.
  await page.waitForLoadState('networkidle')

  // Poll the cart API directly instead of a fixed delay: the checkout session Shopify creates
  // can lag slightly behind the /cart/add response with no other client-visible signal.
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/cart/add') && response.ok()),
    page.getByRole('button', { name: 'Add to cart' }).click(),
  ])

  const getCartItemCount = () =>
    page.evaluate(async () => {
      const response = await fetch('/cart.js')
      // Treat a transient store-side 5xx as "not there yet" so expect.poll retries instead of
      // failing on a JSON parse error.
      if (!response.ok) {
        return 0
      }
      const cart = (await response.json()) as { item_count: number }
      return cart.item_count
    })
  await expect.poll(getCartItemCount).toBeGreaterThan(0)
}

export function getOrderedViewUrls(intakeRegistry: IntakeRegistry): string[] {
  return [...intakeRegistry.rumViewEvents]
    .sort((a, b) => a.date - b.date)
    .filter((event, index, events) => events.findIndex((other) => other.view.id === event.view.id) === index)
    .map((event) => event.view.url)
}

declare global {
  interface Window {
    shopify?: ShopifyGlobal
    shopifyPixelSandbox?: ShopifyPixelSandbox
  }
}

export interface ShopifyPixelSandbox {
  cookies: Record<string, string>
  emit: (name: string, event: unknown) => void
}

/**
 * Worker `rumInit` for the app pixel: fakes the Shopify Web Pixel sandbox, then starts RUM with
 * `shopifyAppPixelPlugin()`. Tests drive it through `self.shopifyPixelSandbox` in `evaluateInWorker()`.
 */
export function initShopifyAppPixel(configuration: RumInitConfiguration) {
  const cookies: Record<string, string> = {}
  const subscribers: Record<string, Array<(event: unknown) => void>> = {}
  self.shopifyPixelSandbox = {
    cookies,
    emit: (name, event) => subscribers[name]?.forEach((callback) => callback(event)),
  }

  const cookie: ExtensionApi['browser']['cookie'] = {
    get: (name) => Promise.resolve(cookies[name!] ?? ''),
    set: (cookieString) => {
      const separatorIndex = cookieString.indexOf('=')
      cookies[cookieString.slice(0, separatorIndex)] = cookieString.slice(separatorIndex + 1).split(';')[0]
      return Promise.resolve(cookieString)
    },
  }
  const analytics: ExtensionApi['analytics'] = {
    subscribe: (name, callback) => {
      ;(subscribers[name] ??= []).push(callback as (event: unknown) => void)
      return () => true
    },
  }
  // Only fakes the parts of the Web Pixel API used by the SDK
  const api = {
    init: {
      context: { document: { location: { href: 'https://shop.example/checkouts/cn/abc' } } },
      data: { shop: { name: 'Shop', myshopifyDomain: 'shop.myshopify.com' } },
    },
    settings: { rumConfig: JSON.stringify(configuration) },
    browser: { cookie },
    analytics,
  } as unknown as ExtensionApi
  self.shopify = { extend: (_extensionPoint, render) => render(api) }

  const datadogRum = self.DD_RUM as RumPublicApi & { shopifyAppPixelPlugin: () => RumPlugin }
  datadogRum.init({ ...configuration, plugins: [datadogRum.shopifyAppPixelPlugin()] })
}
