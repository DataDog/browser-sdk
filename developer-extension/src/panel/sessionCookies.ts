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

/**
 * Returns the cookie of the session used by the SDK. If the SDK has no session (not started, expired
 * or sampled out), returns the most recently extended cookie that is not expired.
 */
export function findActiveSessionCookie(
  cookies: SessionCookie[],
  sdkSessionId: string | undefined
): SessionCookie | undefined {
  const sdkCookie = sdkSessionId && cookies.find(({ state }) => state.id === sdkSessionId)
  if (sdkCookie) {
    return sdkCookie
  }

  const [latestCookie] = cookies
    .filter(({ isExpired }) => !isExpired)
    .sort((a, b) => Number(b.state.expire ?? 0) - Number(a.state.expire ?? 0))

  return latestCookie ?? cookies[0]
}

/**
 * Labels the cookie with the SDKs that use its session, for example `_dd_s_v2 · c=0 (RUM, LOGS)`
 */
export function formatSessionCookieLabel(
  { name, state }: SessionCookie,
  { rumSessionId, logsSessionId }: { rumSessionId: string | undefined; logsSessionId: string | undefined }
) {
  const sdks = [
    state.id && state.id === rumSessionId && 'RUM',
    state.id && state.id === logsSessionId && 'LOGS',
  ].filter(Boolean)
  return `${name}${state.c ? ` · c=${state.c}` : ''}${sdks.length ? ` (${sdks.join(', ')})` : ''}`
}
