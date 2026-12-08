import { expect } from '@playwright/test'
import { createTest } from '../../lib/framework'

createTest('send a failed manual resource and its structured network error once')
  .withRum({ trackResources: false })
  .withRumSlim()
  .run(async ({ page, intakeRegistry, flushEvents }) => {
    await page.evaluate(() => {
      const rum = window.DD_RUM!
      rum.startResource('https://example.com/api/save', {
        method: 'POST',
        resourceKey: 'save-42',
        context: { level: 'forest' },
      })
      rum.stopResourceWithError('https://example.com/api/save', 'Connection refused', {
        resourceKey: 'save-42',
        statusCode: 503,
        type: 'IOException',
        stack: 'Game.Client.Save () (at Assets/Client.cs:42)',
        fingerprint: 'save-failure',
        context: { attempt: 2 },
      })
      rum.stopResourceWithError('https://example.com/api/save', 'duplicate', { resourceKey: 'save-42' })
      rum.stopResourceWithError('https://example.com/missing', 'missing start')
    })
    await flushEvents()
    const resources = intakeRegistry.rumResourceEvents.filter(
      (event) => event.resource.url === 'https://example.com/api/save'
    )
    expect(resources).toHaveLength(1)
    expect(resources[0]).toMatchObject({
      resource: { method: 'POST', status_code: 503 },
      context: { level: 'forest', attempt: 2 },
    })
    expect(resources[0].resource.duration).toBeGreaterThanOrEqual(0)
    expect(intakeRegistry.rumErrorEvents).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents[0]).toMatchObject({
      error: {
        message: 'Connection refused',
        type: 'IOException',
        source: 'network',
        stack: 'Game.Client.Save () (at Assets/Client.cs:42)',
        fingerprint: 'save-failure',
        resource: { url: 'https://example.com/api/save', method: 'POST', status_code: 503 },
      },
      context: { level: 'forest', attempt: 2 },
    })
  })

createTest('apply beforeSend to resource errors without losing the stopped resource')
  .withRum({ trackResources: false })
  .withRumSlim()
  .withRumInit((configuration) => {
    configuration.beforeSend = (event) => event.type !== 'error'
    window.DD_RUM!.init(configuration)
  })
  .run(async ({ page, intakeRegistry, flushEvents }) => {
    await page.evaluate(() => {
      window.DD_RUM!.startResource('https://example.com/api/load', { method: 'GET' })
      window.DD_RUM!.stopResourceWithError('https://example.com/api/load', 'Connection refused')
    })
    await flushEvents()
    expect(
      intakeRegistry.rumResourceEvents.filter((event) => event.resource.url === 'https://example.com/api/load')
    ).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents).toHaveLength(0)
  })
