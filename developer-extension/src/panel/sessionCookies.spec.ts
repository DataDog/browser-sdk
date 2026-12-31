import { describe, expect, it } from 'vitest'
import { formatSessionCookieLabel, parseSessionCookies, sortSessionCookies } from './sessionCookies'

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

describe('sortSessionCookies', () => {
  function findActiveState(documentCookie: string, rum?: string, logs?: string) {
    return sortSessionCookies(parseSessionCookies(documentCookie), { rum, logs }).at(0)?.state
  }

  it('should return undefined when there is no session cookie', () => {
    expect(findActiveState('foo=bar', 'v1')).toBeUndefined()
  })

  it('should put the active cookie first and keep the other cookies', () => {
    const cookies = parseSessionCookies('_dd_s=id=v1; _dd_s_v2=id=a&c=0; _dd_s_v2=id=b&c=2')
    expect(sortSessionCookies(cookies, { rum: 'v1' }).map(({ state }) => state.id)).toEqual(['v1', 'a', 'b'])
  })

  it('should return the cookie of the SDK session when there are several cookies', () => {
    const documentCookie = `_dd_s=id=v1&expire=${SOON}; _dd_s_v2=id=a&expire=${LATER}&c=0; _dd_s_v2=id=b&expire=${SOON}&c=2`
    expect(findActiveState(documentCookie, 'v1')?.id).toBe('v1')
    expect(findActiveState(documentCookie, 'a')?.id).toBe('a')
    expect(findActiveState(documentCookie, 'b')?.id).toBe('b')
  })

  it('should return the cookie extended by the SDK when several cookies have the same session id', () => {
    expect(findActiveState(`_dd_s=id=a&expire=${LATER}; _dd_s_v2=id=a&expire=${SOON}&c=0`, 'a')?.c).toBeUndefined()
    expect(findActiveState(`_dd_s_v2=id=a&expire=${SOON}&c=0; _dd_s_v2=id=a&expire=${LATER}&c=2`, 'a')?.c).toBe('2')
  })

  it('should return the cookie of the Logs session when the RUM session is not in a cookie', () => {
    const documentCookie = `_dd_s=id=old&expire=${LATER}; _dd_s_v2=id=logs&expire=${SOON}&c=0`
    expect(findActiveState(documentCookie, 'in-memory', 'logs')?.id).toBe('logs')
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
  function getLabels(documentCookie: string, rum?: string, logs?: string) {
    const cookies = parseSessionCookies(documentCookie)
    return cookies.map((cookie) => formatSessionCookieLabel(cookie, cookies, { rum, logs }))
  }

  it('should show the SDKs that use the cookie', () => {
    const documentCookie = '_dd_s_v2=id=a&c=0; _dd_s=id=b'
    expect(getLabels(documentCookie, 'a', 'a')).toEqual(['_dd_s_v2 · c=0 (RUM, LOGS)', '_dd_s'])
    expect(getLabels(documentCookie, 'a', 'b')).toEqual(['_dd_s_v2 · c=0 (RUM)', '_dd_s (LOGS)'])
    expect(getLabels(documentCookie)).toEqual(['_dd_s_v2 · c=0', '_dd_s'])
  })

  it('should label only the cookie extended by the SDK when several cookies have the same session id', () => {
    expect(getLabels(`_dd_s=id=a&expire=${SOON}; _dd_s_v2=id=a&expire=${LATER}&c=0`, 'a')).toEqual([
      '_dd_s_v2 · c=0 (RUM)',
      '_dd_s',
    ])
  })
})
