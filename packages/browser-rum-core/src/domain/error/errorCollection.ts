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
import { trackReportError } from './trackReportError'
import type { ErrorDetails, RumError } from './error.types'

export interface ProvidedError {
  startClocks: ClocksState
  error: unknown
  context?: Context
  handlingStack: string
  componentStack?: string
}

export interface ProvidedErrorWithStacktrace extends ErrorDetails {
  message: string
  startClocks: ClocksState
  context?: Context
  handlingStack?: string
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
    addError: ({ error, handlingStack, componentStack, startClocks, context }: ProvidedError) => {
      const rawError = computeRawError({
        originalError: error,
        handlingStack,
        componentStack,
        startClocks,
        nonErrorPrefix: NonErrorPrefix.PROVIDED,
        source: ErrorSource.CUSTOM,
        handling: ErrorHandling.HANDLED,
      })
      rawError.context = combine(rawError.context, context)

      lifeCycle.notify(LifeCycleEventType.RAW_ERROR_COLLECTED, { error: rawError })
    },
    addErrorWithStacktrace: ({
      message,
      type,
      stack,
      source = ErrorSource.CUSTOM,
      fingerprint,
      sourceType,
      wasmModules,
      startClocks,
      context,
      handlingStack,
    }: ProvidedErrorWithStacktrace) => {
      lifeCycle.notify(LifeCycleEventType.RAW_ERROR_COLLECTED, {
        error: {
          message,
          type,
          stack,
          source,
          fingerprint,
          sourceType,
          wasmModules,
          startClocks,
          context,
          handlingStack,
          handling: ErrorHandling.HANDLED,
        },
      })
    },
  }
}

function processError(error: RumError): RawRumEventCollectedData<RawRumErrorEvent> {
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
      source_type: error.sourceType ?? 'browser',
      ...(error.wasmModules && {
        wasm_modules: error.wasmModules.map(({ url, buildId, debugInfoType }) => ({
          url,
          build_id: buildId,
          debug_info_type: debugInfoType,
        })),
      }),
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
