import { beforeEach, describe, expect, it } from 'vitest'
import {
  createTrackingConsentState,
  SESSION_STORE_KEY,
  startSessionManager,
  stopSessionManager,
  TrackingConsent,
} from '@datadog/browser-core'
import {
  LOW_HASH_UUID,
  mockBaseConfiguration,
  mockClock,
  mockCookies,
  registerCleanupTask,
} from '@datadog/browser-core/test'
import { createFakeShopifyCookie } from '../../../test/mockShopifyCookie'
import { mockShopifyGlobal } from '../../../test/mockShopifyGlobal'
import { createShopifyAppPixelSessionStore } from './shopifySessionStore'

describe('Shopify session store', () => {
  beforeEach(() => {
    mockClock()
    registerCleanupTask(() => {
      stopSessionManager()
    })
  })

  function startManager() {
    return startSessionManager(
      mockBaseConfiguration(),
      createTrackingConsentState(TrackingConsent.GRANTED),
      createShopifyAppPixelSessionStore
    )
  }

  function spyOnDocumentCookie() {
    const { getter, setter } = mockCookies()
    return () => {
      expect(getter).not.toHaveBeenCalled()
      expect(setter).not.toHaveBeenCalled()
    }
  }

  it('reuses and updates the storefront cookie without going through document.cookie', async () => {
    const { cookies, cookieStore } = createFakeShopifyCookie()
    cookies.set(SESSION_STORE_KEY, `id=${LOW_HASH_UUID}&created=${Date.now()}&expire=${Date.now() + 60_000}`)
    const expectDocumentCookieNotUsed = spyOnDocumentCookie()

    mockShopifyGlobal({ browser: { cookie: cookieStore } })
    const manager = await startManager()

    expect(manager!.findTrackedSession()!.id).toBe(LOW_HASH_UUID)
    expect(cookieStore.set).toHaveBeenCalledWith(expect.stringContaining(`${SESSION_STORE_KEY}=id=${LOW_HASH_UUID}`))
    // The methods must be called on `browser.cookie`, as Shopify requires
    expect(cookieStore.get.mock.contexts[0]).toBe(cookieStore)
    expect(cookieStore.set.mock.contexts[0]).toBe(cookieStore)
    expectDocumentCookieNotUsed()
  })

  it('falls back to an isolated in-memory session when Shopify cannot persist cookies', async () => {
    const { cookies, cookieStore } = createFakeShopifyCookie()
    cookieStore.get.mockReturnValue(Promise.resolve(''))

    mockShopifyGlobal({ browser: { cookie: cookieStore } })
    const manager = await startManager()

    expect(manager!.findTrackedSession()!.id).toBeDefined()
    expect(cookies.has(SESSION_STORE_KEY)).toBe(false)
  })
})
