import { timeStampNow } from '@datadog/js-core/time'
import { callMonitored } from '@datadog/js-core/monitor'
import { createHandlingStack } from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import type { ErrorInfo } from 'react'
import { onRumInit } from '../nextjsPlugin'

/**
 * Add a Next.js error to the RUM session.
 *
 * @category Error
 * @example
 * ```ts
 * // app/error.tsx (or app/global-error.tsx)
 * 'use client'
 * import { useEffect } from 'react'
 * import { addNextjsError } from '@datadog/browser-rum-nextjs'
 *
 * export default function Error({ error }: { error: Error & { digest?: string } }) {
 *   useEffect(() => {
 *     addNextjsError(error)
 *   }, [error])
 *   return <div>Something went wrong</div>
 * }
 * ```
 */
export function addNextjsError(error: Error & { digest?: string }, errorInfo?: ErrorInfo) {
  const handlingStack = createHandlingStack('nextjs error')
  const startTime = timeStampNow()
  onRumInit((publicApi) => {
    callMonitored(() => {
      publicApi.addError(
        error,
        {
          ...(error as Error & { dd_context?: Context }).dd_context,
          ...(error.digest && { nextjs: { digest: error.digest } }),
          framework: 'nextjs',
        },
        { handlingStack, componentStack: errorInfo?.componentStack ?? undefined, startTime }
      )
    })
  })
}
