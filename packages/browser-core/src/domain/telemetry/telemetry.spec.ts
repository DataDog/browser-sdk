import { describe, expect, it, vi } from 'vitest'
import { createHook } from '@datadog/js-core/assembly'
import { INTAKE_SITE_US1_FED, INTAKE_SITE_US2_FED, INTAKE_SITE_US1 } from '@datadog/js-core/transport'
import { callMonitored } from '@datadog/js-core/monitor'
import type { Context } from '@datadog/js-core/util'
import { Observable } from '@datadog/js-core/util'
import { NO_ERROR_STACK_PRESENT_MESSAGE } from '../error/error'
import type { ExperimentalFeature } from '../../tools/experimentalFeatures'
import { addExperimentalFeatures } from '../../tools/experimentalFeatures'
import { type Configuration } from '../configuration'
import {
  setNavigatorOnLine,
  setNavigatorConnection,
  waitNextMicrotask,
  interceptRequests,
  registerCleanupTask,
  createNewEvent,
} from '../../../test'
import type { StackTrace } from '../../tools/stackTrace/computeStackTrace'
import {
  addTelemetryConfiguration,
  addTelemetryUsage,
  scrubCustomerFrames,
  formatError,
  TelemetryService,
  startTelemetryCollection,
  addTelemetryMetrics,
  addTelemetryDebug,
  addTelemetryError,
  TelemetryMetrics,
  startTelemetryTransport,
} from './telemetry'
import type { TelemetryEvent } from './telemetryEvent.types'
import { StatusType, TelemetryType } from './rawTelemetryEvent.types'

function startAndSpyTelemetry(
  configuration?: Partial<Configuration>,
  {
    sdkName,
    metricSampleRate,
    maxTelemetryEventsPerPage,
  }: { sdkName?: string; metricSampleRate?: number; maxTelemetryEventsPerPage?: number } = {}
) {
  const observable = new Observable<TelemetryEvent & Context>()

  const events: TelemetryEvent[] = []
  observable.subscribe((event) => events.push(event))
  const hook = createHook<any, any>()
  const telemetry = startTelemetryCollection(
    TelemetryService.RUM,
    {
      telemetrySampleRate: 100,
      telemetryUsageSampleRate: 100,
      ...configuration,
    } as Configuration,
    hook,
    observable,
    sdkName,
    metricSampleRate,
    maxTelemetryEventsPerPage
  )

  return {
    getTelemetryEvents: async () => {
      await waitNextMicrotask()
      return events
    },
    telemetry,
    hook,
  }
}

describe('telemetry', () => {
  it('collects "monitor" errors', async () => {
    const { getTelemetryEvents } = startAndSpyTelemetry()
    callMonitored(() => {
      throw new Error('message')
    })

    expect(await getTelemetryEvents()).toEqual([
      expect.objectContaining({
        telemetry: expect.objectContaining({
          type: TelemetryType.LOG,
          status: StatusType.error,
        }),
      }),
    ])
  })

  describe('addTelemetryConfiguration', () => {
    it('should collects configuration when sampled', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({
        telemetrySampleRate: 100,
        telemetryConfigurationSampleRate: 100,
      })

      addTelemetryConfiguration({})

      expect(await getTelemetryEvents()).toEqual([
        expect.objectContaining({
          telemetry: expect.objectContaining({
            type: TelemetryType.CONFIGURATION,
            configuration: expect.anything(),
          }),
        }),
      ])
    })

    it('should not notify configuration when not sampled', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({
        telemetrySampleRate: 100,
        telemetryConfigurationSampleRate: 0,
      })

      addTelemetryConfiguration({})

      expect(await getTelemetryEvents()).toEqual([])
    })

    it('should not notify configuration when telemetrySampleRate is 0', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({
        telemetrySampleRate: 0,
        telemetryConfigurationSampleRate: 100,
      })

      addTelemetryConfiguration({})

      expect(await getTelemetryEvents()).toEqual([])
    })
  })

  describe('addTelemetryUsage', () => {
    it('should collects usage when sampled', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({ telemetrySampleRate: 100, telemetryUsageSampleRate: 100 })

      addTelemetryUsage({ feature: 'set-tracking-consent', tracking_consent: 'granted' })

      expect(await getTelemetryEvents()).toEqual([
        expect.objectContaining({
          telemetry: expect.objectContaining({
            type: TelemetryType.USAGE,
            usage: expect.anything(),
          }),
        }),
      ])
    })

    it('should not notify usage when not sampled', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({ telemetrySampleRate: 100, telemetryUsageSampleRate: 0 })

      addTelemetryUsage({ feature: 'set-tracking-consent', tracking_consent: 'granted' })

      expect(await getTelemetryEvents()).toEqual([])
    })

    it('should not notify usage when telemetrySampleRate is 0', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({ telemetrySampleRate: 0, telemetryUsageSampleRate: 100 })

      addTelemetryUsage({ feature: 'set-tracking-consent', tracking_consent: 'granted' })

      expect(await getTelemetryEvents()).toEqual([])
    })
  })

  describe('addTelemetryMetrics', () => {
    it('should collect metrics when sampled', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({ telemetrySampleRate: 100 }, { metricSampleRate: 100 })

      addTelemetryMetrics(TelemetryMetrics.CUSTOMER_DATA_METRIC_NAME, { speed: 1000 })

      expect(await getTelemetryEvents()).toEqual([
        expect.objectContaining({
          telemetry: expect.objectContaining({
            type: TelemetryType.LOG,
            message: TelemetryMetrics.CUSTOMER_DATA_METRIC_NAME,
            status: StatusType.debug,
          }),
        }),
      ])
    })

    it('should not notify metrics when telemetry not sampled', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({ telemetrySampleRate: 0 }, { metricSampleRate: 100 })

      addTelemetryMetrics(TelemetryMetrics.CUSTOMER_DATA_METRIC_NAME, { speed: 1000 })

      expect(await getTelemetryEvents()).toEqual([])
    })

    it('should not notify metrics when metric not sampled', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({ telemetrySampleRate: 100 }, { metricSampleRate: 0 })

      addTelemetryMetrics(TelemetryMetrics.CUSTOMER_DATA_METRIC_NAME, { speed: 1000 })

      expect(await getTelemetryEvents()).toEqual([])
    })
  })

  it('should contains feature flags', async () => {
    addExperimentalFeatures(['foo' as ExperimentalFeature])
    const { getTelemetryEvents } = startAndSpyTelemetry()
    callMonitored(() => {
      throw new Error('message')
    })

    expect((await getTelemetryEvents())[0].experimental_features).toEqual(['foo'])
  })

  it('should contains runtime env', async () => {
    const { getTelemetryEvents } = startAndSpyTelemetry()
    callMonitored(() => {
      throw new Error('message')
    })

    expect((await getTelemetryEvents())[0].telemetry.runtime_env).toEqual({
      is_local_file: expect.any(Boolean),
      is_worker: expect.any(Boolean),
    })
  })

  it('should contain connectivity information', async () => {
    setNavigatorOnLine(false)
    setNavigatorConnection({ type: 'wifi', effectiveType: '4g' })

    const { getTelemetryEvents } = startAndSpyTelemetry()
    callMonitored(() => {
      throw new Error('message')
    })

    expect((await getTelemetryEvents())[0].telemetry.connectivity).toEqual({
      status: 'not_connected',
      interfaces: ['wifi'],
      effective_type: '4g',
    })
  })

  it('should not contain a sdk name when none is provided', async () => {
    const { getTelemetryEvents } = startAndSpyTelemetry()
    callMonitored(() => {
      throw new Error('message')
    })

    expect((await getTelemetryEvents())[0].telemetry.sdk_name).toBeUndefined()
  })

  it('should contain the sdk name', async () => {
    const { getTelemetryEvents } = startAndSpyTelemetry(undefined, { sdkName: 'rum-salesforce' })
    callMonitored(() => {
      throw new Error('message')
    })

    expect((await getTelemetryEvents())[0].telemetry.sdk_name).toBe('rum-salesforce')
  })

  it('should collect pre start events', async () => {
    addTelemetryUsage({ feature: 'set-tracking-consent', tracking_consent: 'granted' })

    const { getTelemetryEvents } = startAndSpyTelemetry({ telemetrySampleRate: 100, telemetryUsageSampleRate: 100 })

    expect((await getTelemetryEvents()).length).toBe(1)
  })

  it('should collect ddtags', async () => {
    const { getTelemetryEvents } = startAndSpyTelemetry({
      service: 'foo',
      env: 'bar',
      version: '123',
    })

    addTelemetryUsage({ feature: 'set-tracking-consent', tracking_consent: 'granted' })

    expect((await getTelemetryEvents())[0].ddtags).toEqual('sdk_version:test,env:bar,service:foo,version:123')
  })

  describe('cross-platform telemetry', () => {
    const CROSS_PLATFORM_CONFIGURATION: Partial<Configuration> = { source: 'flutter', sdkVersion: '3.0.0' }

    it('attributes debug events to the cross-platform SDK', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(CROSS_PLATFORM_CONFIGURATION)
      addTelemetryDebug('message', { foo: 'bar' }, { crossPlatformSdk: true })

      expect(await getTelemetryEvents()).toEqual([
        jasmine.objectContaining({
          source: 'flutter',
          version: '3.0.0',
          telemetry: jasmine.objectContaining({
            type: TelemetryType.LOG,
            status: StatusType.debug,
            message: 'message',
            foo: 'bar',
          }),
        }),
      ])
    })

    it('attributes error events to the cross-platform SDK and scrubs customer frames', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(CROSS_PLATFORM_CONFIGURATION)
      addTelemetryError(
        {
          message: 'message',
          stack: [
            '    at Aq.a61 (https://customer.com/main.dart.js:40798:9)',
            '    at foo (https://www.datadoghq-browser-agent.com/datadog-rum.js:1:2)',
          ].join('\n'),
          kind: 'StateError',
        },
        undefined,
        { crossPlatformSdk: true }
      )

      expect(await getTelemetryEvents()).toEqual([
        jasmine.objectContaining({
          source: 'flutter',
          version: '3.0.0',
          telemetry: jasmine.objectContaining({
            type: TelemetryType.LOG,
            status: StatusType.error,
            message: 'message',
            error: {
              kind: 'StateError',
              stack: 'StateError: message\n  at foo @ https://www.datadoghq-browser-agent.com/datadog-rum.js:1:2',
            },
          }),
        }),
      ])
    })

    it('scrubs customer frames from cross-platform Error instances', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(CROSS_PLATFORM_CONFIGURATION)
      const error = new Error('message')
      error.stack = 'Error: message\n    at Aq.a61 (https://customer.com/main.dart.js:40798:9)'
      addTelemetryError(error, undefined, { crossPlatformSdk: true })

      const [event] = await getTelemetryEvents()
      expect((event.telemetry as { error: { stack: string } }).error.stack).toBe('Error: message')
    })

    it('falls back to the browser SDK version when no sdkVersion is configured', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry({ source: 'unity' })
      addTelemetryDebug('browser message')
      addTelemetryDebug('unity message', undefined, { crossPlatformSdk: true })

      const [browserEvent, crossPlatformEvent] = await getTelemetryEvents()
      expect(crossPlatformEvent.source).toBe('unity')
      expect(crossPlatformEvent.version).toBe(browserEvent.version)
    })

    it('keeps the browser SDK telemetry attributed to the browser SDK', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(CROSS_PLATFORM_CONFIGURATION)
      addTelemetryDebug('message')

      const [event] = await getTelemetryEvents()
      expect(event.source).toBe('browser')
      expect(event.version).not.toBe('3.0.0')
    })

    it('sends a cross-platform event even when a browser event with the same message was already sent', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(CROSS_PLATFORM_CONFIGURATION)

      addTelemetryDebug('message')
      addTelemetryDebug('message', undefined, { crossPlatformSdk: true })

      const [browserEvent, crossPlatformEvent] = await getTelemetryEvents()
      expect(browserEvent.source).toBe('browser')
      expect(crossPlatformEvent.source).toBe('flutter')
      expect(crossPlatformEvent.version).toBe('3.0.0')
    })

    it('deduplicates browser-attributed plugin events regardless of how the flag is passed', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(CROSS_PLATFORM_CONFIGURATION)

      addTelemetryDebug('message')
      addTelemetryDebug('message', undefined, { crossPlatformSdk: false })

      const events = await getTelemetryEvents()
      expect(events.length).toBe(1)
      expect(events[0].source).toBe('browser')
    })

    it('attributes events to the browser SDK by default', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(CROSS_PLATFORM_CONFIGURATION)
      addTelemetryDebug('message')

      const [event] = await getTelemetryEvents()
      expect(event.source).toBe('browser')
      expect(event.version).not.toBe('3.0.0')
    })
  })

  describe('assemble telemetry hook', () => {
    it('should add default telemetry event attributes', async () => {
      const { getTelemetryEvents, hook } = startAndSpyTelemetry()

      hook.register(() => ({ foo: 'bar' }))

      callMonitored(() => {
        throw new Error('foo')
      })

      expect((await getTelemetryEvents())[0].foo).toEqual('bar')
    })

    it('should add context progressively', async () => {
      const { hook, getTelemetryEvents } = startAndSpyTelemetry()
      hook.register(() => ({
        application: {
          id: 'bar',
        },
      }))
      callMonitored(() => {
        throw new Error('foo')
      })
      hook.register(() => ({
        session: {
          id: '123',
        },
      }))
      callMonitored(() => {
        throw new Error('bar')
      })

      const events = await getTelemetryEvents()
      expect(events[0].application!.id).toEqual('bar')
      expect(events[1].application!.id).toEqual('bar')
      expect(events[1].session!.id).toEqual('123')
    })

    it('should apply telemetry hook on events collected before telemetry is started', async () => {
      addTelemetryDebug('debug 1')

      const { hook, getTelemetryEvents } = startAndSpyTelemetry()

      hook.register(() => ({
        application: {
          id: 'bar',
        },
      }))

      const events = await getTelemetryEvents()
      expect(events[0].application!.id).toEqual('bar')
    })
  })

  describe('sampling', () => {
    it('should notify when sampled', async () => {
      vi.spyOn(Math, 'random').mockImplementation(() => 0)
      const { getTelemetryEvents } = startAndSpyTelemetry({ telemetrySampleRate: 50 })

      callMonitored(() => {
        throw new Error('message')
      })

      expect((await getTelemetryEvents()).length).toBe(1)
    })

    it('should not notify when not sampled', async () => {
      vi.spyOn(Math, 'random').mockImplementation(() => 1)
      const { getTelemetryEvents } = startAndSpyTelemetry({ telemetrySampleRate: 50 })

      callMonitored(() => {
        throw new Error('message')
      })

      expect(await getTelemetryEvents()).toEqual([])
    })
  })

  describe('deduplicating', () => {
    it('should discard already sent telemetry', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry()
      const fooError = new Error('foo')
      const barError = new Error('bar')

      addTelemetryError(fooError)
      addTelemetryError(fooError)
      addTelemetryError(barError)

      const events = await getTelemetryEvents()
      expect(events.length).toBe(2)
      expect(events[0].telemetry.message).toEqual('foo')
      expect(events[1].telemetry.message).toEqual('bar')
    })

    it('should not consider a discarded event for the maxTelemetryEventsPerPage', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(undefined, { maxTelemetryEventsPerPage: 2 })

      addTelemetryUsage({ feature: 'stop-session' })
      addTelemetryUsage({ feature: 'stop-session' })
      addTelemetryUsage({ feature: 'start-session-replay-recording' })

      const events = await getTelemetryEvents()
      expect(events.length).toBe(2)
      expect((events[0].telemetry.usage as any).feature).toEqual('stop-session')
      expect((events[1].telemetry.usage as any).feature).toEqual('start-session-replay-recording')
    })
  })

  describe('maxTelemetryEventsPerPage', () => {
    it('should be enforced', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(undefined, { maxTelemetryEventsPerPage: 2 })

      addTelemetryUsage({ feature: 'stop-session' })
      addTelemetryUsage({ feature: 'start-session-replay-recording' })
      addTelemetryUsage({ feature: 'start-view' })

      const events = await getTelemetryEvents()
      expect(events.length).toBe(2)
      expect((events[0].telemetry.usage as any).feature).toEqual('stop-session')
      expect((events[1].telemetry.usage as any).feature).toEqual('start-session-replay-recording')
    })

    it('should be enforced separately for different kinds of telemetry', async () => {
      const { getTelemetryEvents } = startAndSpyTelemetry(undefined, {
        metricSampleRate: 100,
        maxTelemetryEventsPerPage: 2,
      })

      // Group 1. These are all distinct kinds of telemetry, so these should all be sent.
      addTelemetryDebug('debug 1')
      addTelemetryError(new Error('error 1'))
      addTelemetryMetrics(TelemetryMetrics.SEGMENT_METRICS_TELEMETRY_NAME, { bandwidth: 500 })
      addTelemetryMetrics(TelemetryMetrics.CUSTOMER_DATA_METRIC_NAME, { speed: 1000 })
      addTelemetryUsage({ feature: 'stop-session' })

      // Group 2. Again, these should all be sent.
      addTelemetryDebug('debug 2')
      addTelemetryError(new Error('error 2'))
      addTelemetryMetrics(TelemetryMetrics.SEGMENT_METRICS_TELEMETRY_NAME, { latency: 50 })
      addTelemetryMetrics(TelemetryMetrics.CUSTOMER_DATA_METRIC_NAME, { jank: 50 })
      addTelemetryUsage({ feature: 'start-session-replay-recording' })

      // Group 3. Each of these events should hit the limit for their respective kind of
      // telemetry, so none of them should be sent.
      addTelemetryDebug('debug 3')
      addTelemetryError(new Error('error 3'))
      addTelemetryMetrics(TelemetryMetrics.SEGMENT_METRICS_TELEMETRY_NAME, { packet_loss: 99 })
      addTelemetryMetrics(TelemetryMetrics.CUSTOMER_DATA_METRIC_NAME, { latency: 500 })
      addTelemetryUsage({ feature: 'start-view' })

      expect((await getTelemetryEvents()).map((event) => event.telemetry)).toEqual([
        // Group 1.
        expect.objectContaining({ message: 'debug 1' }),
        expect.objectContaining({ message: 'error 1' }),
        expect.objectContaining({ message: TelemetryMetrics.SEGMENT_METRICS_TELEMETRY_NAME, bandwidth: 500 }),
        expect.objectContaining({ message: TelemetryMetrics.CUSTOMER_DATA_METRIC_NAME, speed: 1000 }),
        expect.objectContaining({ usage: expect.objectContaining({ feature: 'stop-session' }) }),

        // Group 2.
        expect.objectContaining({ message: 'debug 2' }),
        expect.objectContaining({ message: 'error 2' }),
        expect.objectContaining({ message: TelemetryMetrics.SEGMENT_METRICS_TELEMETRY_NAME, latency: 50 }),
        expect.objectContaining({ message: TelemetryMetrics.CUSTOMER_DATA_METRIC_NAME, jank: 50 }),
        expect.objectContaining({ usage: expect.objectContaining({ feature: 'start-session-replay-recording' }) }),
      ])
    })
  })

  describe('excluded sites', () => {
    ;[
      { site: INTAKE_SITE_US1_FED, enabled: false },
      { site: INTAKE_SITE_US2_FED, enabled: false },
      { site: INTAKE_SITE_US1, enabled: true },
    ].forEach(({ site, enabled }) => {
      it(`should be ${enabled ? 'enabled' : 'disabled'} on ${site}`, async () => {
        const { getTelemetryEvents } = startAndSpyTelemetry({ site })

        callMonitored(() => {
          throw new Error('message')
        })

        const events = await getTelemetryEvents()
        if (enabled) {
          expect(events.length).toBe(1)
        } else {
          expect(events.length).toBe(0)
        }
      })
    })
  })
})

describe('startTelemetryTransport', () => {
  it('should send telemetry events through transport', () => {
    const interceptor = interceptRequests()
    const telemetryObservable = new Observable<TelemetryEvent & Context>()

    const { stop } = startTelemetryTransport({ clientToken: 'xxx' } as Configuration, telemetryObservable)

    registerCleanupTask(stop)

    // Trigger a telemetry event by notifying the observable
    telemetryObservable.notify({
      type: 'telemetry',
      date: 123,
      service: TelemetryService.RUM,
      version: '0.0.0',
      source: 'browser',
      telemetry: {
        type: TelemetryType.LOG,
        status: StatusType.error,
        message: 'test error',
      },
      _dd: {
        format_version: 2,
      },
    })

    // Force the batch to flush by emulating a beforeunload event
    window.dispatchEvent(createNewEvent('beforeunload'))

    expect(interceptor.requests.length).toBe(1)
    const telemetryEvent = JSON.parse(interceptor.requests[0].body)
    expect(telemetryEvent.type).toBe('telemetry')
    expect(telemetryEvent.telemetry.type).toBe(TelemetryType.LOG)
    expect(telemetryEvent.telemetry.status).toBe(StatusType.error)
  })
})

describe('formatError', () => {
  it('formats error instances', () => {
    expect(formatError(new Error('message'))).toEqual({
      message: 'message',
      error: {
        kind: 'Error',
        stack: expect.stringMatching(/^Error: message(\n|$)/),
      },
    })
  })

  it('formats strings', () => {
    expect(formatError('message')).toEqual({
      message: 'Uncaught "message"',
      error: {
        stack: NO_ERROR_STACK_PRESENT_MESSAGE,
      },
    })
  })

  it('formats objects', () => {
    expect(formatError({ foo: 'bar' })).toEqual({
      message: 'Uncaught {"foo":"bar"}',
      error: {
        stack: NO_ERROR_STACK_PRESENT_MESSAGE,
      },
    })
  })
})

describe('scrubCustomerFrames', () => {
  it('should remove stack trace frames that are related to customer files', () => {
    ;[
      { scrub: false, url: 'https://www.datadoghq-browser-agent.com/datadog-rum-v4.js' },
      { scrub: false, url: 'https://www.datad0g-browser-agent.com/datadog-rum-v5.js' },
      { scrub: false, url: 'https://d3uc069fcn7uxw.cloudfront.net/datadog-logs-staging.js' },
      { scrub: false, url: 'https://d20xtzwzcl0ceb.cloudfront.net/datadog-rum-canary.js' },
      { scrub: false, url: 'http://localhost/index.html' },
      { scrub: false, url: undefined },
      { scrub: false, url: '<anonymous>' },
      { scrub: true, url: 'https://foo.bar/path?qux=qix' },
    ].forEach(({ url, scrub }) => {
      const candidate: Partial<StackTrace> = {
        stack: [{ url }],
      }
      expect(scrubCustomerFrames(candidate as StackTrace).stack.length, `for url: ${url!}`).toBe(scrub ? 0 : 1)
    })
  })
})
