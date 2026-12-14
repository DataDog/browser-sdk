import type { Page } from '@playwright/test'
import type { RumInitConfiguration, RumPlugin, RumPublicApi } from '@datadog/browser-rum-core'
import type { ExtensionApi, ShopifyGlobal } from '@shopify/web-pixels-extension'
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
