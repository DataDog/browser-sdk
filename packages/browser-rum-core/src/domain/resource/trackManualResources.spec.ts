import { beforeEach, describe, expect, it } from 'vitest'
import type { Duration, RelativeTime, ServerDuration, TimeStamp } from '@datadog/js-core/time'
import { ErrorSource, ResourceType } from '@datadog/browser-core'
import type { Clock } from '@datadog/browser-core/test'
import { mockClock } from '@datadog/browser-core/test'
import { collectAndValidateRawRumEvents } from '../../../test'
import type { RawRumErrorEvent, RawRumResourceEvent, RawRumEvent } from '../../rawRumEvent.types'
import { RumEventType } from '../../rawRumEvent.types'
import { type RawRumEventCollectedData, LifeCycle, LifeCycleEventType } from '../lifeCycle'
import { doStartErrorCollection } from '../error/errorCollection'
import { startEventTracker } from '../eventTracker'
import type { ManualResourceData } from './trackManualResources'
import { trackManualResources } from './trackManualResources'

describe('trackManualResources', () => {
  let lifeCycle: LifeCycle
  let rawRumEvents: Array<RawRumEventCollectedData<RawRumEvent>>
  let startResource: ReturnType<typeof trackManualResources>['startResource']
  let stopResource: ReturnType<typeof trackManualResources>['stopResource']
  let stopResourceWithError: ReturnType<typeof trackManualResources>['stopResourceWithError']
  let clock: Clock

  beforeEach(() => {
    clock = mockClock()
    lifeCycle = new LifeCycle()
    doStartErrorCollection(lifeCycle)

    const resourceTracker = startEventTracker<ManualResourceData>(lifeCycle)
    const manualResources = trackManualResources(lifeCycle, resourceTracker)
    startResource = manualResources.startResource
    stopResource = manualResources.stopResource
    stopResourceWithError = manualResources.stopResourceWithError

    rawRumEvents = collectAndValidateRawRumEvents(lifeCycle)
  })

  describe('basic functionality', () => {
    it('should create resource with duration from url-based tracking', () => {
      startResource('https://api.example.com/data')
      clock.tick(500)
      stopResource('https://api.example.com/data')

      expect(rawRumEvents).toHaveLength(1)
      expect(rawRumEvents[0].duration).toBe(500 as Duration)
      expect(rawRumEvents[0].rawRumEvent).toEqual(
        expect.objectContaining({
          type: RumEventType.RESOURCE,
          resource: expect.objectContaining({
            url: 'https://api.example.com/data',
            type: ResourceType.OTHER,
          }),
        })
      )
    })

    it('should include duration in server format', () => {
      startResource('https://api.example.com/data')
      clock.tick(500)
      stopResource('https://api.example.com/data')

      expect(rawRumEvents).toHaveLength(1)
      const resourceEvent = rawRumEvents[0].rawRumEvent as RawRumResourceEvent
      expect(resourceEvent.resource.duration).toBe((500 * 1e6) as ServerDuration)
    })
  })

  describe('resource types', () => {
    it('should default to "other" type when not specified', () => {
      startResource('https://api.example.com/data')
      stopResource('https://api.example.com/data')

      expect(rawRumEvents).toHaveLength(1)
      const resourceEvent = rawRumEvents[0].rawRumEvent as RawRumResourceEvent
      expect(resourceEvent.resource.type).toBe(ResourceType.OTHER)
    })
    ;[ResourceType.XHR, ResourceType.FETCH, ResourceType.IMAGE, ResourceType.JS, ResourceType.CSS].forEach(
      (resourceType) => {
        it(`should support ${resourceType} resource type`, () => {
          startResource('https://api.example.com/data', { type: resourceType })
          stopResource('https://api.example.com/data')

          expect(rawRumEvents).toHaveLength(1)
          const resourceEvent = rawRumEvents[0].rawRumEvent as RawRumResourceEvent
          expect(resourceEvent.resource.type).toBe(resourceType)
        })
      }
    )

    it('should override start type with stop type', () => {
      startResource('https://api.example.com/data', { type: ResourceType.XHR })
      stopResource('https://api.example.com/data', { type: ResourceType.FETCH })

      expect(rawRumEvents).toHaveLength(1)
      const resourceEvent = rawRumEvents[0].rawRumEvent as RawRumResourceEvent
      expect(resourceEvent.resource.type).toBe(ResourceType.FETCH)
    })

    it('should preserve start type when stop does not provide a type', () => {
      startResource('https://api.example.com/data', { type: ResourceType.IMAGE })
      stopResource('https://api.example.com/data')

      expect(rawRumEvents).toHaveLength(1)
      const resourceEvent = rawRumEvents[0].rawRumEvent as RawRumResourceEvent
      expect(resourceEvent.resource.type).toBe(ResourceType.IMAGE)
    })
  })

  describe('method and status_code', () => {
    it('should include method and status_code when provided', () => {
      startResource('https://api.example.com/data', { method: 'POST' })
      stopResource('https://api.example.com/data', { statusCode: 200 })

      expect(rawRumEvents).toHaveLength(1)
      const resourceEvent = rawRumEvents[0].rawRumEvent as RawRumResourceEvent
      expect(resourceEvent.resource.method).toBe('POST')
      expect(resourceEvent.resource.status_code).toBe(200)
    })
  })

  describe('size', () => {
    it('should include size when provided at stop', () => {
      startResource('https://api.example.com/data')
      stopResource('https://api.example.com/data', { size: 1234 })

      expect(rawRumEvents).toHaveLength(1)
      const resourceEvent = rawRumEvents[0].rawRumEvent as RawRumResourceEvent
      expect(resourceEvent.resource.size).toBe(1234)
    })

    it('should leave size undefined when not provided', () => {
      startResource('https://api.example.com/data')
      stopResource('https://api.example.com/data')

      expect(rawRumEvents).toHaveLength(1)
      const resourceEvent = rawRumEvents[0].rawRumEvent as RawRumResourceEvent
      expect(resourceEvent.resource.size).toBeUndefined()
    })
  })

  describe('resourceKey', () => {
    it('should support resourceKey for tracking same url multiple times', () => {
      startResource('https://api.example.com/data', { resourceKey: 'request1' })
      startResource('https://api.example.com/data', { resourceKey: 'request2' })

      clock.tick(100)
      stopResource('https://api.example.com/data', { resourceKey: 'request2' })

      clock.tick(100)
      stopResource('https://api.example.com/data', { resourceKey: 'request1' })

      expect(rawRumEvents).toHaveLength(2)
      expect(rawRumEvents[0].duration).toBe(100 as Duration)
      expect(rawRumEvents[1].duration).toBe(200 as Duration)
    })

    it('should not collide between url and resourceKey', () => {
      startResource('https://api.example.com/foo/bar')
      startResource('https://api.example.com/foo', { resourceKey: 'bar' })

      stopResource('https://api.example.com/foo/bar')
      stopResource('https://api.example.com/foo', { resourceKey: 'bar' })

      expect(rawRumEvents).toHaveLength(2)
      expect((rawRumEvents[0].rawRumEvent as RawRumResourceEvent).resource.url).toBe('https://api.example.com/foo/bar')
      expect((rawRumEvents[1].rawRumEvent as RawRumResourceEvent).resource.url).toBe('https://api.example.com/foo')
    })
  })

  describe('context merging', () => {
    it('should merge contexts from start and stop', () => {
      startResource('https://api.example.com/data', { context: { startKey: 'value1' } })
      stopResource('https://api.example.com/data', { context: { stopKey: 'value2' } })

      expect(rawRumEvents).toHaveLength(1)
      const resourceEvent = rawRumEvents[0].rawRumEvent as RawRumResourceEvent
      expect(resourceEvent.context).toEqual({
        startKey: 'value1',
        stopKey: 'value2',
      })
    })
  })

  describe('trace info', () => {
    const URL = 'https://api.example.com/data'
    const getEvent = () => rawRumEvents[0].rawRumEvent as RawRumResourceEvent

    it('should use tracing from start options', () => {
      startResource(URL, { tracing: { traceId: '123', spanId: '456' }, context: { foo: 'bar' } })
      stopResource(URL)
      expect(getEvent()._dd).toEqual({ trace_id: '123', span_id: '456', rule_psr: undefined })
      expect(getEvent().context).toEqual({ foo: 'bar' })
    })

    it('should use tracing from stop options', () => {
      startResource(URL)
      stopResource(URL, { tracing: { traceId: '123', spanId: '456' } })
      expect(getEvent()._dd).toEqual({ trace_id: '123', span_id: '456', rule_psr: undefined })
    })

    it('should let stop tracing override start tracing', () => {
      startResource(URL, { tracing: { traceId: '1', spanId: '2' } })
      stopResource(URL, { tracing: { traceId: '3', spanId: '4' } })
      expect(getEvent()._dd).toEqual({ trace_id: '3', span_id: '4', rule_psr: undefined })
    })

    it('should use rule_psr', () => {
      startResource(URL, { tracing: { traceId: '1', spanId: '2', rulePsr: 0.5 } })
      stopResource(URL)
      expect(getEvent()._dd).toEqual({ trace_id: '1', span_id: '2', rule_psr: 0.5 })
    })

    it('should leave _dd ids undefined without tracing', () => {
      startResource(URL, { context: { foo: 'bar' } })
      stopResource(URL)
      expect(getEvent()._dd).toEqual({ trace_id: undefined, span_id: undefined, rule_psr: undefined })
      expect(getEvent().context).toEqual({ foo: 'bar' })
    })
  })

  describe('invalid URL handling', () => {
    it('should handle stopping with undefined URL but valid resourceKey', () => {
      startResource('https://api.example.com/data', { resourceKey: 'key1' })
      stopResource(undefined as any, { resourceKey: 'key1' })

      expect(rawRumEvents).toHaveLength(1)
      expect((rawRumEvents[0].rawRumEvent as RawRumResourceEvent).resource.url).toBe('https://api.example.com/data')
    })
  })

  describe('stopResourceWithError', () => {
    const URL = 'https://api.example.com/data'
    const getResource = () => rawRumEvents[0].rawRumEvent as RawRumResourceEvent
    const getError = () => rawRumEvents[1].rawRumEvent as RawRumErrorEvent

    it('stops the resource and reports a structured network error through error collection', () => {
      startResource(URL, {
        method: 'POST',
        type: ResourceType.FETCH,
        context: { start: true, nested: { start: true } },
      })
      clock.tick(500)
      stopResourceWithError(URL, 'Request failed', {
        type: 'IOException',
        stack: 'at MyGame.Network.Request() in Network.cs:42',
        fingerprint: 'request-failure',
        sourceType: 'flutter',
        statusCode: 503,
        context: { stop: true, nested: { stop: true } },
      })

      expect(rawRumEvents).toHaveSize(2)
      expect(rawRumEvents[0].duration).toBe(500 as Duration)
      expect(getResource().resource).toEqual(
        jasmine.objectContaining({
          url: URL,
          method: 'POST',
          type: ResourceType.FETCH,
          status_code: 503,
          duration: (500 * 1e6) as ServerDuration,
        })
      )
      expect(getError().error).toEqual(
        jasmine.objectContaining({
          message: 'Request failed',
          type: 'IOException',
          stack: 'at MyGame.Network.Request() in Network.cs:42',
          fingerprint: 'request-failure',
          source: ErrorSource.NETWORK,
          source_type: 'flutter',
          resource: { method: 'POST', url: URL, status_code: 503 },
        })
      )
      expect(getResource().context).toEqual({ start: true, stop: true, nested: { start: true, stop: true } })
      expect(getError().context).toEqual(getResource().context)
    })

    it('defaults the status to zero when there is no response', () => {
      startResource(URL, { method: 'GET' })
      stopResourceWithError(URL, 'Offline')

      expect(getResource().resource.status_code).toBe(0)
      expect(getError().error.resource).toEqual({ method: 'GET', url: URL, status_code: 0 })
      expect(getError().error.source).toBe(ErrorSource.NETWORK)
    })

    it('keeps the request start time and uses the failure time for the error', () => {
      const startClocks = { relative: 100 as RelativeTime, timeStamp: 1234500 as TimeStamp }
      const stopClocks = { relative: 600 as RelativeTime, timeStamp: 1235000 as TimeStamp }
      startResource(URL, { method: 'GET' }, startClocks)
      stopResourceWithError(URL, 'Failed', {}, stopClocks)

      expect(rawRumEvents[0].startClocks).toEqual(startClocks)
      expect(getResource().date).toBe(startClocks.timeStamp)
      expect(rawRumEvents[0].duration).toBe(500 as Duration)
      expect(rawRumEvents[1].startClocks).toEqual(stopClocks)
      expect(getError().date).toBe(stopClocks.timeStamp)
    })

    it('clamps a failure duration to zero when its captured time predates the observed start', () => {
      const startClocks = { relative: 600 as RelativeTime, timeStamp: 1235000 as TimeStamp }
      const failureClocks = { relative: 100 as RelativeTime, timeStamp: 1234500 as TimeStamp }
      startResource(URL, { method: 'GET' }, startClocks)
      stopResourceWithError(URL, 'Failed', {}, failureClocks)

      expect(rawRumEvents[0].startClocks).toEqual(startClocks)
      expect(rawRumEvents[0].duration).toBe(0 as Duration)
      expect(getResource().resource.duration).toBe(0 as ServerDuration)
      expect(rawRumEvents[1].startClocks).toEqual(failureClocks)
      expect(getError().date).toBe(failureClocks.timeStamp)
    })

    it('keeps parallel requests to the same URL separate using resource keys', () => {
      startResource(URL, { resourceKey: 'one', method: 'GET' })
      startResource(URL, { resourceKey: 'two', method: 'POST' })
      stopResourceWithError(URL, 'First failed', { resourceKey: 'one' })
      stopResource(URL, { resourceKey: 'two', statusCode: 200 })

      expect(rawRumEvents).toHaveSize(3)
      expect(getError().error.resource?.method).toBe('GET')
      expect((rawRumEvents[2].rawRumEvent as RawRumResourceEvent).resource).toEqual(
        jasmine.objectContaining({ method: 'POST', status_code: 200 })
      )
    })

    it('stops each resource only once regardless of subsequent stop calls', () => {
      startResource(URL, { method: 'GET' })
      stopResourceWithError(URL, 'First failed')
      stopResourceWithError(URL, 'Second failure')
      stopResource(URL)

      expect(rawRumEvents).toHaveSize(2)
      expect(getError().error.message).toBe('First failed')
    })

    it('does not report an error for an unknown or successfully stopped resource', () => {
      stopResourceWithError(URL, 'Unknown request')
      expect(rawRumEvents).toHaveSize(0)

      startResource(URL, { method: 'GET' })
      stopResource(URL)
      stopResourceWithError(URL, 'Already stopped')
      expect(rawRumEvents).toHaveSize(1)
    })

    it('does not report a failure from the previous session', () => {
      startResource(URL, { method: 'GET' })
      lifeCycle.notify(LifeCycleEventType.SESSION_RENEWED)
      stopResourceWithError(URL, 'Old request')

      expect(rawRumEvents).toHaveSize(0)
    })

    ;[undefined, 'CUSTOM'].forEach((method) => {
      it(`omits error resource metadata for unsupported method ${method}`, () => {
        startResource(URL, { method })
        stopResourceWithError(URL, 'Failed')

        expect(rawRumEvents).toHaveSize(2)
        expect(getError().error.resource).toBeUndefined()
        expect(getResource().resource.method).toBeUndefined()
        expect(getError().error.message).toBe('Failed')
      })
    })

    it('normalizes lowercase HTTP methods for the resource and error', () => {
      startResource(URL, { method: 'post' })
      stopResourceWithError(URL, 'Failed')

      expect(getResource().resource.method).toBe('POST')
      expect(getError().error.resource?.method).toBe('POST')
    })

    it('preserves trace information from the resource and failure options', () => {
      startResource(URL, { method: 'GET', tracing: { traceId: '123', spanId: '456' } })
      stopResourceWithError(URL, 'Failed', { tracing: { traceId: '789', spanId: '101', rulePsr: 0.5 } })

      expect(getResource()._dd).toEqual({ trace_id: '789', span_id: '101', rule_psr: 0.5 })
    })

    it('preserves WebAssembly module metadata for the error', () => {
      startResource(URL, { method: 'GET' })
      stopResourceWithError(URL, 'Failed', {
        sourceType: 'browser+wasm',
        wasmModules: [{ url: 'https://example.com/app.wasm', buildId: 'build-id', debugInfoType: 'dwarf' }],
      })

      expect(getError().error.wasm_modules).toEqual([
        { url: 'https://example.com/app.wasm', build_id: 'build-id', debug_info_type: 'dwarf' },
      ])
    })
  })
})
