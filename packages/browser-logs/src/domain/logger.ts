import type { DebugIdEntry, ContextManager } from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import { clocksNow } from '@datadog/js-core/time'
import { combine } from '@datadog/js-core/util'
import {
  computeRawError,
  ErrorHandling,
  createContextManager,
  ErrorSource,
  sanitize,
  NonErrorPrefix,
  createHandlingStack,
  buildTag,
  sanitizeTag,
} from '@datadog/browser-core'
import { callMonitored } from '@datadog/js-core/monitor'

import { isAuthorized, StatusType } from './logger/isAuthorized'
import { createErrorFieldFromRawError } from './createErrorFieldFromRawError'

export interface LogsMessage {
  message: string
  status: StatusType
  context?: Context
  debugIds?: DebugIdEntry[]
}

export const HandlerType = {
  console: 'console',
  http: 'http',
  silent: 'silent',
} as const

export type HandlerType = (typeof HandlerType)[keyof typeof HandlerType]
export const STATUSES = Object.keys(StatusType) as StatusType[]

// note: it is safe to merge declarations as long as the methods are actually defined on the prototype
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, no-restricted-syntax
export class Logger {
  private contextManager: ContextManager

  // Tags are formatted as either `key:value` or `key_only`
  private tags: string[]

  constructor(
    private handleLogStrategy: (logsMessage: LogsMessage, logger: Logger, handlingStack?: string) => void,
    name?: string,
    private handlerType: HandlerType | HandlerType[] = HandlerType.http,
    private level: StatusType = StatusType.debug,
    loggerContext: object = {}
  ) {
    this.contextManager = createContextManager('logger')
    this.tags = []
    this.contextManager.setContext(loggerContext)
    if (name) {
      this.contextManager.setContextProperty('logger', { name })
    }
  }

  logImplementation(
    message: string,
    attributes?: object,
    status: StatusType = StatusType.info,
    error?: Error,
    handlingStack?: string
  ) {
    callMonitored(() => {
      const sanitizedAttributes = sanitize(attributes) as Context
      let context: Context
      let debugIds: DebugIdEntry[] | undefined

      if (error !== undefined && error !== null) {
        const rawError = computeRawError({
          originalError: error,
          nonErrorPrefix: NonErrorPrefix.PROVIDED,
          source: ErrorSource.LOGGER,
          handling: ErrorHandling.HANDLED,
          startClocks: clocksNow(),
        })

        debugIds = rawError.debugIds
        context = combine(
          {
            error: createErrorFieldFromRawError(rawError, { includeMessage: true }),
          },
          rawError.context,
          sanitizedAttributes
        )
      } else {
        context = sanitizedAttributes
      }

      this.handleLogStrategy(
        {
          message: sanitize(message)!,
          context,
          status,
          ...(debugIds ? { debugIds } : {}),
        },
        this,
        handlingStack
      )
    })
  }

  log(message: string, attributes?: object, status: StatusType = StatusType.info, error?: Error) {
    let handlingStack: string | undefined

    if (isAuthorized(status, HandlerType.http, this)) {
      handlingStack = createHandlingStack('log')
    }

    this.logImplementation(message, attributes, status, error, handlingStack)
  }

  setAttributes(attributes: object) {
    this.contextManager.setContext(attributes)
  }

  getAttributes() {
    return this.contextManager.getContext()
  }

  addAttribute(key: string, value: any) {
    this.contextManager.setContextProperty(key, value)
  }

  removeAttribute(key: string) {
    this.contextManager.removeContextProperty(key)
  }

  clearAttributes() {
    this.contextManager.clearContext()
  }

  // TODO: remove the deprecated methods below in the next major version (RUM-19580).

  /**
   * Replace all the attributes of the logger.
   *
   * @deprecated Use {@link Logger.setAttributes | setAttributes} instead.
   */
  setContext(context: object) {
    this.setAttributes(context)
  }

  /**
   * Get the attributes of the logger.
   *
   * @deprecated Use {@link Logger.getAttributes | getAttributes} instead.
   */
  getContext() {
    return this.getAttributes()
  }

  /**
   * Set or update an attribute of the logger.
   *
   * @deprecated Use {@link Logger.addAttribute | addAttribute} instead.
   */
  setContextProperty(key: string, value: any) {
    this.addAttribute(key, value)
  }

  /**
   * Remove an attribute of the logger.
   *
   * @deprecated Use {@link Logger.removeAttribute | removeAttribute} instead.
   */
  removeContextProperty(key: string) {
    this.removeAttribute(key)
  }

  /**
   * Clear the attributes of the logger.
   *
   * @deprecated Use {@link Logger.clearAttributes | clearAttributes} instead.
   */
  clearContext() {
    this.clearAttributes()
  }

  addTag(key: string, value?: string) {
    this.tags.push(buildTag(key, value))
  }

  removeTagsWithKey(key: string) {
    const sanitizedKey = sanitizeTag(key)

    this.tags = this.tags.filter((tag) => tag !== sanitizedKey && !tag.startsWith(`${sanitizedKey}:`))
  }

  getTags() {
    return this.tags.slice()
  }

  setHandler(handler: HandlerType | HandlerType[]) {
    this.handlerType = handler
  }

  getHandler() {
    return this.handlerType
  }

  setLevel(level: StatusType) {
    this.level = level
  }

  getLevel() {
    return this.level
  }
}

/* eslint-disable local-rules/disallow-side-effects */
Logger.prototype.ok = createLoggerMethod(StatusType.ok)
Logger.prototype.debug = createLoggerMethod(StatusType.debug)
Logger.prototype.info = createLoggerMethod(StatusType.info)
Logger.prototype.notice = createLoggerMethod(StatusType.notice)
Logger.prototype.warn = createLoggerMethod(StatusType.warn)
Logger.prototype.error = createLoggerMethod(StatusType.error)
Logger.prototype.critical = createLoggerMethod(StatusType.critical)
Logger.prototype.alert = createLoggerMethod(StatusType.alert)
Logger.prototype.emerg = createLoggerMethod(StatusType.emerg)
/* eslint-enable local-rules/disallow-side-effects */

// note: it is safe to merge declarations as long as the methods are actually defined on the prototype
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Logger {
  ok(message: string, attributes?: object, error?: Error): void
  debug(message: string, attributes?: object, error?: Error): void
  info(message: string, attributes?: object, error?: Error): void
  notice(message: string, attributes?: object, error?: Error): void
  warn(message: string, attributes?: object, error?: Error): void
  error(message: string, attributes?: object, error?: Error): void
  critical(message: string, attributes?: object, error?: Error): void
  alert(message: string, attributes?: object, error?: Error): void
  emerg(message: string, attributes?: object, error?: Error): void
}

function createLoggerMethod(status: StatusType) {
  return function (this: Logger, message: string, attributes?: object, error?: Error) {
    let handlingStack: string | undefined

    if (isAuthorized(status, HandlerType.http, this)) {
      handlingStack = createHandlingStack('log')
    }

    this.logImplementation(message, attributes, status, error, handlingStack)
  }
}
