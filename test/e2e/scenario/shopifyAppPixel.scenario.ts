import { expect, test } from '@playwright/test'
import { createTest } from '../lib/framework'

// Dev store with the Datadog Shopify app installed: the theme app embed on the storefront and the
// app Web Pixel on checkout. The test serves the local SDK build in place of the one the store loads.
const STORE_URL = 'https://devstore-vlkpbg9v.myshopify.com/'
const STORE_PASSWORD = 'sowpia'
const PRODUCT_URL = `${STORE_URL}products/the-collection-snowboard-liquid`
const CHECKOUT_PATH = /\/checkouts?\//

test.skip(() => test.info().project.name !== 'chromium', 'Shopify dev store is tested on chromium only')

// The `@shopify-live` tag selects this test for the scheduled job (see .gitlab-ci.yml): it runs
// on the same schedule as the other Shopify live test (`e2e-shopify-scheduled`). Once a week.
// Store → password → product → add to cart → checkout → click → back to the storefront:
// one session, no duplicate SDK warning.
createTest('shopify app tracks the storefront and the checkout in one session @shopify-live')
  .withShopifyApp({ storeUrl: STORE_URL, password: STORE_PASSWORD })
  .run(async ({ page, intakeRegistry, flushEvents, withBrowserLogs, flushBrowserLogs }) => {
    // The live-store checkout flow runs close to the default 30s test timeout.
    test.slow()

    await page.goto(PRODUCT_URL)
    await page.waitForLoadState('networkidle')
    await Promise.all([
      page.waitForResponse((response) => response.url().includes('/cart/add') && response.ok()),
      page.getByRole('button', { name: 'Add to cart' }).click(),
    ])

    await page.goto(`${STORE_URL}checkout`)
    await page.waitForURL(CHECKOUT_PATH)
    // Wait for the app Web Pixel to subscribe to the Shopify events before clicking
    await page.waitForLoadState('networkidle')
    await page.getByRole('textbox', { name: 'Email' }).click()

    await page.goto(PRODUCT_URL)
    await page.waitForLoadState('networkidle')
    const sessionCookies = (await page.context().cookies()).filter((cookie) => cookie.name.startsWith('_dd_s'))
    await flushEvents()

    const views = [...intakeRegistry.rumViewEvents].sort((a, b) => a.date - b.date)
    const viewUrls = views
      .filter((view, index) => views.findIndex((other) => other.view.id === view.view.id) === index)
      .map((view) => view.view.url)
    expect(viewUrls).toEqual([STORE_URL, PRODUCT_URL, expect.stringMatching(CHECKOUT_PATH), PRODUCT_URL])

    // Clicks are tracked by the theme app embed on the storefront and by the app Web Pixel on checkout
    const clickViewUrls = intakeRegistry.rumActionEvents
      .filter((event) => event.action.type === 'click')
      .map((event) => event.view.url)
    expect(clickViewUrls).toContain(PRODUCT_URL)
    expect(clickViewUrls).toContainEqual(expect.stringMatching(CHECKOUT_PATH))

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
