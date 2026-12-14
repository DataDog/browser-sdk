import {
  SESSION_STORE_KEY,
  areCookiesAuthorized,
  createCookieSessionStore,
  initMemorySessionStoreStrategy,
} from '@datadog/browser-core'
import type { CookieAccessFactory, SessionStoreFactory } from '@datadog/browser-core'
import { getShopifyApi } from '../shopifyApi'
import { createShopifyCookieAccess } from './shopifyCookieAccess'

/**
 * Shares the storefront session through the Web Pixel `browser.cookie` API, the only way to reach
 * cookies from the app pixel worker. Falls back to an isolated in-memory session when Shopify
 * can't persist cookies.
 */
export const createShopifyAppPixelSessionStore: SessionStoreFactory = async (configuration) => {
  // Already resolved: RUM starts the session manager after the plugin onInit, which waits for this API
  const api = await getShopifyApi()
  const createAccess: CookieAccessFactory = (cookieName) => createShopifyCookieAccess(api.browser.cookie, cookieName)
  if (!(await areCookiesAuthorized(createAccess, {}))) {
    return initMemorySessionStoreStrategy()
  }

  return createCookieSessionStore(createAccess(SESSION_STORE_KEY, {}), {}, configuration)
}
