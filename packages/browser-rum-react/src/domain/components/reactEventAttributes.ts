import type {
  ElementDescription,
  RumActionEventDomainContext,
  RumErrorEventDomainContext,
  RumResourceEventDomainContext,
  RumViewEventDomainContext,
} from '@datadog/browser-rum-core'
import type { Duration, RelativeTime } from '@datadog/js-core/time'
import { addDuration } from '@datadog/js-core/time'
import type { ReactTargetDescription } from './describeReactElement'
import { getReactTargetDescription } from './describeReactElement'
import type { ReactContext } from './reactRuntime'
import { getCurrentReactContext, getErrorReactContext } from './reactRuntime'
import { getCurrentViewName, getViewRouteComponentIds } from './routeComponents'
import type { CommitEntry, InteractionEntry, RenderSummary } from './renderTracking'
import {
  getCommitInteractions,
  getCommitTimeline,
  getInteractionCommitIds,
  getLastCommitId,
  getMountedComponents,
  getRenderSummary,
} from './renderTracking'
import type { InstancePath } from './componentInstances'
import { getInstancePath } from './componentInstances'
import { getErrorExplicitComponentId, isExplicitContext } from './explicitContext'

/**
 * How a resource or an error was attributed to a component (spec §3.4):
 * - `error_tag`: the error propagated out of the component's code (exact);
 * - `captured`: it started while the component's code was running (exact);
 * - `async`: it started after an await in an async function the component's code called (exact,
 * with the build plugins' `asyncContext`);
 * - `explicit`: it started synchronously inside `runInComponentContext` (exact);
 * - `action_window`: it started during a click on the component (probable, or weak when clicks
 * on several components were in progress);
 * - `view_load`: a fetch or XHR with none of the above started while its view was loading: the
 * view's route component chain (probable).
 */
export type AttributionMethod = 'error_tag' | 'captured' | 'async' | 'explicit' | 'action_window' | 'view_load'

type ContextMethod = 'error_tag' | 'captured' | 'explicit'

// What the request start hook records, in the resource's `requestStartContext`.
export interface ReactRequestStartContext {
  // The component context running when the request started.
  react?: ReactContext
  reactMethod?: 'captured' | 'explicit'
  reactPath?: InstancePath
  reactCommit?: number
  // Without a component context: the view whose loading was being measured.
  reactLoadingView?: string
}

export interface ReactAttribution {
  // Component IDs root first, ending with the attributed component: the path of its mounted
  // instance when found, the clicked component's path for `action_window`.
  c: string[]
  // Set when the component is mounted under several paths (`c` is the first instance's).
  pa?: 1
  // Set when the path was cut at its maximum length.
  x?: true
  // The commit whose render the running code comes from (`i` of a view's commit), when the page
  // load is sampled for renders.
  k?: number
  // Custom hook the code was created in.
  hk?: string
  m: AttributionMethod
  q: 'exact' | 'probable' | 'weak'
}

// The INP target's path, and `k` the commits of the INP interaction when the page load is sampled
// for renders.
export interface ReactInpAttributes extends Partial<ReactTargetDescription> {
  k?: number[]
}

// Wire format, under `_dd.react`. Only component IDs leave the browser: the backend resolves
// them to names against the build's catalogue.
export interface ReactEventAttributes {
  // Click action target.
  t?: ReactTargetDescription
  // View: route component chain, outer layout first, and the vitals' target paths.
  route?: string[]
  lcp?: ReactTargetDescription
  cls?: ReactTargetDescription
  inp?: ReactInpAttributes
  // Resource and error attribution.
  a?: ReactAttribution
  // View and action: renders of the commits during the event (sampled page loads only).
  r?: RenderSummary
  // View: its commits, and how many were left out past the cap.
  cm?: CommitEntry[]
  cmd?: number
  // View: its commits grouped by interaction, and how many interactions were left out.
  ix?: InteractionEntry[]
  ixd?: number
  // View, final update only: the components mounted during the view, with the most instances
  // live at once, and how many components were left out.
  seen?: Record<string, number>
  seend?: number
}

export type FindActionTargetDescriptions = (startTime: RelativeTime) => ElementDescription[]

const MIN_ACTION_RENDER_WINDOW = 500
// Commits these events caused for sure aren't a click's, even inside its window.
const NON_CLICK_TRIGGERS = ['keydown', 'input', 'change', 'popstate', 'hashchange']

// Read synchronously when a fetch or XHR starts, while the component is still mounted.
export function getReactRequestStartContext(isViewLoading: (() => boolean) | undefined) {
  const context = getCurrentReactContext()
  if (context) {
    return {
      react: context,
      reactMethod: isExplicitContext(context) ? 'explicit' : 'captured',
      reactPath: getInstancePath(context.c),
      reactCommit: getLastCommitId(context.c),
    } satisfies ReactRequestStartContext
  }
  const viewName = isViewLoading?.() ? getCurrentViewName() : undefined
  if (viewName !== undefined) {
    return { reactLoadingView: viewName } satisfies ReactRequestStartContext
  }
}

export function getReactEventAttributes(
  eventType: string,
  domainContext: unknown,
  startTime: RelativeTime,
  duration: Duration | undefined,
  findActionTargetDescriptions: FindActionTargetDescriptions | undefined,
  viewName?: string,
  isViewActive?: boolean
): ReactEventAttributes | undefined {
  switch (eventType) {
    case 'action': {
      const target = getReactTargetDescription((domainContext as RumActionEventDomainContext).targetDescription)
      // A click's commits can end after the action does: a click action can last a few ms.
      const window = Math.max(duration ?? 0, MIN_ACTION_RENDER_WINDOW) as Duration
      const renders = getRenderSummary(startTime, addDuration(startTime, window), NON_CLICK_TRIGGERS)
      return withDefinedKeys({ t: target, r: renders })
    }
    case 'view': {
      const end = addDuration(startTime, duration ?? (0 as Duration))
      const timeline = getCommitTimeline(startTime, end)
      const interactions = getCommitInteractions(startTime, end)
      // Sent once per view: every update would repeat a set that only grows.
      const mounted = isViewActive === false ? getMountedComponents(startTime, end) : undefined
      return withDefinedKeys({
        ...getViewAttributes(domainContext as RumViewEventDomainContext, viewName),
        r: getRenderSummary(startTime, end),
        cm: timeline?.commits,
        cmd: timeline?.dropped || undefined,
        ix: interactions?.interactions,
        ixd: interactions?.dropped || undefined,
        seen: mounted?.components,
        seend: mounted?.dropped || undefined,
      })
    }
    case 'resource': {
      const start = (domainContext as RumResourceEventDomainContext).requestStartContext as
        ReactRequestStartContext | undefined
      const attribution = start?.react
        ? fromContext(start.react, start.reactMethod ?? 'captured', start.reactPath, start.reactCommit)
        : (fromActionWindow(startTime, findActionTargetDescriptions) ?? fromViewLoad(start?.reactLoadingView))
      return attribution && { a: attribution }
    }
    case 'error': {
      const { error } = domainContext as RumErrorEventDomainContext
      const attribution = getErrorContextAttribution(error) ?? fromActionWindow(startTime, findActionTargetDescriptions)
      return attribution && { a: attribution }
    }
  }
}

function getViewAttributes(
  { targetDescriptions, interactionToNextPaint: inp }: RumViewEventDomainContext,
  viewName: string | undefined
) {
  const attributes: ReactEventAttributes = {}
  const route = getViewRouteComponentIds(viewName)
  if (route) {
    attributes.route = route
  }
  for (const vital of ['lcp', 'cls'] as const) {
    const target = getReactTargetDescription(targetDescriptions?.[vital])
    if (target) {
      attributes[vital] = target
    }
  }
  const inpTarget = getReactTargetDescription(targetDescriptions?.inp)
  const inpCommits = inp && getInteractionCommitIds(inp.startTime, addDuration(inp.startTime, inp.duration))
  if (inpTarget || inpCommits) {
    attributes.inp = { ...inpTarget, ...(inpCommits && { k: inpCommits }) }
  }
  return Object.keys(attributes).length ? attributes : undefined
}

// The innermost context the error propagated out of, else the one running when the error event is
// assembled. An explicit tag is only set when it's the innermost: instrumented code outside it can
// still tag the error.
function getErrorContextAttribution(error: unknown): ReactAttribution | undefined {
  const explicitId = getErrorExplicitComponentId(error)
  if (explicitId) {
    return fromCurrentInstance({ c: explicitId }, 'explicit')
  }
  const tagged = getErrorReactContext(error)
  if (tagged) {
    return fromCurrentInstance(tagged, 'error_tag')
  }
  const current = getCurrentReactContext()
  return current && fromCurrentInstance(current, isExplicitContext(current) ? 'explicit' : 'captured')
}

function fromCurrentInstance(context: ReactContext, method: ContextMethod) {
  return fromContext(context, method, getInstancePath(context.c), getLastCommitId(context.c))
}

// Read at assembly, so a lazy route's component counts once its module has loaded.
function fromViewLoad(viewName: string | undefined): ReactAttribution | undefined {
  const route = getViewRouteComponentIds(viewName)
  return route && { c: route, m: 'view_load', q: 'probable' }
}

function withDefinedKeys(attributes: ReactEventAttributes): ReactEventAttributes | undefined {
  const defined = Object.fromEntries(Object.entries(attributes).filter(([, value]) => value !== undefined))
  return Object.keys(defined).length ? defined : undefined
}

function fromContext(
  context: ReactContext,
  method: ContextMethod,
  path: InstancePath | undefined,
  commitId: number | undefined
): ReactAttribution {
  return {
    c: path ? path.ids : [context.c],
    ...(commitId !== undefined && { k: commitId }),
    ...(path?.ambiguous && { pa: 1 as const }),
    ...(path?.truncated && { x: true as const }),
    ...(context.hk && { hk: context.hk }),
    m: method === 'captured' && context.a ? 'async' : method,
    q: 'exact',
  }
}

// RUM already links events that start during a click action to it (`action.id`): they inherit
// the clicked component's path. Clicks are listed most recent first.
function fromActionWindow(
  startTime: RelativeTime,
  findActionTargetDescriptions: FindActionTargetDescriptions | undefined
): ReactAttribution | undefined {
  const paths = (findActionTargetDescriptions?.(startTime) ?? [])
    .map((description) => getReactTargetDescription(description)?.c)
    .filter((path): path is string[] => !!path)
  if (paths.length === 0) {
    return
  }
  const isAmbiguous = paths.some((path) => path.join() !== paths[0].join())
  return { c: paths[0], m: 'action_window', q: isAmbiguous ? 'weak' : 'probable' }
}
