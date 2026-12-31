import type { ErrorSource, RawErrorCause, ErrorHandling, DebugIdEntry } from '@datadog/browser-core'
import type { TimeStamp } from '@datadog/js-core/time'
import type { StatusType } from './domain/logger/isAuthorized'

export type RawLogsEvent =
  | RawConsoleLogsEvent
  | RawNetworkLogsEvent
  | RawLoggerLogsEvent
  | RawAgentLogsEvent
  | RawReportLogsEvent
  | RawRuntimeLogsEvent

interface Error {
  message?: string
  kind?: string
  stack?: string
  fingerprint?: string
  causes?: RawErrorCause[]
  handling: ErrorHandling | undefined
}

export interface CommonRawLogsEvent {
  date: TimeStamp
  message: string
  status: StatusType
  error?: Error
  origin: ErrorSource
  _dd?: {
    debug_ids?: DebugIdEntry[]
  }
  [key: string]: unknown
}

export interface RawConsoleLogsEvent extends CommonRawLogsEvent {
  origin: typeof ErrorSource.CONSOLE
}

export interface RawLoggerLogsEvent extends CommonRawLogsEvent {
  origin: typeof ErrorSource.LOGGER
}

export interface RawNetworkLogsEvent extends CommonRawLogsEvent {
  origin: typeof ErrorSource.NETWORK
  status: typeof StatusType.error
  error: Error
  http: {
    method: 'POST' | 'GET' | 'HEAD' | 'PUT' | 'DELETE' | 'PATCH'
    status_code: number
    url: string
    [k: string]: unknown
  }
}

export interface RawReportLogsEvent extends CommonRawLogsEvent {
  origin: typeof ErrorSource.REPORT
}

export interface RawRuntimeLogsEvent extends CommonRawLogsEvent {
  origin: typeof ErrorSource.SOURCE
  status: typeof StatusType.error
  error: Error
}

export interface RawAgentLogsEvent extends CommonRawLogsEvent {
  origin: typeof ErrorSource.AGENT
  status: typeof StatusType.error
}

/**
 * Page context attached to a log event, captured when the log is created.
 *
 * @experimental
 */
export interface CommonContext {
  view?: {
    referrer: string
    url: string
  }
}
