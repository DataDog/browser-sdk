import {
  SESSION_STORE_KEY,
  areCookiesAuthorized,
  buildCookieOptions,
  createCookieSessionStore,
  initMemorySessionStoreStrategy,
} from '@datadog/browser-core'
import type { CookieAccessFactory, SessionStoreFactory } from '@datadog/browser-core'
import type { ShopifyAnalyticsApi } from '../shopifyAnalytics'
import { isCheckoutPage } from '../shopifyBindings'
import { createShopifyCookieAccess } from './shopifyCookieAccess'
import type { ShopifyBrowserApi } from './webPixelUtils'

let shopifyBrowserApi: ShopifyBrowserApi
let shopifyAnalytics: ShopifyAnalyticsApi

export function setShopifyBrowserApi(browser: ShopifyBrowserApi, analytics: ShopifyAnalyticsApi) {
  shopifyBrowserApi = browser
  shopifyAnalytics = analytics
}

/**
 * Shares the storefront session through the Web Pixel `browser.cookie` API, the only way to reach
 * cookies from the app pixel worker. Falls back to an isolated in-memory session when Shopify
 * can't persist cookies.
 */
export const createShopifySessionStore: SessionStoreFactory = async (configuration) => {
  const createAccess: CookieAccessFactory = (cookieName, options) =>
    createShopifyCookieAccess(shopifyBrowserApi.cookie, cookieName, options)
  // Undefined with trackSessionAcrossSubdomains: the plugin disables it, but remote configuration can enable it again
  const cookieOptions = buildCookieOptions(configuration)

  if (!cookieOptions || !(await areCookiesAuthorized(createAccess, cookieOptions))) {
    return initMemorySessionStoreStrategy()
  }

  // Legacy-cookie migration reads document.cookie, unavailable in the pixel worker
  return createCookieSessionStore(createAccess(SESSION_STORE_KEY, cookieOptions), cookieOptions, configuration, {
    readLegacyCookie: false,
  })
}

/**
 * The worker sees no DOM activity: expand the session on checkout clicks instead.
 */
export function trackShopifySessionActivity(expandOrRenewSession: () => void) {
  shopifyAnalytics.subscribe('clicked', (event) => {
    if (isCheckoutPage(event)) {
      expandOrRenewSession()
    }
  })
}
