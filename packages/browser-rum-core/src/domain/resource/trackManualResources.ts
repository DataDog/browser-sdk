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
   * Count the resource as page activity until it stops, like a fetch or XHR request.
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
  countAsPageActivity?: boolean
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
      options.countAsPageActivity ? { onEnd: notifyActivityEnded } : undefined
    )

    if (options.countAsPageActivity) {
      lifeCycle.notify(LifeCycleEventType.MANUAL_RESOURCE_ACTIVITY_STARTED, { id })
    }
  }

  function notifyActivityEnded(id: string) {
    lifeCycle.notify(LifeCycleEventType.MANUAL_RESOURCE_ACTIVITY_ENDED, { id })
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
  }
}
