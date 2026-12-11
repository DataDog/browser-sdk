import { AbstractLifeCycle } from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import type { LogsEvent } from '../logsEvent.types'
import type { CommonContext, RawLogsEvent } from '../rawLogsEvent.types'
import type { LogsEventDomainContext } from '../domainContext.types'

export const LifeCycleEventType = {
  RAW_LOG_COLLECTED: 0,
  LOG_COLLECTED: 1,
} as const

// Exported, else TS fails to build the package with error TS4058
export interface LifeCycleEventMap {
  [LifeCycleEventType.RAW_LOG_COLLECTED]: RawLogsEventCollectedData
  [LifeCycleEventType.LOG_COLLECTED]: LogsEvent & Context
}

export const LifeCycle = AbstractLifeCycle<LifeCycleEventMap>
export type LifeCycle = AbstractLifeCycle<LifeCycleEventMap>

export interface RawLogsEventCollectedData<E extends RawLogsEvent = RawLogsEvent> {
  rawLogsEvent: E
  savedCommonContext?: CommonContext
  domainContext?: LogsEventDomainContext<E['origin']>
  loggerTags?: string[]
}
