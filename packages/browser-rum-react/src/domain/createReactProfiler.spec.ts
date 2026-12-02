import type { RelativeTime, ServerDuration } from '@datadog/js-core/time'
import { clocksNow, clocksOrigin } from '@datadog/js-core/time'
import { createIdentityEncoder } from '@datadog/browser-core'
import {
  createSessionManagerMock,
  DEFAULT_FETCH_MOCK,
  interceptRequests,
  mockClock,
  readFormDataRequest,
  registerCleanupTask,
  waitNextMicrotask,
} from '@datadog/browser-core/test'
import { acquireProfileWindowId, LifeCycle, LifeCycleEventType, resetProfileWindowId } from '@datadog/browser-rum-core'
import { mockRumConfiguration, mockViewHistory } from '@datadog/browser-rum-core/test'
import type { SerializedComponentTreeCommit } from './buildReactProfileEvent'
import type { ComponentTreeCommit } from './componentTree'
import { createReactProfiler, MAX_COMPONENT_TREE_RENDERS_PER_WINDOW } from './createReactProfiler'

interface DecodedReactProfileRequest {
  event: Record<string, any>
  'react-profiling.json': {
    time_origin: number
    startClocks: { relative: number; timeStamp: number }
    endClocks: { relative: number; timeStamp: number }
    clocksOrigin: { relative: number; timeStamp: number }
    truncated?: boolean
    render_reasons_level?: string
    commits: SerializedComponentTreeCommit[]
    samples: Array<Record<string, any>>
  }
}

function makeCommit(renderCount = 1): ComponentTreeCommit {
  return {
    timestamp: new Date(clocksNow().timeStamp).toISOString(),
    startTime: 10 as RelativeTime,
    endTime: 15 as RelativeTime,
    commitTime: 15 as RelativeTime,
    duration: 5_000_000 as ServerDuration,
    renders: Array.from({ length: renderCount }, (_, index) => ({
      id: index,
      parentId: index === 0 ? -1 : 0,
      component: `Component${index}`,
      tag: 'FunctionComponent',
      phase: 'mount' as const,
      startTime: (10 + index) as RelativeTime,
      duration: 1_000_000 as ServerDuration,
      selfDuration: 500_000 as ServerDuration,
      baseDuration: 1_000_000 as ServerDuration,
    })),
  }
}

describe('createReactProfiler', () => {
  let interceptor: ReturnType<typeof interceptRequests>

  beforeEach(() => {
    mockClock()
    resetProfileWindowId()
    interceptor = interceptRequests()
    interceptor.withFetch(DEFAULT_FETCH_MOCK, DEFAULT_FETCH_MOCK)
    registerCleanupTask(() => {
      resetProfileWindowId()
    })
  })

  it('sends joinable clocks, shared profile_window_id, default view names, and extra tags', async () => {
    const lifeCycle = new LifeCycle()
    const sessionManager = createSessionManagerMock().setId('session-1')
    const viewHistory = mockViewHistory({ id: 'view-1', name: undefined })
    const configuration = mockRumConfiguration({
      applicationId: 'app-1',
      service: 'react-shopist',
      profilingSampleRate: 100,
    })

    const sharedWindowId = acquireProfileWindowId()
    const profiler = createReactProfiler(configuration, lifeCycle, sessionManager, createIdentityEncoder, viewHistory, {
      collectIntervalMs: 60_000,
      extraTags: ['dd.hotdog:teocomp'],
    })
    registerCleanupTask(() => profiler.stop())

    profiler.start()
    lifeCycle.notify(LifeCycleEventType.VIEW_CREATED, {
      id: 'view-2',
      name: '/product/:id',
      startClocks: clocksNow(),
    })
    profiler.addComponentTreeCommit(makeCommit(2))
    profiler.stop()

    await waitNextMicrotask()
    await waitNextMicrotask()

    expect(interceptor.requests.length).toBe(1)
    const payload = await readFormDataRequest<DecodedReactProfileRequest>(interceptor.requests[0])

    expect(payload.event.profile_window_id).toBe(sharedWindowId)
    expect(payload.event.family).toBe('chrome')
    expect(payload.event.runtime).toBe('chrome')
    expect(payload.event.format).toBe('json')
    expect(payload.event.version).toBe(4)
    expect(payload.event._dd).toEqual({ clock_drift: jasmine.any(Number) })
    expect(payload.event.view.id).toEqual(['view-1', 'view-2'])
    expect(payload.event.view.name.length).toBe(2)
    expect(payload.event.view.name).toContain('/product/:id')
    expect(payload.event.tags_profiler).toContain('dd.hotdog:teocomp')
    expect(payload.event.tags_profiler).toContain('view.id:view-2')
    expect(payload.event.tags_profiler).toContain('view.name:/product/:id')

    const attachment = payload['react-profiling.json']
    expect(attachment.time_origin).toBe(clocksOrigin().timeStamp)
    expect(attachment.clocksOrigin).toEqual(clocksOrigin())
    expect(attachment.startClocks).toEqual({ relative: jasmine.any(Number), timeStamp: jasmine.any(Number) })
    expect(attachment.endClocks).toEqual({ relative: jasmine.any(Number), timeStamp: jasmine.any(Number) })
    expect(attachment.truncated).toBeUndefined()
    expect(attachment.commits.length).toBe(1)
    expect(attachment.commits[0].renders.map((r) => [r.id, r.parent_id])).toEqual([
      [0, -1],
      [1, 0],
    ])
  })

  it('sets truncated: true when component tree renders exceed the per-window cap', async () => {
    const lifeCycle = new LifeCycle()
    const sessionManager = createSessionManagerMock().setId('session-1')
    const viewHistory = mockViewHistory({ id: 'view-1', name: '/' })
    const configuration = mockRumConfiguration({ applicationId: 'app-1', profilingSampleRate: 100 })

    const profiler = createReactProfiler(configuration, lifeCycle, sessionManager, createIdentityEncoder, viewHistory)
    registerCleanupTask(() => profiler.stop())

    profiler.start()
    profiler.addComponentTreeCommit(makeCommit(MAX_COMPONENT_TREE_RENDERS_PER_WINDOW))
    profiler.addComponentTreeCommit(makeCommit(1))
    profiler.stop()

    await waitNextMicrotask()
    await waitNextMicrotask()

    const payload = await readFormDataRequest<DecodedReactProfileRequest>(interceptor.requests[0])
    expect(payload['react-profiling.json'].truncated).toBe(true)
    expect(payload['react-profiling.json'].commits.length).toBe(1)
  })

  it('emits render_reasons_level on react-profiling.json when enabled and omits it when off', async () => {
    const lifeCycle = new LifeCycle()
    const sessionManager = createSessionManagerMock().setId('session-1')
    const viewHistory = mockViewHistory({ id: 'view-1', name: '/' })
    const configuration = mockRumConfiguration({ applicationId: 'app-1', profilingSampleRate: 100 })

    const profilerOff = createReactProfiler(
      configuration,
      lifeCycle,
      sessionManager,
      createIdentityEncoder,
      viewHistory,
      {
        collectIntervalMs: 60_000,
        renderReasonsLevel: 'off',
      }
    )
    registerCleanupTask(() => profilerOff.stop())
    profilerOff.start()
    profilerOff.addComponentTreeCommit(makeCommit(1))
    profilerOff.stop()

    const profilerProps = createReactProfiler(
      configuration,
      lifeCycle,
      sessionManager,
      createIdentityEncoder,
      viewHistory,
      {
        collectIntervalMs: 60_000,
        renderReasonsLevel: 'props',
      }
    )
    registerCleanupTask(() => profilerProps.stop())
    profilerProps.start()
    profilerProps.addComponentTreeCommit(makeCommit(1))
    profilerProps.stop()

    await waitNextMicrotask()
    await waitNextMicrotask()

    const offPayload = await readFormDataRequest<DecodedReactProfileRequest>(interceptor.requests[0])
    expect('render_reasons_level' in offPayload['react-profiling.json']).toBe(false)

    const propsPayload = await readFormDataRequest<DecodedReactProfileRequest>(interceptor.requests[1])
    expect(propsPayload['react-profiling.json'].render_reasons_level).toBe('props')
  })
})
