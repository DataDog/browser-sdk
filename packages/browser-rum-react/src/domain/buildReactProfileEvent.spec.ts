import type { RelativeTime, ServerDuration, TimeStamp } from '@datadog/js-core/time'
import { mockRumConfiguration } from '@datadog/browser-rum-core/test'
import {
  buildReactProfileEvent,
  REACT_PROFILE_EVENT_CONTRACT,
  serializeComponentTreeCommits,
} from './buildReactProfileEvent'

describe('buildReactProfileEvent', () => {
  it('builds a React profile event matching the contract metadata, clocks, views, and tags', () => {
    const configuration = mockRumConfiguration({
      applicationId: 'app-id-1',
      service: 'react-shopist',
      env: 'staging',
      version: '1.2.3',
    })

    const event = buildReactProfileEvent(
      {
        startClocks: { relative: 10 as RelativeTime, timeStamp: 1_700_000_000_000 as TimeStamp },
        endClocks: { relative: 5010 as RelativeTime, timeStamp: 1_700_000_005_000 as TimeStamp },
        sessionId: 'session-id-1',
        views: [
          { id: 'view-1', name: '/' },
          { id: 'view-2', name: '/product/:id' },
          { id: 'view-3', name: '/' },
          { id: 'view-4', name: '' },
        ],
        profileWindowId: 'window-uuid-1',
        extraTags: ['dd.hotdog:teocomp'],
      },
      configuration
    )

    expect(event).toEqual(
      jasmine.objectContaining({
        application: { id: 'app-id-1' },
        session: { id: 'session-id-1' },
        view: {
          id: ['view-1', 'view-2', 'view-3', 'view-4'],
          name: ['/', '/product/:id'],
        },
        profile_window_id: 'window-uuid-1',
        attachments: [REACT_PROFILE_EVENT_CONTRACT.attachmentName],
        start: '2023-11-14T22:13:20.000Z',
        end: '2023-11-14T22:13:25.000Z',
        family: 'chrome',
        runtime: 'chrome',
        format: 'json',
        version: 4,
        _dd: {
          clock_drift: jasmine.any(Number),
        },
      })
    )

    const tags = (event.tags_profiler as string).split(',')
    expect(tags).toContain('service:react-shopist')
    expect(tags).toContain('env:staging')
    expect(tags).toContain('version:1.2.3')
    expect(tags).toContain('language:javascript')
    expect(tags).toContain('runtime:chrome')
    expect(tags).toContain('family:chrome')
    expect(tags).toContain('host:browser')
    expect(tags).toContain('view.id:view-1')
    expect(tags).toContain('view.id:view-2')
    expect(tags).toContain('view.name:/')
    expect(tags).toContain('view.name:/product/:id')
    expect(tags).toContain('dd.hotdog:teocomp')
  })

  it('serializes component tree commits to snake_case wire format', () => {
    const serialized = serializeComponentTreeCommits([
      {
        timestamp: '2023-11-14T22:13:21.000Z',
        startTime: 100.5 as RelativeTime,
        endTime: 104.2 as RelativeTime,
        commitTime: 104.2 as RelativeTime,
        duration: 3_700_000 as ServerDuration,
        renders: [
          {
            id: 0,
            parentId: -1,
            component: 'App',
            tag: 'FunctionComponent',
            phase: 'mount',
            startTime: 100.5 as RelativeTime,
            duration: 3_700_000 as ServerDuration,
            selfDuration: 500_000 as ServerDuration,
            baseDuration: 3_700_000 as ServerDuration,
          },
        ],
      },
    ])

    expect(serialized).toEqual([
      {
        start_time: 100.5,
        end_time: 104.2,
        commit_time: 104.2,
        timestamp: '2023-11-14T22:13:21.000Z',
        duration: 3_700_000,
        renders: [
          {
            id: 0,
            parent_id: -1,
            component: 'App',
            tag: 'FunctionComponent',
            phase: 'mount',
            start_time: 100.5,
            duration: 3_700_000,
            self_duration: 500_000,
            base_duration: 3_700_000,
          },
        ],
      },
    ])
  })

  it('serializes render reasons and reasons_truncated to snake_case wire format', () => {
    const serialized = serializeComponentTreeCommits([
      {
        timestamp: '2023-11-14T22:13:21.000Z',
        startTime: 100 as RelativeTime,
        endTime: 105 as RelativeTime,
        commitTime: 105 as RelativeTime,
        duration: 5_000_000 as ServerDuration,
        reasonsTruncated: true,
        renders: [
          {
            id: 0,
            parentId: -1,
            component: 'App',
            tag: 'FunctionComponent',
            phase: 'update',
            duration: 2_000_000 as ServerDuration,
            selfDuration: 1_000_000 as ServerDuration,
            baseDuration: 2_000_000 as ServerDuration,
            reason: {
              parentRendered: false,
              propsSame: false,
              contextChanged: true,
              changedProps: ['a', 'b'],
              changedHooks: [0, 2],
            },
          },
          {
            id: 1,
            parentId: 0,
            component: 'LegacyClass',
            tag: 'ClassComponent',
            phase: 'update',
            duration: 1_000_000 as ServerDuration,
            selfDuration: 1_000_000 as ServerDuration,
            baseDuration: 1_000_000 as ServerDuration,
            reason: {
              parentRendered: true,
              propsSame: true,
              changedState: ['count'],
            },
          },
          {
            id: 2,
            parentId: 0,
            component: 'SkippedAfterBudget',
            tag: 'FunctionComponent',
            phase: 'mount',
            duration: 1_000_000 as ServerDuration,
            selfDuration: 1_000_000 as ServerDuration,
            baseDuration: 1_000_000 as ServerDuration,
          },
        ],
      },
    ])

    expect(serialized).toEqual([
      {
        start_time: 100,
        end_time: 105,
        commit_time: 105,
        timestamp: '2023-11-14T22:13:21.000Z',
        duration: 5_000_000,
        reasons_truncated: true,
        renders: [
          {
            id: 0,
            parent_id: -1,
            component: 'App',
            tag: 'FunctionComponent',
            phase: 'update',
            duration: 2_000_000,
            self_duration: 1_000_000,
            base_duration: 2_000_000,
            reason: {
              parent_rendered: false,
              props_same: false,
              context_changed: true,
              changed_props: ['a', 'b'],
              changed_hooks: [0, 2],
            },
          },
          {
            id: 1,
            parent_id: 0,
            component: 'LegacyClass',
            tag: 'ClassComponent',
            phase: 'update',
            duration: 1_000_000,
            self_duration: 1_000_000,
            base_duration: 1_000_000,
            reason: {
              parent_rendered: true,
              props_same: true,
              changed_state: ['count'],
            },
          },
          {
            id: 2,
            parent_id: 0,
            component: 'SkippedAfterBudget',
            tag: 'FunctionComponent',
            phase: 'mount',
            duration: 1_000_000,
            self_duration: 1_000_000,
            base_duration: 1_000_000,
          },
        ],
      },
    ])
  })
})
