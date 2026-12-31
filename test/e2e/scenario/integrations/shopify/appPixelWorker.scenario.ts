// Integration: Shopify App Web Pixel (`shopifyAppPixelPlugin`) in a local fake Web Worker sandbox.
// Runs: every PR (no external store dependency).
// Verifies: worker boot without unguarded browser APIs, and view URL preservation on session renewal.

import { expect, test } from '@playwright/test'
import { createTest, createWorker } from '../../../lib/framework'

test.describe('app pixel rum', () => {
  // Only checks that the app pixel SDK starts in a worker without using an unguarded browser API.
  createTest('dedicated web worker with app pixel rum')
    .withWorker(createWorker({ dedicated: true, importScripts: true }).withShopifyAppPixel())
    .run(async ({ flushEvents, intakeRegistry, evaluateInWorker }) => {
      await evaluateInWorker(() => {
        self.DD_RUM!.startView()
      })
      await flushEvents()

      expect(intakeRegistry.rumViewEvents.length).toBeGreaterThan(0)
    })

  // The app pixel session store (cookie watch + renew on checkout clicks) is the only way to trigger
  // a session renewal inside a worker: plain workers use a memory session store and track no activity.
  createTest('should keep the url given to startView in the view created by a session renewal in a worker')
    .withWorker(createWorker({ dedicated: true, importScripts: true }).withShopifyAppPixel())
    .run(async ({ intakeRegistry, flushEvents, evaluateInWorker, page }) => {
      await evaluateInWorker(() => {
        // Start a view on the url that the renewed view must keep
        self.shopifyPixelSandbox!.emit('page_viewed', {
          context: { document: { location: { href: 'https://shop.example/checkouts/cn/abc' } } },
        })
        // SESSION_STORE_KEY, inlined because this function runs in the worker
        self.shopifyPixelSandbox!.cookies._dd_s_v2 = 'isExpired=1'
      })
      // The app pixel polls the session cookie every second
      await page.waitForTimeout(1100)

      await evaluateInWorker(() => {
        self.shopifyPixelSandbox!.emit('clicked', {
          context: { document: { location: { href: 'https://shop.example/checkouts/cn/abc' } } },
        })
      })
      await flushEvents()

      // The renewed view must use the url given to startView(), not the worker `location.
      const renewedView = intakeRegistry.rumViewEvents.find((event) => event.view.loading_type === 'session_renewal')
      expect(renewedView?.view.url).toBe('https://shop.example/checkouts/cn/abc')
    })
})
