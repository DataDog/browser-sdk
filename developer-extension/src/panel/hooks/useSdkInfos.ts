import { useEffect, useState } from 'react'
import type { RumInternalContext } from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import type { LogsInitConfiguration } from '@datadog/browser-logs'
import type { RumInitConfiguration } from '@datadog/browser-rum'
import { createLogger } from '../../common/logger'
import { evalInWindow } from '../evalInWindow'
import type { SdkSessionIds, SessionCookie, SessionCookieState } from '../sessionCookies'
import { findActiveSessionCookie, parseSessionCookies } from '../sessionCookies'
import { computeLogsTrackingType, computeRumTrackingType } from '../sampler'

const logger = createLogger('useSdkInfos')

const REFRESH_INFOS_INTERVAL = 2000

export interface SdkInfos {
  rum?: {
    version?: string
    config?: RumInitConfiguration
    internalContext?: RumInternalContext
    globalContext?: Context
    user: Context
  }
  logs?: {
    version?: string
    config?: LogsInitConfiguration
    internalContext?: { session_id?: string }
    globalContext?: Context
    user: Context
  }
  cookies?: SessionCookie[]
  activeCookieKey?: string
  cookie?: SessionCookieState
  rumTrackingType?: string
  logsTrackingType?: string
}

export function useSdkInfos() {
  const [infos, setInfos] = useState<SdkInfos | undefined>()

  useEffect(() => {
    function refreshInfos() {
      void getInfos().then((newInfos) =>
        setInfos((previousInfos) => (deepEqual(previousInfos, newInfos) ? previousInfos : newInfos))
      )
    }
    refreshInfos()
    const id = setInterval(refreshInfos, REFRESH_INFOS_INTERVAL)
    return () => clearInterval(id)
  }, [])

  return infos
}

async function getInfos(): Promise<SdkInfos> {
  let raw: Pick<SdkInfos, 'rum' | 'logs'> & { sessionCookies: string }
  try {
    raw = (await evalInWindow(
      `
        // Helper to serialize objects while preserving function metadata
        function serializeWithFunctions(obj) {
          const stringified = JSON.stringify(obj, function(key, value) {
            if (typeof value === 'function') {
              return {
                __type: 'function',
                __name: value.name || '(anonymous)',
                __source: value.toString()
              }
            }
            return value
          })
          if (stringified === undefined) {
            return stringified
          }
          return JSON.parse(stringified)
        }

        const rum = window.DD_RUM && {
          version: window.DD_RUM?.version,
          config: serializeWithFunctions(window.DD_RUM?.getInitConfiguration?.()),
          internalContext: window.DD_RUM?.getInternalContext?.(),
          globalContext: window.DD_RUM?.getGlobalContext?.(),
          user: window.DD_RUM?.getUser?.(),
        }

        const logs = window.DD_LOGS && {
          version: window.DD_LOGS?.version,
          config: serializeWithFunctions(window.DD_LOGS?.getInitConfiguration?.()),
          internalContext: window.DD_LOGS?.getInternalContext?.(),
          globalContext: window.DD_LOGS?.getGlobalContext?.(),
          user: window.DD_LOGS?.getUser?.(),
        }

        // Don't send the other cookies to the extension, they can contain sensitive values
        const sessionCookies = document.cookie.split(';').filter(cookie => /^_dd_s(_v2)?=/.test(cookie.trim())).join(';')

        return { rum, logs, sessionCookies }
      `
    )) as typeof raw
  } catch (error) {
    logger.error('Error while getting SDK infos:', error)
    return {}
  }

  const { rum, logs, sessionCookies } = raw
  const cookies = parseSessionCookies(sessionCookies)
  const activeCookie = findActiveSessionCookie(cookies, getSdkSessionIds({ rum, logs }))
  return {
    rum,
    logs,
    cookies,
    activeCookieKey: activeCookie?.key,
    cookie: activeCookie?.state,
    ...computeTrackingTypes(activeCookie?.state, { rum, logs }),
  }
}

export function getSdkSessionIds({ rum, logs }: Pick<SdkInfos, 'rum' | 'logs'>): SdkSessionIds {
  return { rum: rum?.internalContext?.session_id, logs: logs?.internalContext?.session_id }
}

export function computeTrackingTypes(
  cookie: SessionCookieState | undefined,
  { rum, logs }: Pick<SdkInfos, 'rum' | 'logs'>
): Pick<SdkInfos, 'rumTrackingType' | 'logsTrackingType'> {
  const sessionId = cookie?.id
  return {
    rumTrackingType:
      (cookie?.rum ?? (sessionId && rum?.config && computeRumTrackingType(sessionId, rum.config))) || undefined,
    logsTrackingType:
      (cookie?.logs ?? (sessionId && logs?.config && computeLogsTrackingType(sessionId, logs.config))) || undefined,
  }
}

function deepEqual(a: unknown, b: unknown) {
  // Quick and dirty but does the job. We might want to include a cleaner helper if our needs are
  // changing.
  return JSON.stringify(a) === JSON.stringify(b)
}
