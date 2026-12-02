import { version as reactVersion } from 'react'
import { isSampled, toIntegrations, toMajorVersionIntegration } from '@datadog/browser-core'
import type { RumPlugin, RumPublicApi, StartRumResult } from '@datadog/browser-rum-core'
import type { ReactProfilingController } from './createReactProfiler'
import { createReactProfiler, DEFAULT_REACT_PROFILER_CONFIGURATION } from './createReactProfiler'
import type { RenderReasonsLevel } from './componentTree'
import { installReactDevtoolsHook, normalizeRenderReasonsLevel, startComponentTreeCollection } from './componentTree'

type ReactRouterType = 'react-router-v6' | 'react-router-v7' | 'react-router-v8' | 'tanstack-router-v1'
type InitSubscriber = (configuration: ReactPluginConfiguration, rumPublicApi: RumPublicApi) => void
type StartSubscriber = (addError: StartRumResult['addError']) => void

let globalPublicApi: RumPublicApi | undefined
let globalConfiguration: ReactPluginConfiguration | undefined
let globalAddError: StartRumResult['addError'] | undefined
let routerType: ReactRouterType | undefined
let globalReactProfiler: ReactProfilingController | undefined
let stopComponentTreeCollection: (() => void) | undefined

const onRumInitSubscribers: InitSubscriber[] = []
const onRumStartSubscribers: StartSubscriber[] = []

/**
 * React plugin configuration.
 *
 * @category Main
 */
export interface ReactPluginConfiguration {
  /**
   * Enable router integration. Make sure to use functions from
   * {@link @datadog/browser-rum-react/react-router! | @datadog/browser-rum-react/react-router} or
   * {@link @datadog/browser-rum-react/tanstack-router! | @datadog/browser-rum-react/tanstack-router}
   * to create the router.
   * ```
   */
  router?: boolean

  /**
   * EXPERIMENTAL: when React profiling runs, also collect per-component render data for the whole
   * React tree through `__REACT_DEVTOOLS_GLOBAL_HOOK__`, not only for `<ReactProfiler>` subtrees.
   *
   * Requires a development or `react-dom/profiling` build of React (standard production builds omit
   * fiber render timings).
   *
   * **Import-order requirement:** `react-dom` checks `window.__REACT_DEVTOOLS_GLOBAL_HOOK__` once
   * when it first evaluates. When no DevTools extension is installed, the hook must exist *before*
   * `react-dom` is evaluated. Because ES module static imports are hoisted, use one of:
   * - Add `import '@datadog/browser-rum-react/devtools-hook'` as the very first import of your
   * application entry file (before `react-dom` / `react-dom/client`).
   * - Call `datadogRum.init({ plugins: [reactPlugin({ collectComponentTree: true })] })` (or
   * `installReactDevtoolsHook()`) in a dedicated bootstrap module imported before `react-dom`.
   * - Inline a fallback `<script>` in `<head>` before the app bundle:
   * `window.__REACT_DEVTOOLS_GLOBAL_HOOK__ ||= { isDisabled: false, supportsFiber: true, renderers: new Map(), inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; }, onCommitFiberRoot() {}, onCommitFiberUnmount() {}, onScheduleFiberRoot() {}, onPostCommitFiberRoot() {}, checkDCE() {}, setStrictMode() {} };`
   *
   * If a hook already exists (such as React DevTools or `react-refresh`), it is preserved and
   * chained without overwriting it.
   */
  collectComponentTree?: boolean

  /**
   * EXPERIMENTAL: collect per-component render reasons explaining why each component re-rendered
   * when `collectComponentTree` is enabled.
   *
   * Levels are cumulative (`'off' < 'basic' < 'props' < 'hooks' <= 'full'`):
   * - `'off'` (default): disabled; adds no extra work and leaves the payload unchanged.
   * - `'basic'`: records `first_mount`, `parent_rendered`, `props_same`, and `context_changed`.
   * - `'props'`: adds `changed_props` (key names only, never values, max 20) when `props_same` is `false`.
   * - `'hooks'`: adds `changed_hooks` (0-based hook indices for stateful hooks, max 20) for function,
   * forwardRef, and memo components, and `changed_state` (top-level state key names, max 20) for class components.
   * - `'full'`: highest available detail (currently equivalent to `'hooks'`).
   *
   * Effective only when `collectComponentTree: true`. Never reads or sends prop, state, or context values.
   */
  renderReasons?: RenderReasonsLevel

  /**
   * EXPERIMENTAL: additional tags appended to `tags_profiler` on React profile events
   * (for example `['dd.hotdog:my-env']`).
   */
  profilerTags?: string[]
}

/**
 * React plugin type.
 *
 * The plugins API is unstable and experimental, and may change without notice. Please don't use this type directly.
 *
 * @internal
 */
export type ReactPlugin = Required<RumPlugin>

/**
 * React plugin constructor.
 *
 * @category Main
 * @example
 * ```ts
 * import { datadogRum } from '@datadog/browser-rum'
 * import { reactPlugin } from '@datadog/browser-rum-react'
 *
 * datadogRum.init({
 *   applicationId: '<DATADOG_APPLICATION_ID>',
 *   clientToken: '<DATADOG_CLIENT_TOKEN>',
 *   site: '<DATADOG_SITE>',
 *   plugins: [reactPlugin()],
 *   // ...
 * })
 * ```
 */
export function reactPlugin(configuration: ReactPluginConfiguration = {}): ReactPlugin {
  return {
    name: 'react',
    onInit({ publicApi, initConfiguration }) {
      globalPublicApi = publicApi
      globalConfiguration = configuration
      for (const subscriber of onRumInitSubscribers) {
        subscriber(globalConfiguration, globalPublicApi)
      }
      if (configuration.router) {
        initConfiguration.trackViewsManually = true
      }
      if (configuration.collectComponentTree) {
        installReactDevtoolsHook()
      }
    },
    onRumStart({ addError, configuration: rumConfiguration, lifeCycle, session, viewHistory, createEncoder }) {
      globalAddError = addError

      if (rumConfiguration && lifeCycle && session && viewHistory && createEncoder) {
        const sessionData = session.findTrackedSession()
        if (sessionData && isSampled(sessionData.id, rumConfiguration.profilingSampleRate)) {
          const renderReasonsLevel = configuration.collectComponentTree
            ? normalizeRenderReasonsLevel(configuration.renderReasons)
            : 'off'
          const profiler = createReactProfiler(rumConfiguration, lifeCycle, session, createEncoder, viewHistory, {
            ...DEFAULT_REACT_PROFILER_CONFIGURATION,
            extraTags: configuration.profilerTags,
            ...(renderReasonsLevel !== 'off' && { renderReasonsLevel }),
          })
          globalReactProfiler = profiler
          profiler.start()
          if (configuration.collectComponentTree) {
            stopComponentTreeCollection = startComponentTreeCollection(
              (commit) => profiler.addComponentTreeCommit(commit),
              { renderReasons: renderReasonsLevel }
            )
          }
        }
      }

      for (const subscriber of onRumStartSubscribers) {
        if (addError) {
          subscriber(addError)
        }
      }
    },
    getConfigurationTelemetry() {
      const reactIntegration = toMajorVersionIntegration('react', reactVersion)
      return {
        router: !!configuration.router,
        integrations: toIntegrations(reactIntegration, configuration.router && routerType),
      }
    },
  } satisfies RumPlugin
}

export function setReactRouterType(type: ReactRouterType) {
  routerType = type
}

export function onRumInit(callback: InitSubscriber) {
  if (globalConfiguration && globalPublicApi) {
    callback(globalConfiguration, globalPublicApi)
  } else {
    onRumInitSubscribers.push(callback)
  }
}

export function onRumStart(callback: StartSubscriber) {
  if (globalAddError) {
    callback(globalAddError)
  } else {
    onRumStartSubscribers.push(callback)
  }
}

export function isReactProfilingRunning() {
  return globalReactProfiler?.isRunning() ?? false
}

export function getRunningReactProfiler(): ReactProfilingController | undefined {
  return globalReactProfiler?.isRunning() ? globalReactProfiler : undefined
}

export function resetReactPlugin() {
  globalPublicApi = undefined
  globalConfiguration = undefined
  globalAddError = undefined
  routerType = undefined
  stopComponentTreeCollection?.()
  stopComponentTreeCollection = undefined
  globalReactProfiler?.stop()
  globalReactProfiler = undefined
  onRumInitSubscribers.length = 0
  onRumStartSubscribers.length = 0
}
