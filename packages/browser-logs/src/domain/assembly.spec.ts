import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import type { RelativeTime, TimeStamp } from '@datadog/js-core/time'
import type { Context } from '@datadog/js-core/util'
import { noop } from '@datadog/js-core/util'
import { ONE_MINUTE, toTimeStamp } from '@datadog/js-core/time'
import { DISCARDED, SKIPPED } from '@datadog/js-core/assembly'
import { ErrorSource, ErrorHandling } from '@datadog/browser-core'
import type { Clock } from '@datadog/browser-core/test'
import { mockClock } from '@datadog/browser-core/test'
import type { LogsEvent } from '../logsEvent.types'
import type { CommonContext } from '../rawLogsEvent.types'
import { startLogsAssembly } from './assembly'
import type { LogsConfiguration } from './configuration'
import { validateAndBuildLogsConfiguration } from './configuration'
import { Logger } from './logger'
import { StatusType } from './logger/isAuthorized'
import { startLoggerCollection } from './logger/loggerCollection'
import { LifeCycle, LifeCycleEventType } from './lifeCycle'
import type { Hooks } from './hooks'
import { createHooks } from './hooks'
import { getRUMInternalContextFromGlobal, startRUMInternalContext } from './contexts/rumInternalContext'

const initConfiguration = { clientToken: 'xxx', service: 'service', env: 'test', version: '1.0.0' }
const DEFAULT_MESSAGE = {
  status: StatusType.info,
  message: 'message',
  origin: ErrorSource.LOGGER,
  date: 123456 as TimeStamp,
}
const COMMON_CONTEXT: CommonContext = {
  view: {
    referrer: 'referrer_from_common_context',
    url: 'url_from_common_context',
  },
}

describe('startLogsAssembly', () => {
  let beforeSend: (event: LogsEvent) => void | boolean
  let lifeCycle: LifeCycle
  let configuration: LogsConfiguration
  let serverLogs: Array<LogsEvent & Context> = []
  let mainLogger: Logger
  let hooks: Hooks

  beforeEach(() => {
    lifeCycle = new LifeCycle()
    lifeCycle.subscribe(LifeCycleEventType.LOG_COLLECTED, (serverRumEvent) => serverLogs.push(serverRumEvent))
    configuration = {
      ...validateAndBuildLogsConfiguration({ ...initConfiguration })!,
      beforeSend: (x: LogsEvent) => beforeSend(x),
    }
    beforeSend = noop
    mainLogger = new Logger(() => noop)
    hooks = createHooks()
    hooks.assembleEventDefaults.register(() => ({ service: configuration.service, version: configuration.version }))
    startRUMInternalContext(hooks, getRUMInternalContextFromGlobal)
    startLogsAssembly(configuration, lifeCycle, hooks, () => COMMON_CONTEXT, noop)
    window.DD_RUM = {
      getInternalContext: noop,
    }
  })

  afterEach(() => {
    delete window.DD_RUM
    serverLogs = []
  })

  it('should send if beforeSend returned true', () => {
    beforeSend = () => true
    lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
      rawLogsEvent: DEFAULT_MESSAGE,
    })
    expect(serverLogs.length).toEqual(1)
  })

  it('should send if beforeSend returned undefined', () => {
    beforeSend = () => undefined
    lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
      rawLogsEvent: DEFAULT_MESSAGE,
    })
    expect(serverLogs.length).toEqual(1)
  })

  it('should not send if beforeSend returned false', () => {
    beforeSend = () => false
    lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
      rawLogsEvent: DEFAULT_MESSAGE,
    })
    expect(serverLogs.length).toEqual(0)
  })

  describe('contexts inclusion', () => {
    it('should include common context', () => {
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })

      expect(serverLogs[0]).toEqual(
        expect.objectContaining({
          view: COMMON_CONTEXT.view,
        })
      )
    })

    it('should include saved common context instead of common context when present', () => {
      const savedCommonContext = {
        view: {
          referrer: 'referrer_from_saved_common_context',
          url: 'url_from_saved_common_context',
        },
        user: { email: 'test@test.com' },
        account: { id: '123' },
      }
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE, savedCommonContext })

      expect(serverLogs[0]).toEqual(
        expect.objectContaining({
          view: savedCommonContext.view,
        })
      )
      expect(serverLogs[0].common_context_key).toBeUndefined()
    })

    it('should not include main logger context', () => {
      mainLogger.setAttributes({ foo: 'from-main-logger' })
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })

      expect(serverLogs[0].foo).toBeUndefined()
    })

    it('should include rum internal context related to the error time', () => {
      window.DD_RUM = {
        getInternalContext(startTime) {
          return { foo: startTime === 1234 ? 'b' : 'a' }
        },
      }

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, date: toTimeStamp(1234 as RelativeTime) },
      })

      expect(serverLogs[0].foo).toBe('b')
    })

    it('should include RUM context', () => {
      window.DD_RUM = {
        getInternalContext() {
          return { view: { url: 'http://from-rum-context.com', id: 'view-id' } }
        },
      }

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })

      expect(serverLogs[0].view).toEqual({
        id: 'view-id',
        url: 'http://from-rum-context.com',
        referrer: 'referrer_from_common_context',
      })
    })

    it('should include raw log', () => {
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })

      expect(serverLogs[0]).toEqual(expect.objectContaining(DEFAULT_MESSAGE))
    })
  })

  describe('assembly precedence', () => {
    it('defaultLogsEventAttributes should take precedence over service, session_id', () => {
      hooks.assembleEventDefaults.register(() => ({
        service: 'foo',
        session_id: 'bar',
      }))

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })

      expect(serverLogs[0].service).toBe('foo')
      expect(serverLogs[0].session_id).toBe('bar')
    })

    it('defaultLogsEventAttributes should take precedence over common context', () => {
      hooks.assembleEventDefaults.register(() => ({
        view: {
          referrer: 'referrer_from_defaultLogsEventAttributes',
          url: 'url_from_defaultLogsEventAttributes',
        },
        user: { name: 'name_from_defaultLogsEventAttributes' },
      }))

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: DEFAULT_MESSAGE,
        savedCommonContext: {
          view: {
            referrer: 'referrer_from_common_context',
            url: 'url_from_common_context',
          },
        },
      })

      expect(serverLogs[0]).toEqual(
        expect.objectContaining({
          view: {
            referrer: 'referrer_from_defaultLogsEventAttributes',
            url: 'url_from_defaultLogsEventAttributes',
          },
          user: { name: 'name_from_defaultLogsEventAttributes' },
        })
      )
    })

    it('raw log should take precedence over defaultLogsEventAttributes', () => {
      hooks.assembleEventDefaults.register(() => ({
        message: 'from-defaultLogsEventAttributes',
      }))

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })

      expect(serverLogs[0].message).toEqual('message')
    })
  })

  describe('assembleEvent override hook', () => {
    it('lets an assembleEvent hook override fields set on the raw event', () => {
      hooks.assembleEvent.register(() => ({ message: 'overridden-message' }))

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })

      expect(serverLogs[0].message).toBe('overridden-message')
    })
  })

  describe('ddtags', () => {
    it('does not send logs discarded by the assembly hook', () => {
      hooks.assembleEvent.register(() => DISCARDED)

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })

      expect(serverLogs).toEqual([])
    })

    it('uses source code tags without changing configured tags for subsequent events', () => {
      configuration.sdkVersion = 'custom-sdk'
      configuration.variant = 'custom-variant'
      configuration.datacenter = 'us1.prod.dog'
      const { unregister } = hooks.assembleEventDefaults.register(() => ({ version: '2.0.0' }))

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })
      unregister()
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })

      expect(serverLogs[0].ddtags).toEqual(
        'sdk_version:custom-sdk,env:test,service:service,version:2.0.0,datacenter:us1.prod.dog,variant:custom-variant'
      )
      expect(serverLogs[1].ddtags).toEqual(
        'sdk_version:custom-sdk,env:test,service:service,version:1.0.0,datacenter:us1.prod.dog,variant:custom-variant'
      )
    })

    it('replaces the configured service with the source code service while preserving other tags', () => {
      hooks.assembleEventDefaults.register(() => ({ service: 'checkout' }))
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: DEFAULT_MESSAGE,
        loggerTags: ['foo:bar'],
      })

      expect(serverLogs[0].ddtags).toEqual('sdk_version:test,env:test,service:checkout,version:1.0.0,foo:bar')
    })

    it('replaces the configured version with the source code version while preserving other tags', () => {
      hooks.assembleEventDefaults.register(() => ({ version: '2.0.0' }))
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: DEFAULT_MESSAGE,
        loggerTags: ['foo:bar'],
      })

      expect(serverLogs[0].ddtags).toEqual('sdk_version:test,env:test,service:service,version:2.0.0,foo:bar')
      expect(serverLogs[0].version).toBe('2.0.0')
      expect(serverLogs[0]).not.toEqual(expect.objectContaining({ tags: expect.anything() }))
    })

    it('should contain and format the default tags', () => {
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, { rawLogsEvent: DEFAULT_MESSAGE })
      expect(serverLogs[0].ddtags).toEqual('sdk_version:test,env:test,service:service,version:1.0.0')
    })

    it('should append custom tags', () => {
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: DEFAULT_MESSAGE,
        loggerTags: ['foo:bar'],
      })
      expect(serverLogs[0].ddtags).toEqual('sdk_version:test,env:test,service:service,version:1.0.0,foo:bar')
    })
  })

  describe('beforeSend', () => {
    it('should allow modification of existing fields', () => {
      beforeSend = (event: LogsEvent) => {
        event.message = 'modified message'
        ;(event.service as any) = 'modified service'
      }

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: DEFAULT_MESSAGE,
      })

      expect(serverLogs[0].message).toBe('modified message')
      expect(serverLogs[0].service).toBe('modified service')
    })

    it('should allow adding new fields', () => {
      beforeSend = (event: LogsEvent) => {
        event.foo = 'bar'
      }

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: DEFAULT_MESSAGE,
      })

      expect(serverLogs[0].foo).toBe('bar')
    })
  })
})

describe('logs limitation', () => {
  let clock: Clock
  let beforeSend: (event: LogsEvent) => void | boolean
  let lifeCycle: LifeCycle
  let hooks: Hooks
  let serverLogs: Array<LogsEvent & Context> = []
  let reportErrorSpy: Mock<(...args: any[]) => any>

  beforeEach(() => {
    lifeCycle = new LifeCycle()
    hooks = createHooks()
    lifeCycle.subscribe(LifeCycleEventType.LOG_COLLECTED, (serverRumEvent) => serverLogs.push(serverRumEvent))
    const configuration = {
      ...validateAndBuildLogsConfiguration(initConfiguration)!,
      maxBatchSize: 1,
      beforeSend: (x: LogsEvent) => beforeSend(x),
    }

    beforeSend = noop
    reportErrorSpy = vi.fn()
    startLogsAssembly(configuration, lifeCycle, hooks, () => COMMON_CONTEXT, reportErrorSpy, 1)
    clock = mockClock()
  })

  afterEach(() => {
    serverLogs = []
  })

  it('should not apply to agent logs', () => {
    lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
      rawLogsEvent: { ...DEFAULT_MESSAGE, origin: ErrorSource.AGENT, status: 'error', message: 'foo' },
    })
    lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
      rawLogsEvent: { ...DEFAULT_MESSAGE, origin: ErrorSource.AGENT, status: 'error', message: 'bar' },
    })

    expect(serverLogs.length).toEqual(2)
    expect(reportErrorSpy).not.toHaveBeenCalled()
    expect(serverLogs[0].message).toBe('foo')
    expect(serverLogs[1].message).toBe('bar')
  })
  ;[
    { status: StatusType.error, message: 'Reached max number of errors by minute: 1' },
    { status: StatusType.warn, message: 'Reached max number of warns by minute: 1' },
    { status: StatusType.info, message: 'Reached max number of infos by minute: 1' },
    { status: StatusType.debug, message: 'Reached max number of debugs by minute: 1' },
  ].forEach(({ status, message }) => {
    it(`stops sending ${status} logs when reaching the limit (message: "${message}")`, () => {
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'foo', status },
      })
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'bar', status },
      })

      expect(serverLogs.length).toEqual(1)
      expect(serverLogs[0].message).toBe('foo')
      expect(reportErrorSpy).toHaveBeenCalledWith(message)
    })

    it(`does not take discarded ${status} logs into account (message: "${message}")`, () => {
      beforeSend = (event) => {
        if (event.message === 'discard me') {
          return false
        }
      }

      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'discard me', status },
      })
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'discard me', status },
      })
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'discard me', status },
      })
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'foo', status },
      })

      expect(serverLogs.length).toEqual(1)
      expect(serverLogs[0].message).toBe('foo')
    })

    it(`allows to send new ${status}s after a minute (message: "${message}")`, () => {
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'foo', status },
      })
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'bar', status },
      })
      clock.tick(ONE_MINUTE)
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'baz', status },
      })

      expect(serverLogs.length).toEqual(2)
      expect(serverLogs[0].message).toEqual('foo')
      expect(serverLogs[1].message).toEqual('baz')
      expect(reportErrorSpy).toHaveBeenCalledWith(message)
    })

    it(`allows to send logs with a different status when reaching the limit (message: "${message}")`, () => {
      const otherLogStatus = status === StatusType.error ? StatusType.info : StatusType.error
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'foo', status },
      })
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'bar', status },
      })
      lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
        rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'baz', status: otherLogStatus },
      })

      expect(serverLogs.length).toEqual(2)
      expect(serverLogs[0].message).toEqual('foo')
      expect(serverLogs[1].message).toEqual('baz')
      expect(reportErrorSpy).toHaveBeenCalledWith(message)
    })
  })

  it('two different custom statuses are accounted by the same limit', () => {
    lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
      rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'foo', status: 'foo' as StatusType },
    })

    lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
      rawLogsEvent: { ...DEFAULT_MESSAGE, message: 'bar', status: 'bar' as StatusType },
    })

    expect(serverLogs.length).toEqual(1)
    expect(serverLogs[0].message).toEqual('foo')
    expect(reportErrorSpy).toHaveBeenCalledWith('Reached max number of customs by minute: 1')
  })

  it('lets an assemble hook enrich error logs with wasm metadata', () => {
    hooks.assembleEvent.register(({ rawLogsEvent }) =>
      rawLogsEvent?.error && /wasm-function\[/.test(rawLogsEvent.error.stack ?? '')
        ? { error: { source_type: 'browser+wasm', wasm_modules: [{ url: 'app.wasm', build_id: 'abcd' }] } }
        : SKIPPED
    )

    lifeCycle.notify(LifeCycleEventType.RAW_LOG_COLLECTED, {
      rawLogsEvent: {
        ...DEFAULT_MESSAGE,
        status: StatusType.error,
        origin: ErrorSource.SOURCE,
        error: {
          stack: 'RuntimeError: unreachable\n  at foo @ https://example.com/app.wasm:wasm-function[42]:0x10',
          kind: 'Error',
          handling: ErrorHandling.UNHANDLED,
        },
      },
    })

    expect(serverLogs.length).toEqual(1)
    expect(serverLogs[0].error?.source_type).toBe('browser+wasm')
    expect(serverLogs[0].error?.wasm_modules).toEqual([{ url: 'app.wasm', build_id: 'abcd' }])
    expect(serverLogs[0].error?.stack).toContain('wasm-function[42]')
  })

  it('lets an assemble hook enrich errors provided to a logger', () => {
    hooks.assembleEvent.register(({ rawLogsEvent }) =>
      rawLogsEvent?.error && /wasm-function\[/.test(rawLogsEvent.error.stack ?? '')
        ? { error: { source_type: 'browser+wasm', wasm_modules: [{ url: 'app.wasm', build_id: 'abcd' }] } }
        : SKIPPED
    )
    const { handleLog } = startLoggerCollection(lifeCycle)
    const logger = new Logger((...params) => handleLog(...params))
    const error = new WebAssembly.RuntimeError('unreachable')
    error.stack = 'RuntimeError: unreachable\n  at foo @ https://example.com/app.wasm:wasm-function[42]:0x10'

    logger.error('WASM failure', { crash_type: 'wasm' }, error)

    expect(serverLogs.length).toEqual(1)
    expect(serverLogs[0].error?.source_type).toBe('browser+wasm')
    expect(serverLogs[0].error?.wasm_modules).toEqual([{ url: 'app.wasm', build_id: 'abcd' }])
    expect(serverLogs[0].error?.stack).toContain('wasm-function[42]')
    expect(serverLogs[0].crash_type).toBe('wasm')
  })
})
