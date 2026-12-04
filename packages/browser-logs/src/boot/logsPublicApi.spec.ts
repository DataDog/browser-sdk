import type { ContextManager } from '@datadog/browser-core'
import {
  BufferedDataType,
  createContextManager,
  TrackingConsent,
  startTelemetry,
  startSessionManager,
} from '@datadog/browser-core'
import { ConsoleApiName, getDebugMode } from '@datadog/js-core/util'
import {
  collectAsyncCalls,
  createFakeTelemetryObject,
  waitNextMicrotask,
  replaceMockable,
  replaceMockableWithSpy,
  createStartSessionManagerMock,
  MOCK_SESSION_ID,
} from '@datadog/browser-core/test'
import { HandlerType } from '../domain/logger'
import { StatusType } from '../domain/logger/isAuthorized'
import type { LogsPublicApi } from './logsPublicApi'
import { makeLogsPublicApi } from './logsPublicApi'
import type { StartLogs, StartLogsResult } from './startLogs'
import { startLogs } from './startLogs'

const DEFAULT_INIT_CONFIGURATION = { clientToken: 'xxx', trackingConsent: TrackingConsent.GRANTED }

const mockSessionId = 'some-session-id'
const getInternalContext = () => ({ session_id: mockSessionId })

describe('logs entry', () => {
  it('should add a `_setDebug` that works', () => {
    const { logsPublicApi } = makeLogsPublicApiWithDefaults()
    const setDebug: (debug: boolean) => void = (logsPublicApi as any)._setDebug
    expect(!!setDebug).toEqual(true)

    setDebug(true)
    expect(getDebugMode()).toBeTrue()

    setDebug(false)
    expect(getDebugMode()).toBeFalse()
  })

  it('should define the public API with init', () => {
    const { logsPublicApi } = makeLogsPublicApiWithDefaults()
    expect(!!logsPublicApi).toEqual(true)
    expect(!!logsPublicApi.init).toEqual(true)
  })

  it('should provide sdk version', () => {
    const { logsPublicApi } = makeLogsPublicApiWithDefaults()
    expect(logsPublicApi.version).toBe('test')
  })

  it('should pass the sdk name to telemetry', async () => {
    const { logsPublicApi, startTelemetrySpy } = makeLogsPublicApiWithDefaults({ sdkName: 'logs' })

    logsPublicApi.init(DEFAULT_INIT_CONFIGURATION)
    await collectAsyncCalls(startTelemetrySpy, 1)

    expect(startTelemetrySpy.calls.argsFor(0)[3]).toBe('logs')
  })

  it('should set the user and account provided as init context', () => {
    const { logsPublicApi } = makeLogsPublicApiWithDefaults()
    const user = { id: 'user-id', name: 'John Doe' }
    const account = { id: 'account-id', name: 'Acme' }

    logsPublicApi.init(DEFAULT_INIT_CONFIGURATION, { user, account })

    expect(logsPublicApi.getUser()).toEqual(user)
    expect(logsPublicApi.getAccount()).toEqual(account)
  })

  describe('common context', () => {
    let logsPublicApi: LogsPublicApi
    let startLogsSpy: jasmine.Spy<StartLogs>

    beforeEach(async () => {
      ;({ logsPublicApi, startLogsSpy } = makeLogsPublicApiWithDefaults())
      logsPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startLogsSpy, 1)
    })

    it('should have the current date, view and global context', () => {
      logsPublicApi.setGlobalContextProperty('foo', 'bar')

      const getCommonContext = startLogsSpy.calls.mostRecent().args[2]
      expect(getCommonContext()).toEqual({
        view: {
          referrer: document.referrer,
          url: window.location.href,
        },
      })
    })
  })

  describe('console instrumentation', () => {
    beforeEach(() => {
      spyOn(console, 'log')
      spyOn(console, 'warn')
    })

    /* eslint-disable no-console */
    it('instruments all console APIs before init', () => {
      const originalConsoleLog = console.log
      const originalConsoleWarn = console.warn

      makeLogsPublicApiWithDefaults()

      expect(console.log).not.toBe(originalConsoleLog)
      expect(console.warn).not.toBe(originalConsoleWarn)
    })

    it('stops instrumenting non forwarded console APIs at init', () => {
      const originalConsoleLog = console.log
      const originalConsoleWarn = console.warn
      const { logsPublicApi } = makeLogsPublicApiWithDefaults()

      logsPublicApi.init({ ...DEFAULT_INIT_CONFIGURATION, forwardConsoleLogs: [ConsoleApiName.warn] })

      expect(console.log).toBe(originalConsoleLog)
      expect(console.warn).not.toBe(originalConsoleWarn)
    })

    it('stops instrumenting all console APIs at init by default', () => {
      const originalConsoleLog = console.log
      const originalConsoleWarn = console.warn
      const { logsPublicApi } = makeLogsPublicApiWithDefaults()

      logsPublicApi.init(DEFAULT_INIT_CONFIGURATION)

      expect(console.log).toBe(originalConsoleLog)
      expect(console.warn).toBe(originalConsoleWarn)
    })

    it('collects forwarded console calls made before init', async () => {
      const { logsPublicApi, startLogsSpy } = makeLogsPublicApiWithDefaults()

      console.warn('before init')
      logsPublicApi.init({ ...DEFAULT_INIT_CONFIGURATION, forwardConsoleLogs: [ConsoleApiName.warn] })
      console.warn('after init')
      console.log('not forwarded')
      await collectAsyncCalls(startLogsSpy, 1)

      const consoleMessages: string[] = []
      startLogsSpy.calls.mostRecent().args[3].subscribe((data) => {
        if (data.type === BufferedDataType.CONSOLE) {
          consoleMessages.push(data.data.message)
        }
      })
      // buffered data is replayed in a microtask
      await waitNextMicrotask()

      expect(consoleMessages).toEqual(['before init', 'after init'])
    })
    /* eslint-enable no-console */
  })

  it('buffered calls should be replayed before microtasks scheduled after init', async () => {
    const { logsPublicApi, handleLogSpy, getLoggedMessage } = makeLogsPublicApiWithDefaults()
    logsPublicApi.logger.log('before_init')
    logsPublicApi.init(DEFAULT_INIT_CONFIGURATION)

    // Simulate user code scheduling a microtask right after init
    void Promise.resolve().then(() => logsPublicApi.logger.log('after_init'))

    await collectAsyncCalls(handleLogSpy, 2)

    expect(getLoggedMessage(0).message.message).toBe('before_init')
    expect(getLoggedMessage(1).message.message).toBe('after_init')
  })

  it('getCurrentSessionId should return undefined before init', () => {
    const { logsPublicApi } = makeLogsPublicApiWithDefaults()
    expect(logsPublicApi.getCurrentSessionId()).toBeUndefined()
  })

  describe('post start API usages', () => {
    let logsPublicApi: LogsPublicApi
    let getLoggedMessage: ReturnType<typeof makeLogsPublicApiWithDefaults>['getLoggedMessage']
    let startLogsSpy: jasmine.Spy<StartLogs>
    let userContext: ContextManager
    let accountContext: ContextManager

    beforeEach(async () => {
      userContext = createContextManager('mock')
      accountContext = createContextManager('mock')
      ;({ logsPublicApi, getLoggedMessage, startLogsSpy } = makeLogsPublicApiWithDefaults({
        startLogsResult: {
          userContext,
          accountContext,
        },
      }))
      logsPublicApi.init(DEFAULT_INIT_CONFIGURATION)
      await collectAsyncCalls(startLogsSpy, 1)
    })

    it('main logger logs a message', () => {
      logsPublicApi.logger.log('message')

      expect(getLoggedMessage(0).message).toEqual({
        message: 'message',
        status: StatusType.info,
        context: undefined,
      })
    })

    it('returns cloned initial configuration', () => {
      expect(logsPublicApi.getInitConfiguration()).toEqual(DEFAULT_INIT_CONFIGURATION)
      expect(logsPublicApi.getInitConfiguration()).not.toBe(DEFAULT_INIT_CONFIGURATION)
    })

    describe('custom loggers', () => {
      it('logs a message', () => {
        const logger = logsPublicApi.createLogger('foo')
        logger.log('message')

        expect(getLoggedMessage(0).message).toEqual({
          message: 'message',
          status: StatusType.info,
          context: undefined,
        })
      })

      it('should have a default configuration', () => {
        const logger = logsPublicApi.createLogger('foo')

        expect(logger.getHandler()).toEqual(HandlerType.http)
        expect(logger.getLevel()).toEqual(StatusType.debug)
      })

      it('should be configurable', () => {
        const logger = logsPublicApi.createLogger('foo', {
          handler: HandlerType.console,
          level: StatusType.info,
        })

        expect(logger.getHandler()).toEqual(HandlerType.console)
        expect(logger.getLevel()).toEqual(StatusType.info)
      })

      it('should be configurable with multiple handlers', () => {
        const logger = logsPublicApi.createLogger('foo', {
          handler: [HandlerType.console, HandlerType.http],
        })

        expect(logger.getHandler()).toEqual([HandlerType.console, HandlerType.http])
      })

      it('should have their name in their context', () => {
        const logger = logsPublicApi.createLogger('foo')

        expect(logger.getContext().logger).toEqual({ name: 'foo' })
      })

      it('could be initialized with initial attributes', () => {
        const logger = logsPublicApi.createLogger('attributes', {
          initialAttributes: { foo: 'bar' },
        })

        expect(logger.getAttributes().foo).toEqual('bar')
      })

      it('could be initialized with the deprecated context', () => {
        const logger = logsPublicApi.createLogger('context', {
          context: { foo: 'bar' },
        })

        expect(logger.getAttributes().foo).toEqual('bar')
      })

      it('could be initialized with a service', () => {
        const logger = logsPublicApi.createLogger('service', {
          service: 'my-service',
          initialAttributes: { foo: 'bar' },
        })

        expect(logger.getAttributes()).toEqual(
          jasmine.objectContaining({ service: 'my-service', foo: 'bar', logger: { name: 'service' } })
        )
      })

      it('should prefer initial attributes over the deprecated context', () => {
        const logger = logsPublicApi.createLogger('both', {
          initialAttributes: { foo: 'new' },
          context: { foo: 'old' },
        })

        expect(logger.getAttributes().foo).toEqual('new')
      })

      it('should be retrievable', () => {
        const logger = logsPublicApi.createLogger('foo')
        expect(logsPublicApi.getLogger('foo')).toEqual(logger)
        expect(logsPublicApi.getLogger('bar')).toBeUndefined()
      })
    })

    describe('internal context', () => {
      it('should get the internal context', () => {
        expect(logsPublicApi.getInternalContext()?.session_id).toEqual(mockSessionId)
      })
    })

    describe('getCurrentSessionId', () => {
      it('should return the id of the current session', () => {
        expect(logsPublicApi.getCurrentSessionId()).toBe(MOCK_SESSION_ID)
      })
    })

    describe('deprecated aliases of the common names', () => {
      // TODO: remove in the next major version (RUM-19580).
      const ALIASES: Array<[keyof LogsPublicApi, keyof LogsPublicApi]> = [
        ['setGlobalContext', 'setAttributes'],
        ['getGlobalContext', 'getAttributes'],
        ['setGlobalContextProperty', 'addAttribute'],
        ['removeGlobalContextProperty', 'removeAttribute'],
        ['clearGlobalContext', 'clearAttributes'],
        ['setUser', 'setUserInfo'],
        ['getUser', 'getUserInfo'],
        ['setUserProperty', 'addUserAttribute'],
        ['removeUserProperty', 'removeUserAttribute'],
        ['clearUser', 'clearUserInfo'],
        ['setAccount', 'setAccountInfo'],
        ['getAccount', 'getAccountInfo'],
        ['setAccountProperty', 'addAccountAttribute'],
        ['removeAccountProperty', 'removeAccountAttribute'],
        ['clearAccount', 'clearAccountInfo'],
      ]

      ALIASES.forEach(([deprecatedName, name]) => {
        it(`${deprecatedName} should be the same function as ${name}`, () => {
          // eslint-disable-next-line @typescript-eslint/unbound-method
          expect(logsPublicApi[deprecatedName]).toBe(logsPublicApi[name])
        })
      })
    })

    describe('user', () => {
      it('should call setContext', () => {
        spyOn(userContext, 'setContext')
        logsPublicApi.setUserInfo(2 as any)
        expect(userContext.setContext).toHaveBeenCalledTimes(1)
      })

      it('should call setContextProperty', () => {
        spyOn(userContext, 'setContextProperty')
        logsPublicApi.addUserAttribute('foo', 'bar')
        expect(userContext.setContextProperty).toHaveBeenCalledTimes(1)
      })

      it('should call removeContextProperty', () => {
        spyOn(userContext, 'removeContextProperty')
        logsPublicApi.removeUserAttribute('foo')
        expect(userContext.removeContextProperty).toHaveBeenCalledTimes(1)
      })

      it('should call clearContext', () => {
        spyOn(userContext, 'clearContext')
        logsPublicApi.clearUserInfo()
        expect(userContext.clearContext).toHaveBeenCalledTimes(1)
      })
    })

    describe('account', () => {
      it('should call setContext', () => {
        spyOn(accountContext, 'setContext')
        logsPublicApi.setAccountInfo(2 as any)
        expect(accountContext.setContext).toHaveBeenCalledTimes(1)
      })

      it('should call setContextProperty', () => {
        spyOn(accountContext, 'setContextProperty')
        logsPublicApi.addAccountAttribute('foo', 'bar')
        expect(accountContext.setContextProperty).toHaveBeenCalledTimes(1)
      })

      it('should call removeContextProperty', () => {
        spyOn(accountContext, 'removeContextProperty')
        logsPublicApi.removeAccountAttribute('foo')
        expect(accountContext.removeContextProperty).toHaveBeenCalledTimes(1)
      })

      it('should call clearContext', () => {
        spyOn(accountContext, 'clearContext')
        logsPublicApi.clearAccountInfo()
        expect(accountContext.clearContext).toHaveBeenCalledTimes(1)
      })
    })
  })
})

function makeLogsPublicApiWithDefaults({
  startLogsResult,
  sdkName,
}: {
  startLogsResult?: Partial<StartLogsResult>
  sdkName?: string
} = {}) {
  const handleLogSpy = jasmine.createSpy<StartLogsResult['handleLog']>()
  const startLogsSpy = replaceMockableWithSpy(startLogs).and.callFake(() => ({
    handleLog: handleLogSpy,
    getInternalContext,
    accountContext: {} as any,
    globalContext: {} as any,
    userContext: {} as any,
    stop: () => undefined,
    ...startLogsResult,
  }))

  function getLoggedMessage(index: number) {
    const [message, logger, savedCommonContext, savedDate] = handleLogSpy.calls.argsFor(index)
    return { message, logger, savedCommonContext, savedDate }
  }

  const startTelemetrySpy = replaceMockableWithSpy(startTelemetry).and.callFake(createFakeTelemetryObject)
  replaceMockable(startSessionManager, createStartSessionManagerMock())

  return {
    startLogsSpy,
    startTelemetrySpy,
    handleLogSpy,
    logsPublicApi: makeLogsPublicApi({ sdkName }),
    getLoggedMessage,
  }
}
