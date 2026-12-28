// Integration: Datadog Shopify App (Theme App Embed on storefront + App Web Pixel Web Worker on checkout).
// Runs: weekly scheduled job (`e2e-shopify-scheduled`, `@shopify-live`, Chromium only) against `devstore-vlkpbg9v.myshopify.com`.
// Flow: store → password → product → add to cart → checkout → click → storefront.
// Verifies: views & clicks on both surfaces, single `_dd_s_v2` session cookie, no duplicate SDK warnings.

import { expect, test } from '@playwright/test'
import {
  SHOPIFY_CHECKOUT_PATH,
  addToCart,
  createTest,
  getOrderedViewUrls,
  getShopifyProductUrl,
} from '../../../lib/framework'

// Serves the local SDK build in place of the one the store loads.
const STORE_URL = 'https://devstore-vlkpbg9v.myshopify.com/'
const PRODUCT_URL = getShopifyProductUrl(STORE_URL)

test.skip(() => test.info().project.name !== 'chromium', 'Shopify dev store is tested on chromium only')

createTest('shopify app tracks the storefront and the checkout in one session @shopify-live')
  .withShopifyApp({ storeUrl: STORE_URL })
  .run(async ({ page, intakeRegistry, flushEvents, withBrowserLogs, flushBrowserLogs }) => {
    // The live-store checkout flow runs close to the default 30s test timeout.
    test.slow()

    await page.goto(PRODUCT_URL)
    await addToCart(page)

    await page.goto(`${STORE_URL}checkout`)
    await page.waitForURL(SHOPIFY_CHECKOUT_PATH)
    // Wait for the app Web Pixel to subscribe to the Shopify events before clicking
    await page.waitForLoadState('networkidle')
    await page.getByRole('textbox', { name: 'Email' }).click()
    // Flush while still on checkout so the app Web Pixel worker sends the click before unloading
    await flushEvents()

    await page.goto(PRODUCT_URL)
    await page.waitForLoadState('networkidle')
    const sessionCookies = (await page.context().cookies()).filter((cookie) => cookie.name.startsWith('_dd_s'))
    await flushEvents()

    expect(getOrderedViewUrls(intakeRegistry)).toEqual([
      STORE_URL,
      PRODUCT_URL,
      expect.stringMatching(SHOPIFY_CHECKOUT_PATH),
      PRODUCT_URL,
    ])

    // Clicks are tracked by the theme app embed on the storefront and by the app Web Pixel on checkout
    const clickViewUrls = intakeRegistry.rumActionEvents
      .filter((event) => event.action.type === 'click')
      .map((event) => event.view.url)
    expect(clickViewUrls).toContain(PRODUCT_URL)
    expect(clickViewUrls).toContainEqual(expect.stringMatching(SHOPIFY_CHECKOUT_PATH))

    // The theme app embed and the app Web Pixel share one session through a single `_dd_s_v2` cookie
    expect(new Set(intakeRegistry.rumEvents.map((event) => event.session.id)).size).toBe(1)
    expect(sessionCookies.map((cookie) => cookie.name)).toEqual(['_dd_s_v2'])

    // The SDK warns when it is loaded or initialized twice
    withBrowserLogs((logs) => {
      expect(logs.filter((log) => /loaded more than once|already initialized/.test(log.message))).toEqual([])
    })
    // The live store logs errors unrelated to the SDK
    flushBrowserLogs()
  })
