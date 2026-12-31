import type { ResourceType } from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import { elapsed, toServerDuration, clocksNow } from '@datadog/js-core/time'
import { ResourceType as ResourceTypeEnum } from '@datadog/browser-core'
import type { RawRumResourceEvent } from '../../rawRumEvent.types'
import { RumEventType } from '../../rawRumEvent.types'
import type { LifeCycle } from '../lifeCycle'
import { LifeCycleEventType } from '../lifeCycle'
import type { EventTracker } from '../eventTracker'
import { sanitizeIfLongDataUrl } from './resourceUtils'

interface ResourceOptionsBase {
  /**
   * Resource context
   */
  context?: Context

  /**
   * Resource key
   */
  key?: string

  /**
   * Resource key
   *
   * @deprecated Use {@link ResourceOptionsBase.key} instead.
   */
  // TODO: remove in the next major version (RUM-16921).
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

  /**
   * Include the resource in the page activity until it stops, like a fetch or XHR request.
   *
   * A click action that is in progress when the resource starts lasts until the resource stops, up to 10 seconds, and
   * is not reported as a dead click. To get this, start the resource in the click handler, before any asynchronous
   * step.
   *
   * A view loading time that is being computed when the resource starts includes the resource. If the resource does
   * not stop before that view ends, the SDK computes no loading time for that view.
   *
   * See [How page activity is calculated](https://docs.datadoghq.com/real_user_monitoring/browser/monitoring_page_performance/#how-page-activity-is-calculated) for further information.
   *
   * @default false
   */
  includeInActivity?: boolean
}

export interface ResourceStopOptions extends ResourceOptionsBase {
  /** Error to report alongside the stopped resource. */
  error?: unknown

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

/** Details returned when a manually tracked resource is stopped. */
export interface ResourceStopResult {
  url: string
  method?: string
  statusCode?: number
}

export interface ManualResourceData extends Pick<ResourceOptionsBase, 'context' | 'tracing'> {
  url: string
  type?: ResourceType
  method?: string
}

export function trackManualResources(lifeCycle: LifeCycle, resourceTracker: EventTracker<ManualResourceData>) {
  function startManualResource(url: string, options: ResourceOptions = {}, startClocks = clocksNow()) {
    const lookupKey = options.resourceKey ?? url

    const { id } = resourceTracker.start(
      lookupKey,
      startClocks,
      { url, type: options.type, method: options.method, context: options.context, tracing: options.tracing },
      { onEnd: notifyManualResourceEnded }
    )

    lifeCycle.notify(LifeCycleEventType.MANUAL_RESOURCE_STARTED, {
      id,
      includeInActivity: !!options.includeInActivity,
    })
  }

  function notifyManualResourceEnded(id: string) {
    lifeCycle.notify(LifeCycleEventType.MANUAL_RESOURCE_ENDED, { id })
  }

  function stopManualResource(
    url: string,
    options: ResourceStopOptions = {},
    stopClocks = clocksNow()
  ): ResourceStopResult | undefined {
    const lookupKey = options.resourceKey ?? url

    const stopped = resourceTracker.stop(lookupKey, stopClocks, {
      context: options.context,
      tracing: options.tracing,
      type: options.type,
    })

    if (!stopped) {
      return
    }

    const duration = elapsed(stopped.startClocks.relative, stopClocks.relative)

    const { tracing } = stopped

    const sanitizedUrl = sanitizeIfLongDataUrl(stopped.url)
    const rawRumEvent: RawRumResourceEvent = {
      date: stopped.startClocks.timeStamp,
      type: RumEventType.RESOURCE,
      resource: {
        id: stopped.id,
        type: stopped.type || ResourceTypeEnum.OTHER,
        url: sanitizedUrl,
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

    return {
      url: sanitizedUrl,
      method: stopped.method,
      statusCode: options.statusCode,
    }
  }

  return {
    startResource: startManualResource,
    stopResource: stopManualResource,
  }
}
