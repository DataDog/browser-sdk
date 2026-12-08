import type { ResourceType } from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import { elapsed, toServerDuration, clocksNow } from '@datadog/js-core/time'
import { ErrorHandling, ErrorSource, ResourceType as ResourceTypeEnum } from '@datadog/browser-core'
import type { RawRumResourceEvent } from '../../rawRumEvent.types'
import { RumEventType } from '../../rawRumEvent.types'
import type { LifeCycle } from '../lifeCycle'
import { LifeCycleEventType } from '../lifeCycle'
import type { EventTracker, StoppedEvent } from '../eventTracker'
import type { ErrorOptions, RumError } from '../error/error.types'
import { sanitizeIfLongDataUrl } from './resourceUtils'

interface ResourceOptionsBase {
  /**
   * Resource context
   */
  context?: Context

  /**
   * Resource key
   */
  resourceKey?: string

  /**
   * [Internal option] APM trace info of the resource
   *
   * @internal
   */
  tracing?: {
    traceId: string
    spanId: string
    rulePsr?: number
  }
}

export interface ResourceOptions extends ResourceOptionsBase {
  /**
   * Resource type
   *
   * @default 'other'
   */
  type?: ResourceType

  /**
   * HTTP method
   */
  method?: string
}

export interface ResourceStopOptions extends ResourceOptionsBase {
  /**
   * Resource type
   */
  type?: ResourceType

  /**
   * HTTP status code
   */
  statusCode?: number

  /**
   * Resource size in bytes
   */
  size?: number
}

export interface ResourceErrorOptions extends Omit<ErrorOptions, 'source'> {
  /**
   * Key used when starting the resource. Defaults to its URL.
   */
  resourceKey?: string

  /**
   * HTTP status code, or 0 when no response was received.
   */
  statusCode?: number

  /**
   * [Internal option] APM trace info of the resource
   *
   * @internal
   */
  tracing?: ResourceOptions['tracing']
}

export interface ManualResourceData extends ResourceOptionsBase {
  url: string
  type?: ResourceType
  method?: string
}

export function trackManualResources(lifeCycle: LifeCycle, resourceTracker: EventTracker<ManualResourceData>) {
  function startManualResource(url: string, options: ResourceOptions = {}, startClocks = clocksNow()) {
    const lookupKey = options.resourceKey ?? url

    resourceTracker.start(lookupKey, startClocks, {
      url,
      ...options,
    })
  }

  function stopManualResource(url: string, options: ResourceStopOptions = {}, stopClocks = clocksNow()) {
    const lookupKey = options.resourceKey ?? url

    const stopped = resourceTracker.stop(lookupKey, stopClocks, {
      context: options.context,
      tracing: options.tracing,
      type: options.type,
    })

    if (!stopped) {
      return
    }

    emitResource(stopped, options, stopClocks)
  }

  function stopManualResourceWithError(
    url: string,
    message: string,
    options: ResourceErrorOptions = {},
    stopClocks = clocksNow()
  ) {
    const stopped = resourceTracker.stop(options.resourceKey ?? url, stopClocks, {
      context: options.context,
      tracing: options.tracing,
    })

    if (!stopped) {
      return
    }

    const statusCode = options.statusCode ?? 0
    const resource = getErrorResource(stopped, statusCode)
    // A cross-platform capture clock can precede the observed JS start call.
    // Keep that capture time on the error without emitting a negative duration.
    const resourceStopClocks = stopClocks.relative < stopped.startClocks.relative ? stopped.startClocks : stopClocks
    emitResource({ ...stopped, method: resource?.method }, { statusCode }, resourceStopClocks)

    const error: RumError = {
      message,
      type: options.type,
      stack: options.stack,
      source: ErrorSource.NETWORK,
      fingerprint: options.fingerprint,
      sourceType: options.sourceType,
      wasmModules: options.wasmModules,
      handling: ErrorHandling.HANDLED,
      startClocks: stopClocks,
      context: stopped.context,
      resource,
    }

    lifeCycle.notify(LifeCycleEventType.RAW_ERROR_COLLECTED, { error })
  }

  function emitResource(
    stopped: StoppedEvent<ManualResourceData>,
    options: Pick<ResourceStopOptions, 'statusCode' | 'size'>,
    stopClocks: ReturnType<typeof clocksNow>
  ) {
    const duration = elapsed(stopped.startClocks.relative, stopClocks.relative)

    const { tracing } = stopped

    const rawRumEvent: RawRumResourceEvent = {
      date: stopped.startClocks.timeStamp,
      type: RumEventType.RESOURCE,
      resource: {
        id: stopped.id,
        type: stopped.type || ResourceTypeEnum.OTHER,
        url: sanitizeIfLongDataUrl(stopped.url),
        duration: toServerDuration(duration),
        method: stopped.method,
        status_code: options.statusCode,
        size: options.size,
      },
      _dd: {
        trace_id: tracing?.traceId,
        span_id: tracing?.spanId,
        rule_psr: tracing?.rulePsr,
      },
      context: stopped.context,
    }

    lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, {
      rawRumEvent,
      startClocks: stopped.startClocks,
      duration,
      domainContext: { isManual: true },
    })
  }

  return {
    startResource: startManualResource,
    stopResource: stopManualResource,
    stopResourceWithError: stopManualResourceWithError,
  }
}

function getErrorResource(resource: ManualResourceData, statusCode: number): RumError['resource'] {
  // The error resource schema requires a known HTTP method. Do not invent one for
  // resources that were started without a method, or with a non-HTTP method.
  const method = typeof resource.method === 'string' ? resource.method.toUpperCase() : undefined
  switch (method) {
    case 'POST':
    case 'GET':
    case 'HEAD':
    case 'PUT':
    case 'DELETE':
    case 'PATCH':
    case 'TRACE':
    case 'OPTIONS':
    case 'CONNECT':
      return {
        method,
        url: sanitizeIfLongDataUrl(resource.url),
        statusCode,
      }
    default:
      return undefined
  }
}
