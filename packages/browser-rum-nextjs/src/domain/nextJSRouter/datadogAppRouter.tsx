'use client'

import { usePathname, useParams } from 'next/navigation'
import { mockable } from '@datadog/js-core/util'
import { startAppRouterView } from '../nextjsPlugin'
import { computeViewNameFromParams } from './computeViewNameFromParams'

/**
 * Component tracking App Router navigations as RUM views. Render it once, in your root layout.
 *
 * @category Main
 * @example
 * ```tsx
 * // app/layout.tsx
 * import { DatadogAppRouter } from '@datadog/browser-rum-nextjs'
 *
 * export default function RootLayout({ children }: { children: React.ReactNode }) {
 *   return (
 *     <html lang="en">
 *       <body>
 *         <DatadogAppRouter />
 *         {children}
 *       </body>
 *     </html>
 *   )
 * }
 * ```
 */
export function DatadogAppRouter() {
  const pathname = mockable(usePathname)()
  const params = mockable(useParams)()

  startAppRouterView(pathname, computeViewNameFromParams(pathname, params))

  return null
}
