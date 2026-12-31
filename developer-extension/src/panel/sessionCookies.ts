export interface SessionCookieState {
  id?: string
  created?: string
  expire?: string
  isExpired?: '1'
  logs?: string
  rum?: string
  forcedReplay?: '1'
  c?: string
}

export interface SessionCookie {
  /** Identifies the cookie across refreshes, even if several cookies have the same name */
  key: string
  name: string
  state: SessionCookieState
  isExpired: boolean
}

// By order of preference: SDK v7+ uses `_dd_s_v2`, older versions use `_dd_s`. Both can be present,
// because the SDK does not delete the cookie of the other version.
const SESSION_COOKIE_NAMES = ['_dd_s_v2', '_dd_s']

export function parseSessionCookies(documentCookie: string): SessionCookie[] {
  const cookies = documentCookie.split(';').map((cookie) => {
    const [name, ...valueParts] = cookie.trim().split('=')
    return { name, value: valueParts.join('=') }
  })

  const seenCookies = new Map<string, number>()

  return SESSION_COOKIE_NAMES.flatMap((sessionCookieName) =>
    cookies
      .filter(({ name, value }) => name === sessionCookieName && value)
      .map(({ name, value }) => {
        const state = Object.fromEntries(value.split('&').map((entry) => entry.split('='))) as SessionCookieState
        const nameAndOptions = `${name}:${state.c ?? ''}`
        const index = seenCookies.get(nameAndOptions) ?? 0
        seenCookies.set(nameAndOptions, index + 1)
        return {
          key: `${nameAndOptions}:${index}`,
          name,
          state,
          isExpired: state.isExpired !== undefined || Number(state.expire) < Date.now(),
        }
      })
  )
}

export interface SdkSessionIds {
  rum: string | undefined
  logs: string | undefined
}

/**
 * Returns the cookie of the session used by the SDK. If the SDK has no session (not started, expired
 * or sampled out), returns the most recently extended cookie that is not expired.
 */
export function findActiveSessionCookie(
  cookies: SessionCookie[],
  sdkSessionIds: SdkSessionIds
): SessionCookie | undefined {
  return (
    findCookieBySessionId(cookies, sdkSessionIds.rum) ??
    findCookieBySessionId(cookies, sdkSessionIds.logs) ??
    sortByLatestExpire(cookies).find(({ isExpired }) => !isExpired) ??
    cookies[0]
  )
}

/**
 * Labels the cookie with the SDKs that use it, for example `_dd_s_v2 · c=0 (RUM, LOGS)`
 */
export function formatSessionCookieLabel(
  cookie: SessionCookie,
  cookies: SessionCookie[],
  sdkSessionIds: SdkSessionIds
) {
  const sdks = [
    findCookieBySessionId(cookies, sdkSessionIds.rum) === cookie && 'RUM',
    findCookieBySessionId(cookies, sdkSessionIds.logs) === cookie && 'LOGS',
  ].filter(Boolean)
  const options = cookie.state.c ? ` · c=${cookie.state.c}` : ''
  return `${cookie.name}${options}${sdks.length ? ` (${sdks.join(', ')})` : ''}`
}

// Several cookies can have the same session id, for example when SDK v7 continues the session of a
// `_dd_s` cookie. The SDK only extends the cookie that it uses, so take the latest one.
function findCookieBySessionId(cookies: SessionCookie[], sessionId: string | undefined) {
  return sessionId ? sortByLatestExpire(cookies).find(({ state }) => state.id === sessionId) : undefined
}

function sortByLatestExpire(cookies: SessionCookie[]) {
  return [...cookies].sort((a, b) => Number(b.state.expire ?? 0) - Number(a.state.expire ?? 0))
}
