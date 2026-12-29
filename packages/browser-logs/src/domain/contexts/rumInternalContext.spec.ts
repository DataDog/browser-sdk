import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RelativeTime } from '@datadog/js-core/time'
import { mockSyntheticsWorkerValues } from '@datadog/browser-core/test'
import type { AssembleHookParams, Hooks } from '../hooks'
import { createHooks } from '../hooks'
import { getRUMInternalContextFromGlobal, startRUMInternalContext } from './rumInternalContext'

describe('startRUMInternalContext', () => {
  let hooks: Hooks

  beforeEach(() => {
    hooks = createHooks()
    startRUMInternalContext(hooks, getRUMInternalContextFromGlobal)
  })

  afterEach(() => {
    delete window.DD_RUM
    delete window.DD_RUM_SYNTHETICS
  })

  describe('assemble hook', () => {
    it('returns undefined if no RUM instance is present', () => {
      const defaultLogsEventAttributes = hooks.assembleEventDefaults.trigger({
        startTime: 0 as RelativeTime,
        rawLogsEvent: {},
        domainContext: undefined,
      } as AssembleHookParams)

      expect(defaultLogsEventAttributes).toBeUndefined()
    })

    it('returns undefined if the global variable does not have a `getInternalContext` method', () => {
      window.DD_RUM = {} as any
      const defaultLogsEventAttributes = hooks.assembleEventDefaults.trigger({
        startTime: 0 as RelativeTime,
        rawLogsEvent: {},
        domainContext: undefined,
      } as AssembleHookParams)
      expect(defaultLogsEventAttributes).toBeUndefined()
    })

    it('returns the internal context from the `getInternalContext` method', () => {
      window.DD_RUM = {
        getInternalContext: () => ({ foo: 'bar' }),
      }
      const defaultLogsEventAttributes = hooks.assembleEventDefaults.trigger({
        startTime: 0 as RelativeTime,
        rawLogsEvent: {},
        domainContext: undefined,
      } as AssembleHookParams)
      expect(defaultLogsEventAttributes).toEqual({ foo: 'bar' })
    })

    it('returns the internal context from the given `getInternalContext` instead of the global variable', () => {
      window.DD_RUM = {
        getInternalContext: () => ({ from: 'global' }),
      }
      const getInternalContext = vi.fn().mockReturnValue({ application_id: 'rum-application-id' })
      const pluginHooks = createHooks()
      startRUMInternalContext(pluginHooks, getInternalContext)

      const defaultLogsEventAttributes = pluginHooks.assembleEventDefaults.trigger({
        startTime: 123 as RelativeTime,
        rawLogsEvent: {},
        domainContext: undefined,
      } as AssembleHookParams)

      expect(defaultLogsEventAttributes).toEqual({ application_id: 'rum-application-id' })
      expect(getInternalContext).toHaveBeenCalledWith(123)
    })

    describe('when RUM is injected by Synthetics', () => {
      beforeEach(() => {
        mockSyntheticsWorkerValues({ injectsRum: true, context: { test_id: 'test-id', result_id: 'result-id' } })
      })

      it('uses the global variable created when the synthetics worker is injecting RUM', () => {
        window.DD_RUM_SYNTHETICS = {
          getInternalContext: () => ({ foo: 'bar' }),
        }
        const defaultLogsEventAttributes = hooks.assembleEventDefaults.trigger({
          startTime: 0 as RelativeTime,
          rawLogsEvent: {},
          domainContext: undefined,
        } as AssembleHookParams)
        expect(defaultLogsEventAttributes).toEqual({ foo: 'bar' })
      })
    })
  })

  describe('assemble telemetry hook', () => {
    it('should set internal context', () => {
      window.DD_RUM = {
        getInternalContext: () => ({ application_id: '123', view: { id: '456' }, user_action: { id: '789' } }),
      }
      const defaultRumEventAttributes = hooks.assembleTelemetry.trigger({
        startTime: 0 as RelativeTime,
      })

      expect(defaultRumEventAttributes).toEqual({
        application: { id: '123' },
        view: { id: '456' },
        action: { id: '789' },
      })
    })

    it('should not set internal context if the RUM instance is not present', () => {
      window.DD_RUM = {
        getInternalContext: () => undefined,
      }
      const defaultRumEventAttributes = hooks.assembleTelemetry.trigger({
        startTime: 0 as RelativeTime,
      })

      expect(defaultRumEventAttributes).toEqual(undefined)
    })
  })
})
