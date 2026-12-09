import {
  SESSION_STORE_KEY,
  areCookiesAuthorized,
  createCookieSessionStore,
  initMemorySessionStoreStrategy,
} from '@datadog/browser-core'
import type { CookieAccessFactory, SessionStoreFactory } from '@datadog/browser-core'
import { monitorError } from '@datadog/js-core/monitor'
import { getShopifyApi } from '../shopifyApi'
import type { ShopifyAnalyticsApi } from '../shopifyAnalytics'
import { isCheckoutPage } from '../shopifyBindings'
import { createShopifyCookieAccess } from './shopifyCookieAccess'

/**
 * Shares the storefront session through the Web Pixel `browser.cookie` API, the only way to reach
 * cookies from the app pixel worker. Falls back to an isolated in-memory session when Shopify
 * can't persist cookies.
 */
export const createShopifyAppPixelSessionStore: SessionStoreFactory = async (configuration) => {
  // Resolved: the plugin onInit, which awaits the same API, runs before the session manager starts
  const api = await getShopifyApi()
  const createAccess: CookieAccessFactory = (cookieName) => createShopifyCookieAccess(api.browser.cookie, cookieName)
  if (!(await areCookiesAuthorized(createAccess, {}))) {
    return initMemorySessionStoreStrategy()
  }

  // Legacy-cookie migration reads document.cookie, unavailable in the pixel worker
  return createCookieSessionStore(createAccess(SESSION_STORE_KEY, {}), {}, configuration, {
    readLegacyCookie: false,
  })
}

/**
 * The worker sees no DOM activity: expand the session on checkout clicks instead.
 */
export function trackShopifySessionActivity(expandOrRenewSession: () => void) {
  getShopifyApi()
    .then((api) => {
      const analytics: ShopifyAnalyticsApi = api.analytics
      analytics.subscribe('clicked', (event) => {
        if (isCheckoutPage(event)) {
          expandOrRenewSession()
        }
      })
    })
    .catch(monitorError)
}
