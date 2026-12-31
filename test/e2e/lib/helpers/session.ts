import { SESSION_STORE_KEY, SESSION_TIME_OUT_DELAY } from '@datadog/browser-core'
import type { SessionState } from '@datadog/browser-core'
import type { BrowserContext, Page } from '@playwright/test'
import { expect } from '@playwright/test'

import { setCookie } from './browser'

export async function renewSession(page: Page, browserContext: BrowserContext) {
  await expireSession(page, browserContext)
  const documentElement = page.locator('html')
  await documentElement.click()

  await expect
    .poll(async () => (await findSessionCookie(browserContext))?.id, 'the session is renewed after a user interaction')
    .toBeDefined()

  expect((await findSessionCookie(browserContext))?.isExpired).not.toEqual('1')
}

export async function expireSession(page: Page, browserContext: BrowserContext) {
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
