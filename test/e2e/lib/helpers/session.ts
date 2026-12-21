import { SESSION_STORE_KEY, SESSION_TIME_OUT_DELAY } from '@datadog/browser-core'
import type { SessionState } from '@datadog/browser-core'
import type { BrowserContext, Page } from '@playwright/test'
import { expect } from '@playwright/test'

import { setCookie } from './browser'

// Cookie writes are asynchronous from the point of view of the test: the SDK writes the session
// cookie asynchronously (CookieStore API, Web Locks), and in Firefox and WebKit a `document.cookie`
// write is propagated from the page process to the browser process (where `browserContext.cookies()`
// reads it) asynchronously. Poll the cookie instead of reading it once right after a write.

export async function renewSession(page: Page, browserContext: BrowserContext) {
  await expireSession(page, browserContext)
  const documentElement = page.locator('html')
  await documentElement.click()

  await expect
    .poll(async () => {
      const session = await findSessionCookie(browserContext)
      return { hasId: Boolean(session?.id), isExpired: session?.isExpired }
    }, 'the session is renewed after a user interaction')
    .toEqual({ hasId: true, isExpired: undefined })
}

export async function expireSession(page: Page, browserContext: BrowserContext) {
  // Make sure the SDK has stored its session before altering it, so its initial write doesn't
  // overwrite the expired session, and so we get its anonymous id.
  await expect
    .poll(async () => (await findSessionCookie(browserContext))?.id, 'the SDK has stored a session')
    .toBeDefined()

  // mock expire session with anonymous id
  const anonymousId = (await findSessionCookie(browserContext))?.aid
  const expireCookie = anonymousId ? `isExpired=1&aid=${anonymousId}` : 'isExpired=1'

  await setCookie(page, SESSION_STORE_KEY, expireCookie, SESSION_TIME_OUT_DELAY)

  await expect
    .poll(async () => (await findSessionCookie(browserContext))?.isExpired, 'the session cookie is expired')
    .toEqual('1')

  // Cookies are cached for 1s, wait until the cache expires
  await page.waitForTimeout(1100)
}

export async function findSessionCookie(browserContext: BrowserContext) {
  const cookies = await browserContext.cookies()
  const rawValue = cookies.find((c) => c.name === SESSION_STORE_KEY)?.value
  if (!rawValue) {
    return
  }
  return Object.fromEntries(rawValue.split('&').map((part: string) => part.split('='))) as SessionState
}
