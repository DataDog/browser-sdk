import { expect, test } from '@playwright/test'
import { createTest, createWorker } from '../lib/framework'

// The app pixel runs RUM in a dedicated Web Worker, like Shopify's Web Pixel sandbox. These tests
// use a local fake sandbox.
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
})
