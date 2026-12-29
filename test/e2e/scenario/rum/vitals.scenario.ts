import { test, expect } from '@playwright/test'
import { createTest } from '../../lib/framework'

test.describe('vital collection', () => {
  createTest('send custom duration vital')
    .withRum()
    .run(async ({ flushEvents, intakeRegistry, page }) => {
      await page.evaluate(() => {
        window.DD_RUM!.startDurationVital('foo')
        return new Promise<void>((resolve) => {
          setTimeout(() => {
            window.DD_RUM!.stopDurationVital('foo')
            resolve()
          }, 5)
        })
      })
      await flushEvents()

      expect(intakeRegistry.rumVitalEvents).toHaveLength(1)
      expect(intakeRegistry.rumVitalEvents[0].vital.name).toEqual('foo')
      expect(intakeRegistry.rumVitalEvents[0].vital.duration).toEqual(expect.any(Number))
    })

  createTest('send two simultaneous duration vitals using vitalKey')
    .withRum()
    .run(async ({ flushEvents, intakeRegistry, page }) => {
      await page.evaluate(() => {
        const key1 = 'key-1'
        const key2 = 'key-2'
        window.DD_RUM!.startDurationVital('foo', { vitalKey: key1 })
        window.DD_RUM!.startDurationVital('foo', { vitalKey: key2 })
        return new Promise<void>((resolve) => {
          setTimeout(() => {
            window.DD_RUM!.stopDurationVital('foo', { vitalKey: key1 })
            window.DD_RUM!.stopDurationVital('foo', { vitalKey: key2 })
            resolve()
          }, 5)
        })
      })
      await flushEvents()

      expect(intakeRegistry.rumVitalEvents).toHaveLength(2)
      expect(intakeRegistry.rumVitalEvents[0].vital.name).toEqual('foo')
      expect(intakeRegistry.rumVitalEvents[1].vital.name).toEqual('foo')
    })

  createTest('send operation step vital')
    .withRum()
    .run(async ({ flushEvents, intakeRegistry, page }) => {
      await page.evaluate(() => {
        window.DD_RUM!.startOperation('foo')
      })
      await flushEvents()

      expect(intakeRegistry.rumVitalEvents).toHaveLength(1)
      expect(intakeRegistry.rumVitalEvents[0].vital.name).toEqual('foo')
      expect(intakeRegistry.rumVitalEvents[0].vital.step_type).toEqual('start')
    })

  createTest('should keep the call time of operation steps called before init')
    .withRum()
    .withRumInit((configuration) => {
      const callTimes: Record<string, [number, number]> = {}
      ;(window as any).callTimes = callTimes
      const recordCallTime = (name: string, call: () => void) => {
        const before = Date.now()
        call()
        callTimes[name] = [before, Date.now()]
      }
      recordCallTime('start', () => window.DD_RUM!.startOperation('foo'))
      setTimeout(() => recordCallTime('end', () => window.DD_RUM!.succeedOperation('foo')), 100)
      setTimeout(() => window.DD_RUM!.init(configuration), 400)
    })
    .run(async ({ flushEvents, intakeRegistry, page }) => {
      await page.waitForFunction(() => (window as any).callTimes.end !== undefined)
      const callTimes = await page.evaluate(() => (window as any).callTimes as Record<string, [number, number]>)
      await flushEvents()

      const initialView = intakeRegistry.rumViewEvents[0]
      expect(intakeRegistry.rumVitalEvents).toHaveLength(2)
      const [start, end] = intakeRegistry.rumVitalEvents

      expect(start.vital.step_type).toBe('start')
      expect(end.vital.step_type).toBe('end')
      for (const [operationStep, [before, after]] of [
        [start, callTimes.start],
        [end, callTimes.end],
      ] as const) {
        expect(operationStep.date).toBeGreaterThanOrEqual(before)
        expect(operationStep.date).toBeLessThanOrEqual(after)
        expect(operationStep.session.id).toBe(initialView.session.id)
        expect(operationStep.view.id).toBe(initialView.view.id)
        expect(operationStep.view.url).toBe(initialView.view.url)
      }
    })
})
