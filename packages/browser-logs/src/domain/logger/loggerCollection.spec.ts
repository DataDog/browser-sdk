import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeStamp } from '@datadog/js-core/time'
import { timeStampNow } from '@datadog/js-core/time'
import { ErrorSource } from '@datadog/browser-core'
import { ConsoleApiName, originalConsoleMethods } from '@datadog/js-core/util'
import { mockClock } from '@datadog/browser-core/test'
import type { CommonContext, RawLoggerLogsEvent } from '../../rawLogsEvent.types'
import type { RawLogsEventCollectedData } from '../lifeCycle'
import { LifeCycle, LifeCycleEventType } from '../lifeCycle'
import { HandlerType, Logger } from '../logger'
import { StatusType } from './isAuthorized'
import { startLoggerCollection } from './loggerCollection'

const HANDLING_STACK = 'handlingStack'
const COMMON_CONTEXT = {} as CommonContext
const FAKE_DATE = 1234 as TimeStamp

describe('logger collection', () => {
  let lifeCycle: LifeCycle
  let handleLog: ReturnType<typeof startLoggerCollection>['handleLog']
  let logger: Logger
  let rawLogsEvents: Array<RawLogsEventCollectedData<RawLoggerLogsEvent>>

  beforeEach(() => {
    rawLogsEvents = []
    lifeCycle = new LifeCycle()
    lifeCycle.subscribe(LifeCycleEventType.RAW_LOG_COLLECTED, (rawLogsEvent) =>
      rawLogsEvents.push(rawLogsEvent as RawLogsEventCollectedData<RawLoggerLogsEvent>)
    )
    vi.spyOn(console, 'error').mockImplementation(() => true)
    logger = new Logger((...params) => handleLog(...params))
    ;({ handleLog: handleLog } = startLoggerCollection(lifeCycle))
    mockClock()
  })

  describe('when handle type is set to "console"', () => {
    beforeEach(() => {
      logger.setHandler(HandlerType.console)
      vi.spyOn(originalConsoleMethods, 'debug').mockReturnValue(undefined)
      vi.spyOn(originalConsoleMethods, 'info').mockReturnValue(undefined)
      vi.spyOn(originalConsoleMethods, 'warn').mockReturnValue(undefined)
      vi.spyOn(originalConsoleMethods, 'error').mockReturnValue(undefined)
      vi.spyOn(originalConsoleMethods, 'log').mockReturnValue(undefined)
    })

    it('should print the log message and context to the console', () => {
      logger.setAttributes({ foo: 'from-logger', bar: 'from-logger' })

      handleLog(
        { message: 'message', status: StatusType.error, context: { bar: 'from-message' } },
        logger,
        HANDLING_STACK,
        COMMON_CONTEXT
      )

      expect(originalConsoleMethods.error).toHaveBeenCalledExactlyOnceWith('message', {
        foo: 'from-logger',
        bar: 'from-message',
      })
    })

    for (const { status, api } of [
      { status: StatusType.ok, api: ConsoleApiName.debug },
      { status: StatusType.debug, api: ConsoleApiName.debug },
      { status: StatusType.info, api: ConsoleApiName.info },
      { status: StatusType.notice, api: ConsoleApiName.info },
      { status: StatusType.warn, api: ConsoleApiName.warn },
      { status: StatusType.error, api: ConsoleApiName.error },
      { status: StatusType.critical, api: ConsoleApiName.error },
      { status: StatusType.alert, api: ConsoleApiName.error },
      { status: StatusType.emerg, api: ConsoleApiName.error },
    ]) {
      it(`should use console.${api} to log messages with status ${status}`, () => {
        logger.setLevel(StatusType.ok)
        handleLog({ message: 'message', status }, logger, HANDLING_STACK, COMMON_CONTEXT)

        expect(originalConsoleMethods[api]).toHaveBeenCalled()
      })
    }

    it('does not print the log if its status is below the logger level', () => {
      logger.setLevel(StatusType.warn)
      handleLog({ message: 'message', status: StatusType.info }, logger, HANDLING_STACK, COMMON_CONTEXT)

      expect(originalConsoleMethods.info).not.toHaveBeenCalled()
    })

    it('does not print the log and does not crash if its status is unknown', () => {
      handleLog({ message: 'message', status: 'unknown' as StatusType }, logger, HANDLING_STACK, COMMON_CONTEXT)

      expect(originalConsoleMethods.info).not.toHaveBeenCalled()
      expect(originalConsoleMethods.log).not.toHaveBeenCalled()
      expect(originalConsoleMethods.error).not.toHaveBeenCalled()
      expect(originalConsoleMethods.warn).not.toHaveBeenCalled()
      expect(originalConsoleMethods.debug).not.toHaveBeenCalled()
    })

    it('does not leak debug ids into the console output', () => {
      handleLog(
        {
          message: 'message',
          status: StatusType.error,
          debugIds: [{ url: 'http://path/to/debug-id.js', id: '01234567-89ab-cdef-0123-456789abcdef' }],
        },
        logger,
        HANDLING_STACK,
        COMMON_CONTEXT
      )

      expect(originalConsoleMethods.error).toHaveBeenCalledExactlyOnceWith('message', {})
    })
  })

  describe('when handle type is set to "http"', () => {
    beforeEach(() => {
      logger.setHandler(HandlerType.http)
    })

    it('should send the log message and context', () => {
      logger.setAttributes({ foo: 'from-logger', bar: 'from-logger' })

      handleLog(
        { message: 'message', status: StatusType.error, context: { bar: 'from-message' } },
        logger,
        HANDLING_STACK,
        COMMON_CONTEXT
      )

      expect(rawLogsEvents[0]).toEqual({
        rawLogsEvent: {
          date: timeStampNow(),
          origin: ErrorSource.LOGGER,
          message: 'message',
          status: StatusType.error,
          _dd: { debug_ids: undefined },
          foo: 'from-logger',
          bar: 'from-message',
        },
        savedCommonContext: COMMON_CONTEXT,
        domainContext: {
          handlingStack: HANDLING_STACK,
        },
        loggerTags: [],
      })
    })

    it('message context should take precedence over native raw log fields', () => {
      handleLog(
        { message: 'message', status: StatusType.error, context: { message: 'from-message-context' } },
        logger,
        HANDLING_STACK,
        COMMON_CONTEXT
      )

      expect(rawLogsEvents[0].rawLogsEvent.message).toEqual('from-message-context')
    })

    it('should send the saved date when present', () => {
      handleLog({ message: 'message', status: StatusType.error }, logger, HANDLING_STACK, COMMON_CONTEXT, FAKE_DATE)

      expect(rawLogsEvents[0].rawLogsEvent.date).toEqual(FAKE_DATE)
    })

    it('does not send the log if its status is below the logger level', () => {
      logger.setLevel(StatusType.warn)
      handleLog({ message: 'message', status: StatusType.info }, logger, HANDLING_STACK, COMMON_CONTEXT)

      expect(rawLogsEvents.length).toBe(0)
    })

    it('does not send the log and does not crash if its status is unknown', () => {
      handleLog({ message: 'message', status: 'unknown' as StatusType }, logger, HANDLING_STACK, COMMON_CONTEXT)

      expect(rawLogsEvents.length).toBe(0)
    })

    it('attaches debug ids to the raw log event', () => {
      handleLog(
        {
          message: 'message',
          status: StatusType.error,
          debugIds: [{ url: 'http://path/to/debug-id.js', id: '01234567-89ab-cdef-0123-456789abcdef' }],
        },
        logger,
        HANDLING_STACK,
        COMMON_CONTEXT
      )

      expect(rawLogsEvents[0].rawLogsEvent._dd).toEqual({
        debug_ids: [{ url: 'http://path/to/debug-id.js', id: '01234567-89ab-cdef-0123-456789abcdef' }],
      })
    })
  })

  describe('logger tags', () => {
    beforeEach(() => {
      logger.setHandler(HandlerType.http)
    })

    it('should contain the tags of the logger', () => {
      logger.addTag('tag1', 'value1')
      handleLog({ message: 'message', status: StatusType.error }, logger, HANDLING_STACK, COMMON_CONTEXT)

      expect(rawLogsEvents[0].loggerTags).toEqual(['tag1:value1'])
    })

    it('should ignore the tags of the message context', () => {
      handleLog(
        { message: 'message', status: StatusType.error, context: { ddtags: ['tag3:value3'] } },
        logger,
        HANDLING_STACK,
        COMMON_CONTEXT
      )

      expect(rawLogsEvents[0].loggerTags).toEqual([])
    })

    it('should ignore the tags of the logger context', () => {
      logger.setAttributes({ ddtags: ['tag1:value1'] })
      handleLog({ message: 'message', status: StatusType.error }, logger, HANDLING_STACK, COMMON_CONTEXT)

      expect(rawLogsEvents[0].loggerTags).toEqual([])
    })
  })
})
