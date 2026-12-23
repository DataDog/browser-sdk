import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ONE_MINUTE, relativeToClocks } from '@datadog/js-core/time'
import type { TimeStamp, ClocksState, RelativeTime } from '@datadog/js-core/time'
import { DISCARDED, SKIPPED } from '@datadog/js-core/assembly'
import type { SessionManager } from '@datadog/browser-core'
import { display, startGlobalContext, startTabContext } from '@datadog/browser-core'
import type { Clock } from '@datadog/browser-core/test'
import { registerCleanupTask, mockClock, createSessionManagerMock } from '@datadog/browser-core/test'
import { createRawRumEvent, mockRumConfiguration, mockViewHistory, noopRecorderApi } from '../../test'
import type { RumEventDomainContext } from '../domainContext.types'
import type { RawRumEvent } from '../rawRumEvent.types'
import { RumEventType, VitalType, WebSocketTrackingEndReason, WebSocketVitalName } from '../rawRumEvent.types'
import type {
  RumErrorEvent,
  RumEvent,
  RumResourceEvent,
  RumVitalEvent,
  RumVitalWebsocketClosedEvent,
  RumVitalWebsocketConnectingEvent,
  RumVitalWebsocketOpenEvent,
} from '../rumEvent.types'
import { startRumAssembly } from './assembly'
import type { RawRumEventCollectedData } from './lifeCycle'
import { LifeCycle, LifeCycleEventType } from './lifeCycle'
import type { RumConfiguration } from './configuration'
import type { ViewHistory } from './contexts/viewHistory'
import { startSessionContext } from './contexts/sessionContext'
import { createHooks } from './hooks'

describe('rum assembly', () => {
  describe('beforeSend', () => {
    describe('fields modification', () => {
      describe('modifiable fields', () => {
        it('should allow modification', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => (event.view.url = 'modified'),
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK, { view: { url: '/path?foo=bar' } }),
          })

          expect(serverRumEvents[0].view.url).toBe('modified')
        })

        it('should allow addition', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => (event.view.name = 'added'),
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK, { view: { url: '/path?foo=bar' } }),
          })

          expect(serverRumEvents[0].view.name).toBe('added')
        })

        it('should allow modification of view.performance.lcp.resource_url', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => (event.view.performance.lcp.resource_url = 'modified_url'),
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.VIEW, {
              view: { performance: { lcp: { resource_url: 'original_url' } } },
            }),
          })

          expect((serverRumEvents[0].view as any).performance.lcp.resource_url).toBe('modified_url')
        })

        it('should allow modification of error.handling_stack', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => (event.error.handling_stack = 'modified_handling_stack'),
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.ERROR, {
              error: { handling_stack: 'original_handling_stack' },
            }),
          })

          expect((serverRumEvents[0].error as any).handling_stack).toBe('modified_handling_stack')
        })
      })

      describe('context field', () => {
        it('should allow modification on context field for events other than views', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                event.context.foo = 'bar'
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK),
          })

          expect(serverRumEvents[0].context!.foo).toBe('bar')
        })

        it('should allow replacing the context field for events other than views', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                event.context.foo = 'bar'
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK),
          })

          expect(serverRumEvents[0].context!.foo).toBe('bar')
        })

        it('should empty the context field if set to null', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                event.context = null
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK, { context: { foo: 'bar' } }),
          })

          expect(serverRumEvents[0].context).toBeUndefined()
        })

        it('should empty the context field if set to undefined', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                event.context = undefined
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK, { context: { foo: 'bar' } }),
          })

          expect(serverRumEvents[0].context).toBeUndefined()
        })

        it('should empty the context field if deleted', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                delete event.context
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK, { context: { foo: 'bar' } }),
          })

          expect(serverRumEvents[0].context).toBeUndefined()
        })

        it('should define the context field even if the global context is empty', () => {
          const { lifeCycle } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                expect(event.context).toEqual({})
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK),
          })
        })

        it('should accept modification on context field for view events', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                event.context.foo = 'bar'
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.VIEW),
          })

          expect(serverRumEvents[0].context).toEqual({ foo: 'bar' })
        })

        it('should reject replacing the context field to non-object', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                event.context = 1
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK, { context: { foo: 'bar' } }),
          })

          expect(serverRumEvents[0].context!.foo).toBe('bar')
        })
      })

      describe('allowed customer provided field', () => {
        it('should allow modification of the error fingerprint', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => (event.error.fingerprint = 'my_fingerprint'),
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.ERROR),
          })

          expect((serverRumEvents[0] as RumErrorEvent).error.fingerprint).toBe('my_fingerprint')
        })
      })

      describe('_dd.debug_ids', () => {
        const url = 'http://path/to/redact/app.js'

        const redactDebugIdUrls = (debugIds: Array<{ url: string; id: string }>) => {
          debugIds.forEach((entry) => {
            if (entry.url.includes('path/to/redact')) {
              entry.url = 'redacted-url'
            }
          })
        }

        it('should allow redaction of the url in _dd.debug_ids on error events', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                redactDebugIdUrls(event._dd.debug_ids)
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.ERROR, {
              _dd: { debug_ids: [{ url, id: 'debug-id' }] },
            }),
          })

          expect((serverRumEvents[0] as any)._dd.debug_ids).toEqual([{ url: 'redacted-url', id: 'debug-id' }])
        })

        it('should allow redaction of the url in _dd.debug_ids on long task events', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                redactDebugIdUrls(event._dd.debug_ids)
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK, {
              _dd: { debug_ids: [{ url, id: 'debug-id' }] },
            }),
          })

          expect((serverRumEvents[0] as any)._dd.debug_ids).toEqual([{ url: 'redacted-url', id: 'debug-id' }])
        })
      })

      describe('websocket vital fields', () => {
        it('should allow replacing the requested protocols of a websocket vital', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                // Match on the name: vital.type is 'websocket' for all four WebSocket vitals, and only the connecting
                // vital carries requested_protocols. Setting it on the others would add a field they never report.
                if (event.vital.name === 'websocket_connecting') {
                  event.vital.websocket.requested_protocols = ['REDACTED']
                }
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.VITAL, {
              vital: {
                type: VitalType.WEBSOCKET,
                name: WebSocketVitalName.CONNECTING,
                websocket: { requested_protocols: ['auth-token', 'chat.v1'] },
              },
            }),
          })

          expect((serverRumEvents[0] as RumVitalWebsocketConnectingEvent).vital.websocket.requested_protocols).toEqual([
            'REDACTED',
          ])
        })

        it('should allow redacting the url of a websocket vital', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                // Match on the name: vital.type is 'websocket' for all four WebSocket vitals. The connecting
                // and closed vitals carry url. Setting it on the others would add a field they never report.
                if (event.vital.name === 'websocket_connecting') {
                  event.vital.websocket.url = 'wss://example.com/users/REDACTED/feed'
                }
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.VITAL, {
              vital: {
                type: VitalType.WEBSOCKET,
                name: WebSocketVitalName.CONNECTING,
                websocket: { url: 'wss://example.com/users/1234/feed' },
              },
            }),
          })

          expect((serverRumEvents[0] as RumVitalWebsocketConnectingEvent).vital.websocket.url).toBe(
            'wss://example.com/users/REDACTED/feed'
          )
        })

        it('should allow redacting the url of a closed websocket vital', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                if (event.vital.name === 'websocket_closed') {
                  event.vital.websocket.url = 'wss://example.com/users/REDACTED/feed'
                }
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.VITAL, {
              vital: {
                type: VitalType.WEBSOCKET,
                name: WebSocketVitalName.CLOSED,
                websocket: { url: 'wss://example.com/users/1234/feed' },
              },
            }),
          })

          expect((serverRumEvents[0] as RumVitalWebsocketClosedEvent).vital.websocket.url).toBe(
            'wss://example.com/users/REDACTED/feed'
          )
        })

        it('should allow redacting the selected protocol of a websocket vital', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                // Match on the name: vital.type is 'websocket' for all four WebSocket vitals, and only the open vital
                // carries selected_protocol. Setting it on the others would add a field they never report.
                if (event.vital.name === 'websocket_open') {
                  event.vital.websocket.selected_protocol = 'REDACTED'
                }
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.VITAL, {
              vital: {
                type: VitalType.WEBSOCKET,
                name: WebSocketVitalName.OPEN,
                websocket: { selected_protocol: 'auth-token' },
              },
            }),
          })

          expect((serverRumEvents[0] as RumVitalWebsocketOpenEvent).vital.websocket.selected_protocol).toBe('REDACTED')
        })

        it('should allow redacting the close reason of a websocket vital', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                // Match on the name: vital.type is 'websocket' for all four WebSocket vitals, and only the closed vital
                // carries close_reason. Setting it on the others would add a field they never report.
                if (event.vital.name === 'websocket_closed') {
                  event.vital.websocket.close_reason = 'REDACTED'
                }
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.VITAL, {
              vital: {
                type: VitalType.WEBSOCKET,
                name: WebSocketVitalName.CLOSED,
                websocket: {
                  tracking_end_reason: WebSocketTrackingEndReason.CLOSE_EVENT,
                  close_code: 1000,
                  close_reason: 'user 1234 logged out',
                },
              },
            }),
          })

          expect((serverRumEvents[0] as RumVitalWebsocketClosedEvent).vital.websocket.close_reason).toBe('REDACTED')
        })
      })

      describe('field resource.graphql on Resource events', () => {
        it('should allow modification of resource.graphql.variables property', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                if (event.resource!.graphql) {
                  event.resource!.graphql.variables = '{"modified":"value"}'
                }
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.RESOURCE, {
              resource: {
                graphql: {
                  operationType: 'query',
                  variables: '{"original":"value"}',
                },
              },
            }),
          })

          expect((serverRumEvents[0] as RumResourceEvent).resource.graphql!.variables).toBe('{"modified":"value"}')
        })
      })

      describe('resource headers on Resource events', () => {
        it('should allow modification of resource request and response headers', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                event.resource!.request!.headers!['x-request-id'] = 'REDACTED'
                event.resource!.response!.headers!['x-powered-by'] = 'REDACTED'
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.RESOURCE, {
              resource: {
                request: { headers: { 'x-request-id': 'abc-123', 'content-type': 'application/json' } },
                response: { headers: { 'x-powered-by': 'Express', 'content-type': 'text/html' } },
              },
            }),
          })

          const resource = (serverRumEvents[0] as RumResourceEvent).resource
          expect(resource.request!.headers!['x-request-id']).toBe('REDACTED')
          expect(resource.request!.headers!['content-type']).toBe('application/json')
          expect(resource.response!.headers!['x-powered-by']).toBe('REDACTED')
          expect(resource.response!.headers!['content-type']).toBe('text/html')
        })

        it('should allow deletion of resource request and response headers', () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              beforeSend: (event) => {
                delete event.resource!.request!.headers!['x-request-id']
                delete event.resource!.response!.headers!['x-powered-by']
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.RESOURCE, {
              resource: {
                request: { headers: { 'x-request-id': 'abc-123', 'content-type': 'application/json' } },
                response: { headers: { 'x-powered-by': 'Express', 'content-type': 'text/html' } },
              },
            }),
          })

          const resource = (serverRumEvents[0] as RumResourceEvent).resource
          expect(resource.request!.headers!['x-request-id']).toBeUndefined()
          expect(resource.request!.headers!['content-type']).toBe('application/json')
          expect(resource.response!.headers!['x-powered-by']).toBeUndefined()
          expect(resource.response!.headers!['content-type']).toBe('text/html')
        })
      })

      it('should reject modification of field not sensitive, context or customer provided', () => {
        const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
          partialConfiguration: {
            beforeSend: (event: RumEvent) => ((event.view as any).id = 'modified'),
          },
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK, {
            view: { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
          }),
        })

        expect(serverRumEvents[0].view.id).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
      })

      it('should not allow to add a sensitive field on the wrong event type', () => {
        const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
          partialConfiguration: {
            beforeSend: (event) => {
              event.error = { message: 'added' }
            },
          },
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(RumEventType.VIEW),
        })

        expect((serverRumEvents[0] as any).error?.message).toBeUndefined()
      })
    })

    describe('events dismission', () => {
      it('should allow dismissing events other than views', () => {
        const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
          partialConfiguration: {
            beforeSend: () => false,
          },
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
            view: { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
          }),
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(RumEventType.ERROR, {
            view: { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
          }),
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(RumEventType.LONG_TASK, {
            view: { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
          }),
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(RumEventType.RESOURCE, {
            view: { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
          }),
        })

        expect(serverRumEvents.length).toBe(0)
      })

      it('should not allow dismissing view events', () => {
        const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
          partialConfiguration: {
            beforeSend: () => false,
          },
        })

        const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(RumEventType.VIEW, {
            view: { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
          }),
        })

        expect(serverRumEvents[0].view.id).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
        expect(displaySpy).toHaveBeenCalledWith("Can't dismiss view events using beforeSend!")
      })

      it('should not allow dismissing WebSocket vital events', () => {
        // WebSocket vitals cannot be dismissed one by one: the backend derives each connection from the whole stream,
        // so a partial stream corrupts it. To collect none, keep betaTrackWebSockets set to false (the default).
        const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
          partialConfiguration: {
            beforeSend: () => false,
          },
        })

        const displaySpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
        const webSocketVitalNames = [
          WebSocketVitalName.CONNECTING,
          WebSocketVitalName.OPEN,
          WebSocketVitalName.CLOSING,
          WebSocketVitalName.CLOSED,
        ]
        webSocketVitalNames.forEach((name) => {
          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(RumEventType.VITAL, {
              vital: { type: VitalType.WEBSOCKET, name },
            }),
          })
        })

        expect((serverRumEvents as RumVitalEvent[]).map((event) => event.vital?.name)).toEqual(webSocketVitalNames)
        expect(displaySpy).toHaveBeenCalledTimes(webSocketVitalNames.length)
        expect(displaySpy).toHaveBeenCalledWith("Can't dismiss WebSocket vital events using beforeSend!")
      })

      it('should allow dismissing vital events other than WebSocket vitals', () => {
        const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
          partialConfiguration: {
            beforeSend: () => false,
          },
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(RumEventType.VITAL),
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(RumEventType.VITAL, {
            vital: { type: VitalType.OPERATION_STEP },
          }),
        })

        expect(serverRumEvents.length).toBe(0)
      })
    })

    it('should not dismiss when true is returned', () => {
      const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
        partialConfiguration: {
          beforeSend: () => true,
        },
      })

      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          view: { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
        }),
      })

      expect(serverRumEvents.length).toBe(1)
    })

    it('should not dismiss when undefined is returned', () => {
      const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
        partialConfiguration: {
          beforeSend: () => undefined,
        },
      })

      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, {
          view: { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
        }),
      })

      expect(serverRumEvents.length).toBe(1)
    })
  })

  describe('service and version', () => {
    const extraConfigurationOptions = { service: 'default-service', version: 'default-version' }

    Object.values(RumEventType)
      .filter((eventType) => eventType !== RumEventType.VIEW_UPDATE)
      .forEach((eventType) => {
        it(`should be modifiable for ${eventType}`, () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            partialConfiguration: {
              ...extraConfigurationOptions,
              beforeSend: (event) => {
                event.service = 'bar'
                event.version = '0.2.0'

                return true
              },
            },
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(eventType),
          })
          expect((serverRumEvents[0] as RumResourceEvent).service).toBe('bar')
          expect((serverRumEvents[0] as RumResourceEvent).version).toBe('0.2.0')
        })
      })

    it('should be added to the event as ddtags', () => {
      const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
        partialConfiguration: extraConfigurationOptions,
      })
      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.VIEW),
      })

      expect(serverRumEvents[0].ddtags).toEqual('sdk_version:test,service:default-service,version:default-version')
    })
  })

  describe('assemble hook', () => {
    it('should add and override common properties', () => {
      const { lifeCycle, hooks, serverRumEvents } = setupAssemblyTestWithDefaults({
        partialConfiguration: { service: 'default-service', version: 'default-version' },
      })

      hooks.assembleEventDefaults.register(({ eventType }) => ({
        type: eventType,
        service: 'new service',
        version: 'new version',
        view: { id: 'new view id', url: '' },
      }))

      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION),
      })
      expect(serverRumEvents[0].service).toEqual('new service')
      expect(serverRumEvents[0].version).toEqual('new version')
      expect(serverRumEvents[0].view.id).toEqual('new view id')
    })

    it('should not override customer context', () => {
      const { lifeCycle, hooks, serverRumEvents } = setupAssemblyTestWithDefaults()

      hooks.assembleEventDefaults.register(({ eventType }) => ({
        type: eventType,
        context: { foo: 'bar' },
      }))

      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION, { context: { foo: 'customer context' } }),
      })
      expect(serverRumEvents[0].context).toEqual({ foo: 'customer context' })
    })

    it('should include tab.id from tabContext', () => {
      const { lifeCycle, hooks, serverRumEvents } = setupAssemblyTestWithDefaults()

      startTabContext(hooks.assembleEventDefaults)

      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.VIEW),
      })

      expect((serverRumEvents[0] as any).tab.id).toEqual(expect.any(String))
    })
  })

  describe('assembleEvent override hook', () => {
    it('lets an assembleEvent hook override fields set on the raw event', () => {
      const { lifeCycle, hooks, serverRumEvents } = setupAssemblyTestWithDefaults()

      hooks.assembleEvent.register(({ eventType }) =>
        eventType === RumEventType.ERROR
          ? { type: eventType, error: { fingerprint: 'overridden-fingerprint' } }
          : SKIPPED
      )

      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.ERROR, {
          error: {
            id: 'error-id',
            source: 'source',
            message: 'boom',
            stack: 'Error: boom\n  at foo (https://example.com/app.js:1:1)',
            source_type: 'browser',
            handling: 'unhandled',
            fingerprint: 'original-fingerprint',
          },
        }),
      })

      const errorEvent = serverRumEvents[0] as RumErrorEvent
      expect(errorEvent.error.fingerprint).toBe('overridden-fingerprint')
      // Raw event fields not overridden by the hook are preserved.
      expect(errorEvent.error.message).toBe('boom')
    })
  })

  describe('eventCollected hook', () => {
    it('is triggered with the event type and domain context', () => {
      const { lifeCycle, hooks } = setupAssemblyTestWithDefaults()
      const eventCollectedSpy = vi.fn()
      hooks.eventCollected.register(eventCollectedSpy)
      const domainContext = { error: new Error('boom') } as RumEventDomainContext

      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ERROR), domainContext })

      expect(eventCollectedSpy).toHaveBeenCalledExactlyOnceWith({
        eventType: RumEventType.ERROR,
        domainContext,
      })
    })

    it('is triggered before the event is dispatched', () => {
      const { lifeCycle, hooks } = setupAssemblyTestWithDefaults()
      const calls: string[] = []
      hooks.eventCollected.register(() => {
        calls.push('eventCollected')
      })
      const subscription = lifeCycle.subscribe(LifeCycleEventType.RUM_EVENT_COLLECTED, () => {
        calls.push('RUM_EVENT_COLLECTED')
      })
      registerCleanupTask(() => subscription.unsubscribe())

      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ERROR) })

      expect(calls).toEqual(['eventCollected', 'RUM_EVENT_COLLECTED'])
    })

    it('calls every callback, even after one returns DISCARDED', () => {
      const { lifeCycle, hooks, serverRumEvents } = setupAssemblyTestWithDefaults()
      const eventCollectedSpy = vi.fn()
      hooks.eventCollected.register(() => DISCARDED)
      hooks.eventCollected.register(eventCollectedSpy)

      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ERROR) })

      expect(eventCollectedSpy).toHaveBeenCalledTimes(1)
      expect(serverRumEvents.length).toBe(1)
    })

    it('is not triggered for events dismissed by beforeSend', () => {
      const { lifeCycle, hooks } = setupAssemblyTestWithDefaults({
        partialConfiguration: { beforeSend: () => false },
      })
      const eventCollectedSpy = vi.fn()
      hooks.eventCollected.register(eventCollectedSpy)

      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ERROR) })

      expect(eventCollectedSpy).not.toHaveBeenCalled()
    })

    it('is not triggered for events over the rate limit', () => {
      const { lifeCycle, hooks } = setupAssemblyTestWithDefaults({ eventRateLimit: 1 })
      const eventCollectedSpy = vi.fn()
      hooks.eventCollected.register(eventCollectedSpy)

      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ERROR) })
      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ERROR) })

      expect(eventCollectedSpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('event generation condition', () => {
    it('when tracked, it should generate event', () => {
      const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults()
      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.VIEW),
      })
      expect(serverRumEvents.length).toBe(1)
    })

    it('when not tracked, it should not generate event', () => {
      const sessionManager = createSessionManagerMock().setNotTracked()
      const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({ sessionManager })

      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.VIEW),
      })
      expect(serverRumEvents.length).toBe(0)
    })

    it('should get session state from event start', () => {
      const sessionManager = createSessionManagerMock()
      vi.spyOn(sessionManager, 'findTrackedSession')
      const { lifeCycle } = setupAssemblyTestWithDefaults({ sessionManager })

      notifyRawRumEvent(lifeCycle, {
        rawRumEvent: createRawRumEvent(RumEventType.ACTION),
        startClocks: relativeToClocks(123 as RelativeTime),
      })

      expect(sessionManager.findTrackedSession).toHaveBeenCalledWith(123 as RelativeTime)
    })
  })
  ;[
    {
      eventType: RumEventType.ERROR,
      message: 'Reached max number of errors by minute: 1',
    },
    {
      eventType: RumEventType.ACTION,
      message: 'Reached max number of actions by minute: 1',
    },
    {
      eventType: RumEventType.VITAL,
      message: 'Reached max number of vitals by minute: 1',
    },
  ].forEach(({ eventType, message }) => {
    describe(`${eventType} events limitation`, () => {
      it(`stops sending ${eventType} events when reaching the limit`, () => {
        const { lifeCycle, serverRumEvents, reportErrorSpy } = setupAssemblyTestWithDefaults({
          eventRateLimit: 1,
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(eventType, { date: 100 as TimeStamp }),
        })
        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(eventType, { date: 200 as TimeStamp }),
        })

        expect(serverRumEvents.length).toBe(1)
        expect(serverRumEvents[0].date).toBe(100)
        expect(reportErrorSpy).toHaveBeenCalledWith(message)
      })

      it(`does not take discarded ${eventType} events into account`, () => {
        const { lifeCycle, serverRumEvents, reportErrorSpy } = setupAssemblyTestWithDefaults({
          partialConfiguration: {
            beforeSend: (event) => {
              if (event.type === eventType && event.date === 100) {
                return false
              }
            },
          },
          eventRateLimit: 1,
        })

        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(eventType, { date: 100 as TimeStamp }),
        })
        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(eventType, { date: 100 as TimeStamp }),
        })
        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(eventType, { date: 100 as TimeStamp }),
        })
        notifyRawRumEvent(lifeCycle, {
          rawRumEvent: createRawRumEvent(eventType, { date: 200 as TimeStamp }),
        })
        expect(serverRumEvents.length).toBe(1)
        expect(serverRumEvents[0].date).toBe(200)
        expect(reportErrorSpy).not.toHaveBeenCalled()
      })

      describe('when clock ticks with one minute', () => {
        let clock: Clock
        beforeEach(() => {
          clock = mockClock()
        })

        it(`allows to send new ${eventType} events after a minute`, () => {
          const { lifeCycle, serverRumEvents } = setupAssemblyTestWithDefaults({
            eventRateLimit: 1,
          })

          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(eventType, { date: 100 as TimeStamp }),
          })
          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(eventType, { date: 200 as TimeStamp }),
          })
          clock.tick(ONE_MINUTE)
          notifyRawRumEvent(lifeCycle, {
            rawRumEvent: createRawRumEvent(eventType, { date: 300 as TimeStamp }),
          })

          expect(serverRumEvents.length).toBe(2)
          expect(serverRumEvents[0].date).toBe(100)
          expect(serverRumEvents[1].date).toBe(300)
        })
      })
    })
  })

  describe('RAW_RUM_EVENT_ASSEMBLED and RAW_RUM_EVENT_DISCARDED notifications', () => {
    it('notifies RAW_RUM_EVENT_ASSEMBLED when an event is kept', () => {
      const { lifeCycle } = setupAssemblyTestWithDefaults()
      const assembled = vi.fn()
      const discarded = vi.fn()
      lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, assembled)
      lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_DISCARDED, discarded)

      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ACTION) })

      expect(assembled).toHaveBeenCalledTimes(1)
      expect(discarded).not.toHaveBeenCalled()
    })

    it('notifies RAW_RUM_EVENT_DISCARDED when beforeSend returns false', () => {
      const { lifeCycle } = setupAssemblyTestWithDefaults({
        partialConfiguration: { beforeSend: () => false },
      })
      const assembled = vi.fn()
      const discarded = vi.fn()
      lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, assembled)
      lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_DISCARDED, discarded)

      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ACTION) })

      expect(assembled).not.toHaveBeenCalled()
      expect(discarded).toHaveBeenCalledTimes(1)
    })

    it('notifies RAW_RUM_EVENT_DISCARDED when an event is rate limited', () => {
      const { lifeCycle } = setupAssemblyTestWithDefaults({ eventRateLimit: 1 })
      const assembled = vi.fn()
      const discarded = vi.fn()
      lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, assembled)
      lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_DISCARDED, discarded)

      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ACTION) })
      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ACTION) })

      expect(assembled).toHaveBeenCalledTimes(1)
      expect(discarded).toHaveBeenCalledTimes(1)
    })

    it('notifies RAW_RUM_EVENT_DISCARDED when assembleEventDefaults or assembleEvent discards the event', () => {
      const { lifeCycle, hooks } = setupAssemblyTestWithDefaults({ findView: () => undefined })
      const assembled = vi.fn()
      const discarded = vi.fn()
      lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_ASSEMBLED, assembled)
      lifeCycle.subscribe(LifeCycleEventType.RAW_RUM_EVENT_DISCARDED, discarded)

      notifyRawRumEvent(lifeCycle, { rawRumEvent: createRawRumEvent(RumEventType.ACTION) })
      expect(discarded).toHaveBeenCalledTimes(1)

      const { lifeCycle: lifeCycle2, hooks: hooks2 } = setupAssemblyTestWithDefaults()
      const discarded2 = vi.fn()
      hooks2.assembleEvent.register(() => DISCARDED)
      lifeCycle2.subscribe(LifeCycleEventType.RAW_RUM_EVENT_DISCARDED, discarded2)

      notifyRawRumEvent(lifeCycle2, { rawRumEvent: createRawRumEvent(RumEventType.ACTION) })
      expect(discarded2).toHaveBeenCalledTimes(1)
      expect(assembled).not.toHaveBeenCalled()
      expect(hooks).toBeDefined()
    })
  })
})

function notifyRawRumEvent<E extends RawRumEvent>(
  lifeCycle: LifeCycle,
  partialData: Omit<RawRumEventCollectedData<E>, 'startClocks' | 'domainContext'> &
    Partial<Pick<RawRumEventCollectedData<E>, 'startClocks' | 'domainContext'>>
) {
  const fullData = {
    startClocks: relativeToClocks(0 as RelativeTime),
    domainContext: {} as RumEventDomainContext,
    ...partialData,
  }
  lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, fullData)
}

interface AssemblyTestParams {
  partialConfiguration?: Partial<RumConfiguration>
  sessionManager?: SessionManager
  ciVisibilityContext?: Record<string, string>
  findView?: ViewHistory['findView']
  eventRateLimit?: number
}

function setupAssemblyTestWithDefaults({
  partialConfiguration,
  sessionManager,
  findView = () => ({ id: '7890', name: 'view name', startClocks: {} as ClocksState, sessionIsActive: false }),
  eventRateLimit,
}: AssemblyTestParams = {}) {
  const lifeCycle = new LifeCycle()
  const hooks = createHooks()
  const reportErrorSpy = vi.fn()
  const rumSessionManager = sessionManager ?? createSessionManagerMock().setId('1234')
  const serverRumEvents: RumEvent[] = []
  const subscription = lifeCycle.subscribe(LifeCycleEventType.RUM_EVENT_COLLECTED, (serverRumEvent) => {
    serverRumEvents.push(serverRumEvent)
  })
  const recorderApi = noopRecorderApi
  const viewHistory = { ...mockViewHistory(), findView: () => findView() }
  const configuration = mockRumConfiguration(partialConfiguration)
  startGlobalContext(hooks.assembleEventDefaults, configuration, 'rum', true)
  startSessionContext(hooks.assembleEventDefaults, configuration, rumSessionManager, recorderApi, viewHistory)
  startRumAssembly(configuration, lifeCycle, hooks, reportErrorSpy, eventRateLimit)

  registerCleanupTask(() => {
    subscription.unsubscribe()
  })

  return { lifeCycle, hooks, reportErrorSpy, serverRumEvents, recorderApi }
}
