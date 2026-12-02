import type { ClocksState } from '@datadog/js-core/time'
import { clockDrift } from '@datadog/js-core/time'
import { buildTag, buildTags, sanitizeTag } from '@datadog/browser-core'
import type { RumConfiguration } from '@datadog/browser-rum-core'
import type { ReactProfileEvent } from '../types/reactProfiling'
import type { ComponentTreeCommit, ComponentTreeRenderReason } from './componentTree'

/**
 * Isolated metadata contract for React profile `event.json` payloads.
 * Mirrors `buildProfileEvent.ts` in `@datadog/browser-rum` and keeps backend-contract
 * fields in one place so they can be updated cleanly if the contract evolves.
 */
export const REACT_PROFILE_EVENT_CONTRACT = {
  attachmentName: 'react-profiling.json',
  family: 'chrome',
  runtime: 'chrome',
  format: 'json',
  version: 4,
  defaultTags: ['language:javascript', 'runtime:chrome', 'family:chrome', 'host:browser'],
} as const

export interface ReactProfileViewEntry {
  id: string
  name: string
}

export interface ReactProfileEventInput {
  startClocks: ClocksState
  endClocks: ClocksState
  sessionId: string | undefined
  views: ReactProfileViewEntry[]
  profileWindowId: string
  extraTags?: string[]
}

export interface SerializedComponentTreeRenderReason {
  first_mount?: true
  parent_rendered?: boolean
  props_same?: boolean
  context_changed?: boolean
  changed_props?: string[]
  changed_hooks?: number[]
  changed_state?: string[]
}

export interface SerializedComponentTreeRender {
  id: number
  parent_id: number
  component: string
  tag: string
  phase: 'mount' | 'update'
  start_time?: number
  duration: number
  /** Inclusive `duration` minus the durations of direct separately recorded child components in the same commit. */
  self_duration: number
  base_duration: number
  reason?: SerializedComponentTreeRenderReason
}

export interface SerializedComponentTreeCommit {
  start_time: number
  end_time: number
  commit_time: number
  timestamp: string
  duration: number
  reasons_truncated?: true
  renders: SerializedComponentTreeRender[]
}

export function buildReactProfileEvent(
  { startClocks, endClocks, sessionId, views, profileWindowId, extraTags }: ReactProfileEventInput,
  configuration: RumConfiguration
): ReactProfileEvent {
  const viewAttributes = extractViewAttributes(views)
  const profileEventTags = buildReactProfileEventTags(configuration, viewAttributes, extraTags)

  return {
    application: { id: configuration.applicationId },
    ...(sessionId && { session: { id: sessionId } }),
    ...(viewAttributes && { view: viewAttributes }),
    profile_window_id: profileWindowId,
    attachments: [REACT_PROFILE_EVENT_CONTRACT.attachmentName],
    start: new Date(startClocks.timeStamp).toISOString(),
    end: new Date(endClocks.timeStamp).toISOString(),
    family: REACT_PROFILE_EVENT_CONTRACT.family,
    runtime: REACT_PROFILE_EVENT_CONTRACT.runtime,
    format: REACT_PROFILE_EVENT_CONTRACT.format,
    version: REACT_PROFILE_EVENT_CONTRACT.version,
    tags_profiler: profileEventTags.join(','),
    _dd: {
      clock_drift: clockDrift(),
    },
  }
}

export function serializeComponentTreeCommits(commits: ComponentTreeCommit[]): SerializedComponentTreeCommit[] {
  return commits.map((commit) => ({
    start_time: commit.startTime,
    end_time: commit.endTime,
    commit_time: commit.commitTime,
    timestamp: commit.timestamp,
    duration: commit.duration,
    ...(commit.reasonsTruncated && { reasons_truncated: true as const }),
    renders: commit.renders.map((render) => ({
      id: render.id,
      parent_id: render.parentId,
      component: render.component,
      tag: render.tag,
      phase: render.phase,
      ...(render.startTime !== undefined && { start_time: render.startTime }),
      duration: render.duration,
      self_duration: render.selfDuration,
      base_duration: render.baseDuration,
      ...(render.reason !== undefined && { reason: serializeRenderReason(render.reason) }),
    })),
  }))
}

function serializeRenderReason(reason: ComponentTreeRenderReason): SerializedComponentTreeRenderReason {
  return {
    ...(reason.firstMount && { first_mount: true as const }),
    ...(reason.parentRendered !== undefined && { parent_rendered: reason.parentRendered }),
    ...(reason.propsSame !== undefined && { props_same: reason.propsSame }),
    ...(reason.contextChanged !== undefined && { context_changed: reason.contextChanged }),
    ...(reason.changedProps !== undefined && { changed_props: reason.changedProps }),
    ...(reason.changedHooks !== undefined && { changed_hooks: reason.changedHooks }),
    ...(reason.changedState !== undefined && { changed_state: reason.changedState }),
  }
}

function extractViewAttributes(views: ReactProfileViewEntry[]) {
  if (views.length === 0) {
    return
  }

  return {
    id: views.map((view) => view.id),
    name: Array.from(new Set(views.map((view) => view.name).filter(Boolean))),
  }
}

function buildReactProfileEventTags(
  configuration: RumConfiguration,
  viewAttributes: { id: string[]; name: string[] } | undefined,
  extraTags: string[] | undefined
): string[] {
  const tags = buildTags(configuration).concat(REACT_PROFILE_EVENT_CONTRACT.defaultTags)

  if (viewAttributes) {
    for (const viewId of viewAttributes.id) {
      tags.push(buildTag('view.id', viewId))
    }
    for (const viewName of viewAttributes.name) {
      tags.push(sanitizeTag(`view.name:${viewName}`))
    }
  }

  if (extraTags) {
    for (const tag of extraTags) {
      if (tag) {
        tags.push(buildTag(tag))
      }
    }
  }

  return tags
}
