import { describe, expect, it } from 'vitest'
import { findActiveSessionCookie, formatSessionCookieLabel, parseSessionCookies } from './sessionCookies'

const SOON = Date.now() + 60_000
const LATER = SOON + 60_000
const PAST = Date.now() - 60_000

describe('parseSessionCookies', () => {
  it('should return an empty list when there is no session cookie', () => {
    expect(parseSessionCookies('')).toEqual([])
    expect(parseSessionCookies('foo=bar; not_dd_s=id=1; _dd_s=')).toEqual([])
  })

  it('should parse v1 and v2 cookies, including duplicates', () => {
    expect(
      parseSessionCookies(
        `foo=bar; _dd_s=id=v1&rum=1&expire=${SOON}; _dd_s_v2=id=a&expire=${SOON}&c=0; _dd_s_v2=id=b&expire=${SOON}&c=2`
      )
    ).toEqual([
      { key: '_dd_s_v2:0:0', name: '_dd_s_v2', state: { id: 'a', expire: String(SOON), c: '0' }, isExpired: false },
      { key: '_dd_s_v2:2:0', name: '_dd_s_v2', state: { id: 'b', expire: String(SOON), c: '2' }, isExpired: false },
      { key: '_dd_s::0', name: '_dd_s', state: { id: 'v1', rum: '1', expire: String(SOON) }, isExpired: false },
    ])
  })

  it('should give a different key to each cookie when the names and options are the same', () => {
    const cookies = parseSessionCookies('_dd_s=id=a; _dd_s=id=b')
    expect(cookies.map(({ key }) => key)).toEqual(['_dd_s::0', '_dd_s::1'])
  })

  it('should flag expired cookies', () => {
    const cookies = parseSessionCookies(`_dd_s_v2=isExpired=1&c=0; _dd_s=id=v1&expire=${PAST}`)
    expect(cookies.map(({ isExpired }) => isExpired)).toEqual([true, true])
  })
})

describe('findActiveSessionCookie', () => {
  function findActiveState(documentCookie: string, sdkSessionId?: string) {
    return findActiveSessionCookie(parseSessionCookies(documentCookie), sdkSessionId)?.state
  }

  it('should return undefined when there is no session cookie', () => {
    expect(findActiveState('foo=bar', 'v1')).toBeUndefined()
  })

  it('should return the cookie of the SDK session when there are several cookies', () => {
    const documentCookie = `_dd_s=id=v1&expire=${SOON}; _dd_s_v2=id=a&expire=${LATER}&c=0; _dd_s_v2=id=b&expire=${SOON}&c=2`
    expect(findActiveState(documentCookie, 'v1')?.id).toBe('v1')
    expect(findActiveState(documentCookie, 'a')?.id).toBe('a')
    expect(findActiveState(documentCookie, 'b')?.id).toBe('b')
  })

  it('should ignore an expired v2 cookie when the v1 cookie is not expired', () => {
    expect(findActiveState(`_dd_s=id=v1&expire=${SOON}; _dd_s_v2=isExpired=1&c=0`)?.id).toBe('v1')
  })

  it('should return the cookie with the latest expire date when no cookie matches the SDK session', () => {
    expect(findActiveState(`_dd_s=id=v1&expire=${LATER}; _dd_s_v2=id=v2&expire=${SOON}`, 'unknown')?.id).toBe('v1')
  })

  it('should return a sampled out v1 session, which has no id', () => {
    expect(findActiveState(`_dd_s=rum=0&expire=${SOON}; _dd_s_v2=isExpired=1`)?.rum).toBe('0')
  })

  it('should prefer the v2 cookie when all cookies are expired', () => {
    expect(findActiveState('_dd_s=isExpired=1; _dd_s_v2=isExpired=1&c=0')?.c).toBe('0')
  })
})

describe('formatSessionCookieLabel', () => {
  const [v2, expired, v1] = parseSessionCookies('_dd_s_v2=id=a&c=0; _dd_s_v2=isExpired=1&c=2; _dd_s=id=b')

  it('should show the SDKs that use the session', () => {
    expect(formatSessionCookieLabel(v2, { rumSessionId: 'a', logsSessionId: 'a' })).toBe('_dd_s_v2 · c=0 (RUM, LOGS)')
    expect(formatSessionCookieLabel(v2, { rumSessionId: 'a', logsSessionId: 'b' })).toBe('_dd_s_v2 · c=0 (RUM)')
    expect(formatSessionCookieLabel(v1, { rumSessionId: 'a', logsSessionId: 'b' })).toBe('_dd_s (LOGS)')
  })

  it('should not show any SDK when the session is not used', () => {
    expect(formatSessionCookieLabel(v1, { rumSessionId: 'a', logsSessionId: undefined })).toBe('_dd_s')
    expect(formatSessionCookieLabel(expired, { rumSessionId: undefined, logsSessionId: undefined })).toBe(
      '_dd_s_v2 · c=2'
    )
  })
})
