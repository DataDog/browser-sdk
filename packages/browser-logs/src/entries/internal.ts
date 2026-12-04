/**
 * Entry point for other Datadog packages, like the Logs RUM plugin. Unlike the main entry, it
 * doesn't define the `DD_LOGS` global.
 *
 * Plugins register their session, account, user, global and RUM internal contexts, in that order,
 * before calling `startLogsEventCollection`, so a log's context precedence matches standalone Logs.
 * The account, user and global hooks are `startAccountContextHook`, `startUserContextHook` and
 * `startGlobalContextHook` from `@datadog/browser-core`. The global hook takes RUM's
 * `getGlobalContext` and `useContextNamespace` set to `false`, so RUM's global context lands at
 * the top level of each log, like Logs' own in standalone. Plugins also register
 * `startTrackingConsentContext`, and pass the buffered data of their early capture to
 * `startLogsEventCollection`.
 *
 * WARNING: this module is not intended for public usages, and won't follow semver for breaking
 * changes.
 */

export { validateAndBuildLogsConfiguration } from '../domain/configuration'
export type { LogsConfiguration } from '../domain/configuration'

export { startLogsEventCollection } from '../boot/startLogs'

export { LifeCycle, LifeCycleEventType } from '../domain/lifeCycle'

export { createHooks } from '../domain/hooks'
export type { Hooks } from '../domain/hooks'

export { startReportError } from '../domain/reportError'

export { buildCommonContext } from '../domain/contexts/commonContext'
export type { CommonContext } from '../rawLogsEvent.types'
export { startSessionContext } from '../domain/contexts/sessionContext'
export { startRUMInternalContext } from '../domain/contexts/rumInternalContext'
export { startTrackingConsentContext } from '../domain/contexts/trackingConsentContext'

export { Logger, HandlerType } from '../domain/logger'
export { StatusType } from '../domain/logger/isAuthorized'
