import type { ClocksState } from '@datadog/js-core/time'
import { ConsoleApiName, combine, Observable, generateUUID } from '@datadog/js-core/util'
import type { RawError, BufferedData } from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import { BufferedDataType, ErrorSource, computeRawError, ErrorHandling, NonErrorPrefix } from '@datadog/browser-core'
import type { RawRumErrorEvent } from '../../rawRumEvent.types'
import { RumEventType } from '../../rawRumEvent.types'
import type { LifeCycle, RawRumEventCollectedData } from '../lifeCycle'
import { LifeCycleEventType } from '../lifeCycle'
import type { RumErrorEventDomainContext } from '../../domainContext.types'
import type { ResourceStopResult } from '../resource/trackManualResources'
import { sanitizeIfLongDataUrl } from '../resource/resourceUtils'
import { trackReportError } from './trackReportError'

export interface ErrorOptions {
  /** Component hierarchy associated with the error. */
  componentStack?: string
  /**
   * Stack captured where an integration handled the error.
   *
   * @internal
   */
  handlingStack?: string
  /**
   * Error capture time as an epoch timestamp in milliseconds. Defaults to the API call time.
   *
   * @internal
   */
  startTime?: number
}

export interface ProvidedError extends Omit<ErrorOptions, 'startTime'> {
  startClocks: ClocksState
  error: unknown
  context?: Context
  resource?: ResourceStopResult
}

export function startErrorCollection(lifeCycle: LifeCycle, bufferedDataObservable: Observable<BufferedData>) {
  const errorObservable = new Observable<RawError>()

  bufferedDataObservable.subscribe(({ data, type }) => {
    if (type === BufferedDataType.RUNTIME_ERROR) {
      errorObservable.notify(data)
    } else if (type === BufferedDataType.CONSOLE && data.api === ConsoleApiName.error) {
      errorObservable.notify(data.error)
    }
  })

  trackReportError(errorObservable)

  errorObservable.subscribe((error) => lifeCycle.notify(LifeCycleEventType.RAW_ERROR_COLLECTED, { error }))

  return doStartErrorCollection(lifeCycle)
}

export function doStartErrorCollection(lifeCycle: LifeCycle) {
  lifeCycle.subscribe(LifeCycleEventType.RAW_ERROR_COLLECTED, ({ error }) => {
    lifeCycle.notify(LifeCycleEventType.RAW_RUM_EVENT_COLLECTED, processError(error))
  })

  return {
    addError: ({ error, handlingStack, componentStack, startClocks, context, resource }: ProvidedError) => {
      const rawError = computeRawError({
        originalError: error,
        handlingStack,
        componentStack,
        startClocks,
        nonErrorPrefix: NonErrorPrefix.PROVIDED,
        source: resource ? ErrorSource.NETWORK : ErrorSource.CUSTOM,
        handling: ErrorHandling.HANDLED,
      })
      rawError.context = combine(rawError.context, context)
      rawError.resource = resource && getErrorResource(resource)

      lifeCycle.notify(LifeCycleEventType.RAW_ERROR_COLLECTED, { error: rawError })
    },
  }
}

function processError(error: RawError): RawRumEventCollectedData<RawRumErrorEvent> {
  const rawRumEvent: RawRumErrorEvent = {
    date: error.startClocks.timeStamp,
    error: {
      id: generateUUID(),
      message: error.message,
      source: error.source,
      stack: error.stack,
      handling_stack: error.handlingStack,
      component_stack: error.componentStack,
      type: error.type,
      handling: error.handling,
      causes: error.causes,
      source_type: 'browser',
      resource: error.resource
        ? {
            method: error.resource.method,
            url: error.resource.url,
            status_code: error.resource.statusCode,
          }
        : undefined,
      fingerprint: error.fingerprint,
      csp: error.csp,
    },
    _dd: { debug_ids: error.debugIds },
    type: RumEventType.ERROR,
    context: error.context,
  }

  const domainContext: RumErrorEventDomainContext = {
    error: error.originalError,
    handlingStack: error.handlingStack,
  }

  return { rawRumEvent, startClocks: error.startClocks, domainContext }
}

function getErrorResource(resource: ResourceStopResult): RawError['resource'] {
  return {
    method: resource.method,
    url: sanitizeIfLongDataUrl(resource.url),
    statusCode: resource.statusCode ?? 0,
  }
}
