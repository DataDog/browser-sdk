import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { registerCleanupTask, startMockTelemetry } from '@datadog/browser-core/test'
import type { MockTelemetry } from '@datadog/browser-core/test'
import type { BrowserWindow, DebuggerBuildMetadata } from '../entries/main'
import { checkAbiCompatibility, formatAbiMismatchWarning, resetAbiCompatibilityState } from './abi'
import { display } from './display'

describe('abi', () => {
  const browserWindow = window as BrowserWindow
  let warnSpy: Mock
  let telemetry: MockTelemetry

  beforeEach(() => {
    warnSpy = vi.spyOn(display, 'warn').mockReturnValue(undefined)
    telemetry = startMockTelemetry()

    registerCleanupTask(() => {
      delete browserWindow.__DD_LIVE_DEBUGGER_BUILD__
      resetAbiCompatibilityState()
    })
  })

  describe('checkAbiCompatibility', () => {
    it('should return silently when __DD_LIVE_DEBUGGER_BUILD__ is missing or not an object', async () => {
      for (const value of [undefined, null, 'invalid', 42, true, []]) {
        browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = value as DebuggerBuildMetadata | undefined
        checkAbiCompatibility()
      }

      expect(warnSpy).not.toHaveBeenCalled()
      expect(await telemetry.getEvents()).toEqual([])
    })

    it('should return silently when build metadata matches ABI 1', async () => {
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { service: 'my-app', abis: 0b01 }

      checkAbiCompatibility()

      expect(warnSpy).not.toHaveBeenCalled()
      expect(await telemetry.getEvents()).toEqual([])
    })

    it('should warn once and log telemetry for a legacy pre-versioned bundle without abis', async () => {
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { service: 'my-app' }

      checkAbiCompatibility()
      checkAbiCompatibility()

      expect(warnSpy).toHaveBeenCalledExactlyOnceWith(
        'Detected a bundle instrumented by an older Datadog build plugin without valid runtime ABI metadata (this SDK supports ABI 1). Live Debugger hooks in that bundle will stay inactive. Upgrade the Datadog build plugin and rebuild your application.'
      )
      expect(await telemetry.getEvents()).toEqual([
        expect.objectContaining({
          type: 'log',
          status: 'debug',
          message: 'Live Debugger runtime ABI mismatch',
          supportedAbi: 1,
          legacyBuild: true,
        }),
      ])
    })

    it.each([0, Number.NaN, Number.POSITIVE_INFINITY, 1.5])(
      'should warn when abis is a malformed numeric value (%s)',
      (malformedAbis) => {
        browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { abis: malformedAbis }

        checkAbiCompatibility()

        expect(warnSpy).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/without valid runtime ABI metadata/))
      }
    )

    it('should warn once and log telemetry when a newer ABI (ABI 2) is loaded', async () => {
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { abis: 0b10 }

      checkAbiCompatibility()
      checkAbiCompatibility()

      expect(warnSpy).toHaveBeenCalledExactlyOnceWith(
        'Detected bundle(s) instrumented with unsupported Live Debugger runtime ABI 2 (this SDK supports ABI 1). Live Debugger hooks in incompatible bundles will stay inactive. Upgrade @datadog/browser-debugger to match the build plugin.'
      )
      expect(await telemetry.getEvents()).toEqual([
        expect.objectContaining({
          type: 'log',
          status: 'debug',
          message: 'Live Debugger runtime ABI mismatch',
          supportedAbi: 1,
          unsupportedAbis: [2],
          detectedAbiMask: 2,
        }),
      ])
    })

    it('should warn for only the unsupported ABI when mixed ABI 1 and ABI 2 chunks are loaded', async () => {
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { abis: 0b11 }

      checkAbiCompatibility()
      checkAbiCompatibility()

      expect(warnSpy).toHaveBeenCalledExactlyOnceWith(
        'Detected bundle(s) instrumented with unsupported Live Debugger runtime ABI 2 (this SDK supports ABI 1). Live Debugger hooks in incompatible bundles will stay inactive. Upgrade @datadog/browser-debugger to match the build plugin.'
      )
      expect(await telemetry.getEvents()).toEqual([
        expect.objectContaining({
          message: 'Live Debugger runtime ABI mismatch',
          supportedAbi: 1,
          unsupportedAbis: [2],
          detectedAbiMask: 3,
        }),
      ])
    })

    it('should warn again only for newly arrived unsupported ABIs and deduplicate previously warned ones', async () => {
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { abis: 0b010 }
      checkAbiCompatibility()

      // Repeated check with same mask is deduplicated
      checkAbiCompatibility()
      expect(warnSpy).toHaveBeenCalledTimes(1)

      // A lazy chunk arrives with ABI 3 added to the bitmask
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__.abis = 0b110
      checkAbiCompatibility()
      checkAbiCompatibility()

      expect(warnSpy).toHaveBeenCalledTimes(2)
      expect(warnSpy.mock.calls[1][0]).toContain('ABI 3')
      expect(warnSpy.mock.calls[1][0]).not.toContain('ABI 2')
      expect(await telemetry.getEvents()).toEqual([
        expect.objectContaining({ unsupportedAbis: [2], detectedAbiMask: 2 }),
        expect.objectContaining({ unsupportedAbis: [3], detectedAbiMask: 6 }),
      ])
    })

    it('should safely decode bit 31 (negative signed 32-bit int) without looping infinitely', async () => {
      browserWindow.__DD_LIVE_DEBUGGER_BUILD__ = { abis: -0x80000000 }

      checkAbiCompatibility()

      expect(warnSpy).toHaveBeenCalledTimes(1)
      expect(warnSpy.mock.calls[0][0]).toContain('ABI 32')
      expect(await telemetry.getEvents()).toEqual([expect.objectContaining({ unsupportedAbis: [32] })])
    })
  })

  describe('formatAbiMismatchWarning', () => {
    it('should advise upgrading @datadog/browser-debugger when detected ABIs are newer than supported', () => {
      expect(formatAbiMismatchWarning([2, 3], 1)).toBe(
        'Detected bundle(s) instrumented with unsupported Live Debugger runtime ABI 2, 3 (this SDK supports ABI 1). Live Debugger hooks in incompatible bundles will stay inactive. Upgrade @datadog/browser-debugger to match the build plugin.'
      )
    })

    it('should advise upgrading the Datadog build plugin when detected ABIs are older than supported', () => {
      expect(formatAbiMismatchWarning([1], 2)).toBe(
        'Detected bundle(s) instrumented with unsupported Live Debugger runtime ABI 1 (this SDK supports ABI 2). Live Debugger hooks in incompatible bundles will stay inactive. Upgrade the Datadog build plugin and rebuild your application.'
      )
    })

    it('should advise upgrading both when both older and newer unsupported ABIs are present', () => {
      expect(formatAbiMismatchWarning([1, 3], 2)).toBe(
        'Detected bundle(s) instrumented with unsupported Live Debugger runtime ABI 1, 3 (this SDK supports ABI 2). Live Debugger hooks in incompatible bundles will stay inactive. Upgrade @datadog/browser-debugger and the Datadog build plugin so all instrumented bundles match the SDK ABI.'
      )
    })
  })
})
