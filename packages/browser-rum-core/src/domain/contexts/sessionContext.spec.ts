import { describe, expect, it, vi } from 'vitest'
import type { RelativeTime } from '@datadog/js-core/time'
import { clocksNow } from '@datadog/js-core/time'
import { DISCARDED, createHook } from '@datadog/js-core/assembly'
import { createSessionManagerMock, setNavigatorWebdriver } from '@datadog/browser-core/test'
import { mockRumConfiguration, noopRecorderApi } from '../../../test'
import type { AssembleHookParams, DefaultRumEventAttributes } from '../hooks'
import { SessionType, startSessionContext } from './sessionContext'
import type { ViewHistory } from './viewHistory'

describe('session context', () => {
  const fakeView = {
    id: '1',
    startClocks: clocksNow(),
    sessionIsActive: false,
  }
  const fakeStats = {
    segments_count: 4,
    records_count: 10,
    resources_count: 0,
    segments_total_raw_size: 1000,
  }

  function setup(configOverride: Parameters<typeof mockRumConfiguration>[0] = {}) {
    const hook = createHook<AssembleHookParams, DefaultRumEventAttributes>()
    const viewHistory = { findView: () => undefined } as ViewHistory
    const sessionManager = createSessionManagerMock()
    sessionManager.setId('00000000-0000-0000-0000-000000000123')
    const recorderApi = { ...noopRecorderApi }

    const isRecordingSpy = vi.spyOn(recorderApi, 'isRecording').mockReturnValue(undefined as never)
    const getReplayStatsSpy = vi.spyOn(recorderApi, 'getReplayStats').mockReturnValue(undefined)
    const findViewSpy = vi.spyOn(viewHistory, 'findView').mockReturnValue(fakeView)

    const configuration = mockRumConfiguration({ sessionReplaySampleRate: 100, ...configOverride })
    startSessionContext(hook, configuration, sessionManager, recorderApi, viewHistory)

    return { hook, isRecordingSpy, getReplayStatsSpy, findViewSpy, sessionManager }
  }

  it('should set id and type', () => {
    const { hook, isRecordingSpy } = setup()
    isRecordingSpy.mockReturnValue(true)

    const defaultRumEventAttributes = hook.trigger({
      eventType: 'action',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams)

    expect(defaultRumEventAttributes).toEqual({
      type: 'action',
      session: expect.objectContaining({
        id: expect.any(String),
        type: SessionType.USER,
      }),
    })
  })

  it('should set hasReplay when recording has started (isRecording) on events', () => {
    const { hook, isRecordingSpy, getReplayStatsSpy } = setup()

    isRecordingSpy.mockReturnValue(true)
    const eventWithHasReplay = hook.trigger({
      eventType: 'action',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    isRecordingSpy.mockReturnValue(false)
    const eventWithoutHasReplay = hook.trigger({
      eventType: 'action',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    expect(getReplayStatsSpy).not.toHaveBeenCalled()
    expect(isRecordingSpy).toHaveBeenCalled()
    expect(eventWithHasReplay.session!.has_replay).toEqual(true)
    expect(eventWithoutHasReplay.session!.has_replay).toBeUndefined()
  })

  it('should set hasReplay when there are Replay stats on view events', () => {
    const { hook, getReplayStatsSpy, isRecordingSpy } = setup()

    getReplayStatsSpy.mockReturnValue(fakeStats)
    const eventWithHasReplay = hook.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    getReplayStatsSpy.mockReturnValue(undefined)
    const eventWithoutHasReplay = hook.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    expect(getReplayStatsSpy).toHaveBeenCalled()
    expect(isRecordingSpy).not.toHaveBeenCalled()
    expect(eventWithHasReplay.session!.has_replay).toEqual(true)
    expect(eventWithoutHasReplay.session!.has_replay).toBeUndefined()
  })

  it('should set session.is_active when the session is active', () => {
    const { hook, findViewSpy } = setup()

    findViewSpy.mockReturnValue({ ...fakeView, sessionIsActive: true })
    const eventWithActiveSession = hook.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    findViewSpy.mockReturnValue({ ...fakeView, sessionIsActive: false })
    const eventWithoutActiveSession = hook.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    expect(eventWithActiveSession.session!.is_active).toBe(undefined)
    expect(eventWithoutActiveSession.session!.is_active).toBe(false)
  })

  it('should set sampled_for_replay', () => {
    const { hook: hookSampled } = setup({ sessionReplaySampleRate: 100 })
    const eventSampleForReplay = hookSampled.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    const { hook: hookNotSampled } = setup({ sessionReplaySampleRate: 0 })
    const eventSampledOutForReplay = hookNotSampled.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    expect(eventSampleForReplay.session!.sampled_for_replay).toBe(true)
    expect(eventSampledOutForReplay.session!.sampled_for_replay).toBe(false)
  })

  it('should set has_webdriver_automation to true on view events when navigator.webdriver is true', () => {
    setNavigatorWebdriver(true)
    const { hook } = setup()

    const event = hook.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    expect(event.session!.has_webdriver_automation).toBe(true)
  })

  it('should not set has_webdriver_automation on view events when navigator.webdriver is false', () => {
    setNavigatorWebdriver(false)
    const { hook } = setup()

    const event = hook.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    expect(event.session!.has_webdriver_automation).toBeUndefined()
  })

  it('should not set has_webdriver_automation on non-view events when navigator.webdriver is true', () => {
    setNavigatorWebdriver(true)
    const { hook } = setup()

    const event = hook.trigger({
      eventType: 'action',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams) as DefaultRumEventAttributes

    expect(event.session!.has_webdriver_automation).toBeUndefined()
  })

  it('should discard the event if no session', () => {
    const { hook, sessionManager } = setup()
    sessionManager.setNotTracked()
    const defaultRumEventAttributes = hook.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams)

    expect(defaultRumEventAttributes).toBe(DISCARDED)
  })

  it('should discard the event if no view', () => {
    const { hook, findViewSpy } = setup()
    findViewSpy.mockReturnValue(undefined)
    const defaultRumEventAttributes = hook.trigger({
      eventType: 'view',
      startTime: 0 as RelativeTime,
    } as AssembleHookParams)

    expect(defaultRumEventAttributes).toBe(DISCARDED)
  })
})
