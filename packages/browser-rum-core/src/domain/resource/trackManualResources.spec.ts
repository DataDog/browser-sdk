import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import type { Duration, ServerDuration } from '@datadog/js-core/time'
import { ResourceType } from '@datadog/browser-core'
import type { Clock } from '@datadog/browser-core/test'
import { mockClock, registerCleanupTask } from '@datadog/browser-core/test'
import { collectAndValidateRawRumEvents } from '../../../test'
import type { RawRumResourceEvent, RawRumEvent } from '../../rawRumEvent.types'
import { RumEventType } from '../../rawRumEvent.types'
import { type RawRumEventCollectedData, LifeCycle, LifeCycleEventType } from '../lifeCycle'
import { startEventTracker } from '../eventTracker'
import type { ManualResourceData } from './trackManualResources'
import { trackManualResources } from './trackManualResources'

describe('trackManualResources', () => {
  let lifeCycle: LifeCycle
  let rawRumEvents: Array<RawRumEventCollectedData<RawRumEvent>>
  let startResource: ReturnType<typeof trackManualResources>['startResource']
  let stopResource: ReturnType<typeof trackManualResources>['stopResource']
  let clock: Clock

  beforeEach(() => {
    clock = mockClock()
    lifeCycle = new LifeCycle()

    const resourceTracker = startEventTracker<ManualResourceData>(lifeCycle)
    const manualResources = trackManualResources(lifeCycle, resourceTracker)
    startResource = manualResources.startResource
    stopResource = manualResources.stopResource
    registerCleanupTask(() => {
      resourceTracker.stopAll()
    })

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

  describe('start and end notifications', () => {
    const URL = 'https://api.example.com/data'
    let startedSpy: Mock
    let endedSpy: Mock

    beforeEach(() => {
      startedSpy = vi.fn()
      endedSpy = vi.fn()
      lifeCycle.subscribe(LifeCycleEventType.MANUAL_RESOURCE_STARTED, startedSpy)
      lifeCycle.subscribe(LifeCycleEventType.MANUAL_RESOURCE_ENDED, endedSpy)
    })

    it('should notify the start and end of the resource when it is included in the activity', () => {
      startResource(URL, { includeInActivity: true })
      stopResource(URL)

      const resourceId = (rawRumEvents[0].rawRumEvent as RawRumResourceEvent).resource.id
      expect(startedSpy).toHaveBeenCalledExactlyOnceWith({ id: resourceId, includeInActivity: true })
      expect(endedSpy).toHaveBeenCalledExactlyOnceWith({ id: resourceId })
    })

    it('should notify the end of the replaced resource when a resource starts with the same key', () => {
      startResource(URL)
      const replacedId = startedSpy.mock.lastCall![0].id

      startResource(URL)

      expect(endedSpy).toHaveBeenCalledExactlyOnceWith({ id: replacedId })
    })

    ;[undefined, false].forEach((includeInActivity) => {
      it(`should notify the start and end of the resource when includeInActivity is ${String(includeInActivity)}`, () => {
        startResource(URL, { includeInActivity })
        stopResource(URL)

        const resourceId = (rawRumEvents[0].rawRumEvent as RawRumResourceEvent).resource.id
        expect(startedSpy).toHaveBeenCalledExactlyOnceWith({ id: resourceId, includeInActivity: false })
        expect(endedSpy).toHaveBeenCalledExactlyOnceWith({ id: resourceId })
      })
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

  it('should return the stopped resource URL, method, and status', () => {
    const url = 'https://api.example.com/data'
    startResource(url, { resourceKey: 'save-42', method: 'POST' })

    const resource = stopResource('https://different.example.com', { resourceKey: 'save-42', statusCode: 503 })

    expect(resource).toEqual({ url, method: 'POST', statusCode: 503 })
  })
})
