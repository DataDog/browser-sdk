import { test, expect } from '@playwright/test'
import type { IntakeRegistry } from '../../lib/framework'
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

  createTest('should use the stepTime option of operations started and ended before init')
    .withRum()
    .withRumInit((configuration) => {
      const startTime = Math.round(performance.timeOrigin + 100)
      const endTime = Math.round(performance.timeOrigin + 200)
      window.DD_RUM!.startOperation('succeeded', { stepTime: startTime })
      window.DD_RUM!.startOperation('failed', { stepTime: startTime })
      window.DD_RUM!.succeedOperation('succeeded', { stepTime: endTime })
      window.DD_RUM!.failOperation('failed', 'error', { stepTime: endTime })
      window.DD_RUM!.init(configuration)
    })
    .run(async ({ flushEvents, intakeRegistry, page }) => {
      const { startTime, endTime } = await page.evaluate(() => ({
        startTime: Math.round(performance.timeOrigin + 100),
        endTime: Math.round(performance.timeOrigin + 200),
      }))
      await flushEvents()

      expectOperationSteps(intakeRegistry, { startTime, endTime })
    })

  createTest('should use the stepTime option of operations started before init and ended after')
    .withRum()
    .withRumInit((configuration) => {
      const startTime = Math.round(performance.timeOrigin + 100)
      window.DD_RUM!.startOperation('succeeded', { stepTime: startTime })
      window.DD_RUM!.startOperation('failed', { stepTime: startTime })
      window.DD_RUM!.init(configuration)
    })
    .run(async ({ flushEvents, intakeRegistry, page }) => {
      const { startTime, endTime } = await page.evaluate(() => {
        const endTime = Date.now() - 10
        window.DD_RUM!.succeedOperation('succeeded', { stepTime: endTime })
        window.DD_RUM!.failOperation('failed', 'error', { stepTime: endTime })
        return { startTime: Math.round(performance.timeOrigin + 100), endTime }
      })
      await flushEvents()

      expectOperationSteps(intakeRegistry, { startTime, endTime })
    })
})

function expectOperationSteps(
  intakeRegistry: IntakeRegistry,
  { startTime, endTime }: { startTime: number; endTime: number }
) {
  const initialView = intakeRegistry.rumViewEvents[0]
  expect(intakeRegistry.rumVitalEvents).toHaveLength(4)

  for (const [name, failureReason] of [
    ['succeeded', undefined],
    ['failed', 'error'],
  ] as const) {
    const steps = intakeRegistry.rumVitalEvents.filter((event) => event.vital.name === name)
    const start = steps.find((event) => event.vital.step_type === 'start')!
    const end = steps.find((event) => event.vital.step_type === 'end')!

    expect(start.date).toBe(startTime)
    expect(end.date).toBe(endTime)
    expect(end.vital.failure_reason).toBe(failureReason)
    for (const operationStep of [start, end]) {
      expect(operationStep.session.id).toBe(initialView.session.id)
      expect(operationStep.view.id).toBe(initialView.view.id)
    }
  }
}
