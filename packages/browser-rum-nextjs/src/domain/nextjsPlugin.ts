import { BufferedObservable, buildUrl, globalObject, mockable } from '@datadog/js-core/util'
import type { Subscription } from '@datadog/js-core/util'
import { callMonitored } from '@datadog/js-core/monitor'
import { toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import type { RumPlugin, StartRumResult, ViewOptions } from '@datadog/browser-rum-core'

/**
 * Next.js plugin type.
 *
 * The plugins API is unstable and experimental, and may change without notice. Please don't use this type directly.
 *
 * @internal
 */
export type NextjsPlugin = Pick<Required<RumPlugin>, 'name' | 'onInit' | 'onRumStart' | 'getConfigurationTelemetry'>

type NextjsRouterType = 'app-router' | 'pages-router'
interface NextjsGlobalObject {
  next?: { version?: string }
}
type NextjsErrorPayload = Parameters<NonNullable<StartRumResult['addError']>>[0]

let lastNavigationUrl: string | undefined
let lastStartedAppRouterPathname: string | undefined
let routerType: NextjsRouterType | undefined

// RUM may start late, or never (e.g. if tracking consent is never granted). Until then, buffer plain
// data rather than callbacks, which would retain the scope they were created in (error info...),
// and cap the buffers like the core SDK pre-start buffer.
const BUFFER_LIMIT = 500

let views: BufferedObservable<ViewOptions> | undefined
let errors: BufferedObservable<NextjsErrorPayload> | undefined
// onInit may run several times (e.g. init retried after an invalid configuration): keep a single view subscriber
let viewSubscription: Subscription | undefined

function getViews() {
  return (views ??= new BufferedObservable(BUFFER_LIMIT))
}

function getErrors() {
  return (errors ??= new BufferedObservable(BUFFER_LIMIT))
}

/**
 * Next.js plugin constructor.
 *
 * @category Main
 * @example
 * ```ts
 * // instrumentation-client.js
 * import { datadogRum } from '@datadog/browser-rum'
 * import { nextjsPlugin, onRouterTransitionStart } from '@datadog/browser-rum-nextjs'
 *
 * // Only needed for the App Router, so Next.js can call it on client-side navigations
 * export { onRouterTransitionStart }
 *
 * datadogRum.init({
 *   applicationId: '<DATADOG_APPLICATION_ID>',
 *   clientToken: '<DATADOG_CLIENT_TOKEN>',
 *   site: '<DATADOG_SITE>',
 *   plugins: [nextjsPlugin()],
 *   // ...
 * })
 * ```
 */
export function nextjsPlugin(): NextjsPlugin {
  return {
    name: 'nextjs',
    onInit({ publicApi, initConfiguration }) {
      viewSubscription?.unsubscribe()
      viewSubscription = getViews().subscribe((view) => publicApi.startView(view))
      getViews().unbuffer()
      initConfiguration.trackViewsManually = true
      routerType = mockable(detectNextjsRouterType)()
    },
    onRumStart({ addError }) {
      if (addError) {
        getErrors().subscribe((error) => callMonitored(() => addError(error)))
        getErrors().unbuffer()
      }
    },
    getConfigurationTelemetry() {
      const nextjsVersion = (globalObject as NextjsGlobalObject).next?.version
      return {
        router: true,
        integrations: toIntegrations(nextjsVersion && toMajorVersionIntegration('nextjs', nextjsVersion), routerType),
      }
    },
  } satisfies RumPlugin
}

// The App Router doesn't hydrate from a `__NEXT_DATA__` payload (it streams RSC data instead),
// so its absence is used as a best-effort signal that the app router is in use.
function detectNextjsRouterType(): NextjsRouterType {
  return document.getElementById('__NEXT_DATA__') ? 'pages-router' : 'app-router'
}

export function startAppRouterView(pathname: string, viewName: string) {
  if (pathname === lastStartedAppRouterPathname) {
    return
  }

  // Keep the guard outside React so discarded mount renders do not reset it.
  lastStartedAppRouterPathname = pathname
  startNextjsView(viewName)
}

export function startNextjsView(viewName: string) {
  // Use the URL captured by onRouterTransitionStart if available, since React renders before pushState updates window.location
  const url = lastNavigationUrl ? buildUrl(lastNavigationUrl, window.location.origin).href : undefined
  lastNavigationUrl = undefined
  getViews().notify({ name: viewName, url })
}

/**
 * Notifies the plugin that an App Router navigation has started, so the target URL can be
 * captured before React renders and `window.location` updates.
 *
 * Must be re-exported from the user's `instrumentation-client.js` so Next.js can call it on
 * client-side navigations. Only needed for the App Router; the Pages Router doesn't use it.
 *
 * @category Main
 * @example
 * ```ts
 * // instrumentation-client.js
 * import { onRouterTransitionStart } from '@datadog/browser-rum-nextjs'
 *
 * export { onRouterTransitionStart }
 * ```
 */
export function onRouterTransitionStart(url: string) {
  lastNavigationUrl = url
}

export function addNextjsErrorWhenReady(error: NextjsErrorPayload) {
  getErrors().notify(error)
}

export function resetNextjsPlugin() {
  viewSubscription?.unsubscribe()
  viewSubscription = undefined
  views = undefined
  errors = undefined
  lastNavigationUrl = undefined
  lastStartedAppRouterPathname = undefined
  routerType = undefined
}
