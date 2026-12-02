import type { ClocksState, Duration, RelativeTime, TimeStamp } from '@datadog/js-core/time'
import { clocksNow, clocksOrigin, toRelativeTime, toServerDuration } from '@datadog/js-core/time'
import { addEventListener, DOM_EVENT } from '@datadog/js-core/dom'
import { clearTimeout, globalObject, mockable, setTimeout } from '@datadog/js-core/util'
import type { Encoder, SessionManager } from '@datadog/browser-core'
import { DeflateEncoderStreamId } from '@datadog/browser-core'
import type { LifeCycle, RumConfiguration, TransportPayload, ViewHistory } from '@datadog/browser-rum-core'
import {
  acquireProfileWindowId,
  createFormDataTransport,
  getCustomOrDefaultViewName,
  LifeCycleEventType,
  releaseProfileWindowId,
} from '@datadog/browser-rum-core'
import type { ReactProfileTrace } from '../types/reactProfileTrace'
import type { ReactProfileViewEntry } from './buildReactProfileEvent'
import {
  buildReactProfileEvent,
  REACT_PROFILE_EVENT_CONTRACT,
  serializeComponentTreeCommits,
} from './buildReactProfileEvent'
import type { ComponentTreeCommit, RenderReasonsLevel } from './componentTree'

export interface ComponentRenderData {
  component: string
  startTime: number
  relativeStartTime?: RelativeTime
  commitTime?: RelativeTime
  duration: Duration
  phase: 'mount' | 'update' | 'nested-update'
  renderPhaseDuration?: Duration
  layoutEffectPhaseDuration?: Duration
  effectPhaseDuration?: Duration
  baseDurationMs?: number
}

export interface ReactProfilingController {
  start(): void
  stop(): void
  isRunning(): boolean
  isStopped(): boolean
  addComponentRender(data: ComponentRenderData): void
  addComponentTreeCommit(commit: ComponentTreeCommit): void
}

export interface ReactProfilerConfiguration {
  collectIntervalMs: number
  extraTags?: string[]
  renderReasonsLevel?: RenderReasonsLevel
}

// Keeps the experimental component tree from growing the payload unbounded on render-heavy pages
export const MAX_COMPONENT_TREE_RENDERS_PER_WINDOW = 2000

export const DEFAULT_REACT_PROFILER_CONFIGURATION: ReactProfilerConfiguration = {
  collectIntervalMs: 60_000,
}

interface ReactProfilerRunningInstance {
  state: 'running'
  startClocks: ClocksState
  profileWindowId: string
  timeoutId: ReturnType<typeof setTimeout>
  views: ReactProfileViewEntry[]
  pendingBatchRenders: ComponentRenderData[]
  batchFlushScheduled: boolean
  samples: ReactProfileTrace['samples']
  componentTreeCommits: ComponentTreeCommit[]
  componentTreeRenderCount: number
  componentTreeTruncated: boolean
  cleanupTasks: Array<() => void>
}

interface ReactProfilerStoppedInstance {
  state: 'stopped'
  stateReason: 'initializing' | 'session-expired' | 'stopped-by-user'
}

interface ReactProfilerPausedInstance {
  state: 'paused'
}

type ReactProfilerInstance = ReactProfilerRunningInstance | ReactProfilerStoppedInstance | ReactProfilerPausedInstance

export function createReactProfiler(
  configuration: RumConfiguration,
  lifeCycle: LifeCycle,
  sessionManager: SessionManager,
  createEncoder: (streamId: DeflateEncoderStreamId) => Encoder,
  viewHistory: ViewHistory,
  profilerConfiguration: ReactProfilerConfiguration = DEFAULT_REACT_PROFILER_CONFIGURATION
): ReactProfilingController {
  const transport = createFormDataTransport(
    configuration,
    lifeCycle,
    createEncoder,
    DeflateEncoderStreamId.REACT_PROFILING
  )

  let instance: ReactProfilerInstance = { state: 'stopped', stateReason: 'initializing' }
  let lastView: ReactProfileViewEntry | undefined

  // Store clean-up tasks for this instance (tasks to be executed when the Profiler is stopped or paused.)
  const globalCleanupTasks: Array<() => void> = []

  // Stops the profiler when session expires
  lifeCycle.subscribe(LifeCycleEventType.SESSION_EXPIRED, () => {
    stopProfiling('session-expired')
  })

  // Start the profiler again when session is renewed
  lifeCycle.subscribe(LifeCycleEventType.SESSION_RENEWED, () => {
    if (instance.state === 'stopped' && instance.stateReason === 'session-expired') {
      start()
    }
  })

  function resolveViewName(customName: string | undefined): string {
    return getCustomOrDefaultViewName(customName, mockable(globalObject.location).pathname)
  }

  function start(): void {
    if (instance.state === 'running') {
      return
    }

    const viewEntry = viewHistory.findView()
    lastView = viewEntry ? { id: viewEntry.id, name: resolveViewName(viewEntry.name) } : undefined

    globalCleanupTasks.push(
      addEventListener(window, DOM_EVENT.VISIBILITY_CHANGE, handleVisibilityChange).stop,
      addEventListener(window, DOM_EVENT.BEFORE_UNLOAD, handleBeforeUnload).stop
    )

    startNextWindow()
  }

  function addEventListeners(existingInstance: ReactProfilerInstance) {
    if (existingInstance.state === 'running') {
      return { cleanupTasks: existingInstance.cleanupTasks }
    }

    const cleanupTasks: Array<() => void> = []

    const viewCreatedSubscription = lifeCycle.subscribe(LifeCycleEventType.VIEW_CREATED, (view) => {
      const viewEntry = { id: view.id, name: resolveViewName(view.name) }
      if (instance.state === 'running') {
        instance.views.push(viewEntry)
      }
      lastView = viewEntry
    })
    cleanupTasks.push(viewCreatedSubscription.unsubscribe)

    const viewUpdatedSubscription = lifeCycle.subscribe(LifeCycleEventType.BEFORE_VIEW_UPDATED, (viewUpdate) => {
      if (!viewUpdate.name) {
        return
      }
      if (lastView?.id === viewUpdate.id) {
        lastView.name = viewUpdate.name
      }
      if (instance.state === 'running') {
        const existing = instance.views.find((view) => view.id === viewUpdate.id)
        if (existing) {
          existing.name = viewUpdate.name
        }
      }
    })
    cleanupTasks.push(viewUpdatedSubscription.unsubscribe)

    return { cleanupTasks }
  }

  function startNextWindow(): void {
    const previousWindowId = instance.state === 'running' ? instance.profileWindowId : undefined
    if (instance.state === 'running') {
      collectAndSendWindow(instance)
    }

    const { cleanupTasks } = addEventListeners(instance)

    instance = {
      state: 'running',
      startClocks: clocksNow(),
      profileWindowId: acquireProfileWindowId(previousWindowId),
      timeoutId: setTimeout(startNextWindow, profilerConfiguration.collectIntervalMs),
      views: lastView ? [{ ...lastView }] : [],
      pendingBatchRenders: [],
      batchFlushScheduled: false,
      samples: [],
      componentTreeCommits: [],
      componentTreeRenderCount: 0,
      componentTreeTruncated: false,
      cleanupTasks,
    }
  }

  function collectAndSendWindow(runningInstance: ReactProfilerRunningInstance): void {
    clearTimeout(runningInstance.timeoutId)

    // Synchronously flush any pending batch renders before collecting
    if (runningInstance.pendingBatchRenders.length > 0) {
      flushBatch(runningInstance)
    }

    const { samples, componentTreeCommits, componentTreeTruncated, views, startClocks, profileWindowId } =
      runningInstance
    if (samples.length === 0 && componentTreeCommits.length === 0) {
      return
    }

    const endClocks = clocksNow()
    const origin = clocksOrigin()
    const sessionId = sessionManager.findTrackedSession()?.id

    const event = buildReactProfileEvent(
      {
        startClocks,
        endClocks,
        sessionId,
        views,
        profileWindowId,
        extraTags: profilerConfiguration.extraTags,
      },
      configuration
    )

    const renderReasonsLevel = profilerConfiguration.renderReasonsLevel
    void transport.send({
      event,
      [REACT_PROFILE_EVENT_CONTRACT.attachmentName]: {
        time_origin: origin.timeStamp,
        startClocks,
        endClocks,
        clocksOrigin: origin,
        ...(componentTreeTruncated && { truncated: true }),
        ...(renderReasonsLevel && renderReasonsLevel !== 'off' && { render_reasons_level: renderReasonsLevel }),
        commits: serializeComponentTreeCommits(componentTreeCommits),
        samples,
      },
    } as unknown as TransportPayload)
  }

  function stopProfiling(reason: ReactProfilerStoppedInstance['stateReason']): void {
    if (instance.state === 'running') {
      const runningInstance = instance
      instance = { state: 'stopped', stateReason: reason }
      runningInstance.cleanupTasks.forEach((task) => task())
      releaseProfileWindowId(runningInstance.profileWindowId)
      collectAndSendWindow(runningInstance)
    } else if (instance.state === 'paused') {
      instance = { state: 'stopped', stateReason: reason }
    }

    globalCleanupTasks.forEach((task) => task())
    globalCleanupTasks.length = 0
  }

  function pauseProfilerInstance(): void {
    if (instance.state !== 'running') {
      return
    }

    const runningInstance = instance
    instance = { state: 'paused' }
    runningInstance.cleanupTasks.forEach((task) => task())
    releaseProfileWindowId(runningInstance.profileWindowId)
    collectAndSendWindow(runningInstance)
  }

  function handleVisibilityChange(): void {
    if (document.visibilityState === 'hidden' && instance.state === 'running') {
      pauseProfilerInstance()
    } else if (document.visibilityState === 'visible' && instance.state === 'paused') {
      start()
    }
  }

  function handleBeforeUnload(): void {
    startNextWindow()
  }

  function addComponentRender(data: ComponentRenderData): void {
    if (instance.state !== 'running') {
      return
    }

    instance.pendingBatchRenders.push(data)

    if (!instance.batchFlushScheduled) {
      instance.batchFlushScheduled = true
      // React runs all useEffect callbacks from a single commit synchronously in the same
      // MessageChannel task, so a microtask scheduled from the first effect fires after all
      // of them — letting us group them into one sample.
      queueMicrotask(() => {
        if (instance.state === 'running') {
          flushBatch(instance)
        }
      })
    }
  }

  function addComponentTreeCommit(commit: ComponentTreeCommit): void {
    if (instance.state !== 'running') {
      return
    }
    if (instance.componentTreeRenderCount + commit.renders.length > MAX_COMPONENT_TREE_RENDERS_PER_WINDOW) {
      instance.componentTreeTruncated = true
      return
    }
    instance.componentTreeRenderCount += commit.renders.length
    instance.componentTreeCommits.push(commit)
  }

  function flushBatch(runningInstance: ReactProfilerRunningInstance): void {
    runningInstance.batchFlushScheduled = false

    if (runningInstance.pendingBatchRenders.length === 0) {
      return
    }

    const renders = runningInstance.pendingBatchRenders
    runningInstance.pendingBatchRenders = []

    const sampleTimestampMs = Math.min(...renders.map((r) => r.startTime))
    const relativeStartTimes = renders.map((r) => r.relativeStartTime).filter((t): t is RelativeTime => t !== undefined)
    const sampleStartTime =
      relativeStartTimes.length > 0 ? Math.min(...relativeStartTimes) : toRelativeTime(sampleTimestampMs as TimeStamp)
    const commitTimes = renders.map((r) => r.commitTime).filter((t): t is RelativeTime => t !== undefined)
    const sampleCommitTime = commitTimes.length > 0 ? Math.max(...commitTimes) : undefined

    runningInstance.samples.push({
      timestamp: new Date(sampleTimestampMs).toISOString(),
      start_time: sampleStartTime,
      ...(sampleCommitTime !== undefined && { commit_time: sampleCommitTime }),
      renders: renders.map((r) => ({
        component: r.component,
        phase: r.phase,
        ...(r.relativeStartTime !== undefined && { start_time: r.relativeStartTime }),
        duration: toServerDuration(r.duration),
        ...(r.renderPhaseDuration !== undefined && {
          render_phase_duration: toServerDuration(r.renderPhaseDuration),
        }),
        ...(r.layoutEffectPhaseDuration !== undefined && {
          layout_effect_phase_duration: toServerDuration(r.layoutEffectPhaseDuration),
        }),
        ...(r.effectPhaseDuration !== undefined && {
          effect_phase_duration: toServerDuration(r.effectPhaseDuration),
        }),
        ...(r.baseDurationMs !== undefined && {
          base_duration: toServerDuration(r.baseDurationMs as Duration),
        }),
      })),
    })
  }

  return {
    start,
    stop: () => stopProfiling('stopped-by-user'),
    addComponentRender,
    addComponentTreeCommit,
    isRunning: () => instance.state === 'running',
    isStopped: () => instance.state === 'stopped',
  }
}
