import type { Page } from '@playwright/test'
import { test, expect } from '@playwright/test'
import type {
  ActionAgentSignalsServer,
  ActionPointerSignalsServer,
} from '@datadog/browser-rum-core/src/rawRumEvent.types'
import type { RumActionEvent } from '@datadog/browser-rum-core/src/rumEvent.types'
import type { IntakeRegistry } from '../../lib/framework'
import { createTest, html } from '../../lib/framework'

const BODY = html`
  <button>click me</button>
  <input type="text" />
`

async function interact(page: Page) {
  const button = page.locator('button')
  const box = (await button.boundingBox())!
  await page.mouse.move(0, 0)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 20 })
  await page.mouse.down()
  await page.mouse.up()

  await page.locator('input').pressSequentially('hello', { delay: 30 })

  await page.evaluate(() => {
    document.querySelector('button')!.dispatchEvent(new Event('click', { bubbles: true }))
    window.DD_RUM!.addAction('after interactions')
  })
}

function getActionDd(event: RumActionEvent) {
  return event._dd.action as { pointer?: ActionPointerSignalsServer; signals?: ActionAgentSignalsServer } | undefined
}

function sumSignals(intakeRegistry: IntakeRegistry, field: 'keydown_count' | 'untrusted_event_count') {
  return intakeRegistry.rumActionEvents.reduce((sum, event) => sum + (getActionDd(event)?.signals?.[field] ?? 0), 0)
}

test.describe('agent signals', () => {
  createTest('reports agent signals on actions when betaTrackAgentSignals is enabled')
    // Untrusted events are only dropped, and counted, when they are not allowed
    .withRum({ trackUserInteractions: true, betaTrackAgentSignals: true, allowUntrustedEvents: false })
    .withBody(BODY)
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await interact(page)
      await flushEvents()

      const clickAction = intakeRegistry.rumActionEvents.find((event) => event.action.type === 'click')!
      expect(getActionDd(clickAction)?.pointer).toEqual(
        expect.objectContaining({ pointer_type: 'mouse', move_sample_count: expect.any(Number) })
      )
      expect(getActionDd(clickAction)!.pointer!.move_sample_count).toBeGreaterThan(0)
      expect(sumSignals(intakeRegistry, 'keydown_count')).toBeGreaterThan(0)
      expect(sumSignals(intakeRegistry, 'untrusted_event_count')).toBeGreaterThanOrEqual(1)
    })

  createTest('does not report agent signals by default')
    .withRum({ trackUserInteractions: true, allowUntrustedEvents: false })
    .withBody(BODY)
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await interact(page)
      await flushEvents()

      expect(intakeRegistry.rumActionEvents.length).toBeGreaterThan(0)
      intakeRegistry.rumActionEvents.forEach((event) => {
        expect(getActionDd(event)?.pointer).toBeUndefined()
        expect(getActionDd(event)?.signals).toBeUndefined()
      })
    })
})
