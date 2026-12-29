import { vi } from 'vitest'
import type { ShopifyAnalyticsApi, ShopifyPixelEvent } from '../src/domain/shopifyAnalytics'

export const CHECKOUT_URL = 'https://shop.example/checkouts/cn/abc'

export function createFakeAnalytics() {
  const subscribers = new Map<string, (event: ShopifyPixelEvent) => void>()
  const analytics: ShopifyAnalyticsApi = {
    subscribe: vi.fn().mockImplementation((eventName: string, callback) => {
      subscribers.set(eventName, callback)
    }),
  }
  return {
    analytics,
    emit: (eventName: string, event: ShopifyPixelEvent) => subscribers.get(eventName)?.(event),
  }
}

export function pageViewedEvent(url: string | undefined): ShopifyPixelEvent {
  return {
    name: 'page_viewed',
    id: '1',
    timestamp: '2026-07-06T00:00:00Z',
    context: { document: { location: { href: url } } },
  }
}

export function checkoutEvent(name: string, checkout: object, url = CHECKOUT_URL): ShopifyPixelEvent {
  return { ...pageViewedEvent(url), name, data: { checkout } }
}
