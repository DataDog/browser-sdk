import type { ErrorInfo } from 'react'
import type { Context } from '@datadog/js-core/util'
import { timeStampNow } from '@datadog/js-core/time'
import { callMonitored } from '@datadog/js-core/monitor'
import { createHandlingStack } from '@datadog/browser-core'
import { onRumInit } from '../reactPlugin'

/**
 * Add a React error to the RUM session.
 *
 * @category Error
 * @example
 * ```ts
 * import { createRoot } from 'react-dom/client'
 * import { datadogRum } from '@datadog/browser-rum'
 * import { addReactError } from '@datadog/browser-rum-react'
 *
 * const container = document.getElementById('root')
 * const root = createRoot(container, {
 *   onUncaughtError: (error, errorInfo) => {
 *     // Report uncaught errors to Datadog
 *     addReactError(error, errorInfo)
 *   }
 * })
 * // ...
 * ```
 */
export function addReactError(error: unknown, info: ErrorInfo) {
  const handlingStack = createHandlingStack('react error')
  const startTime = timeStampNow()
  onRumInit((_, publicApi) => {
    callMonitored(() => {
      publicApi.addError(
        error,
        {
          ...(typeof error === 'object' && error !== null ? (error as { dd_context?: Context }).dd_context : undefined),
          framework: 'react',
        },
        { handlingStack, componentStack: info.componentStack ?? undefined, startTime }
      )
    })
  })
}
