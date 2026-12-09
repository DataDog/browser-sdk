import { expect } from '@playwright/test'
import { createTest } from '../../lib/framework'

createTest('associate an error with an already stopped manual resource')
  .withRum({ trackResources: false })
  .withRumSlim()
  .run(async ({ page, intakeRegistry, flushEvents }) => {
    const resource = await page.evaluate(() => {
      const rum = window.DD_RUM!
      rum.startResource('https://example.com/api/save', {
        method: 'POST',
        resourceKey: 'save-42',
        context: { level: 'forest' },
      })
      const resource = rum.stopResource('https://example.com/api/save', {
        resourceKey: 'save-42',
        statusCode: 503,
        type: 'fetch',
        size: 42,
        context: { region: 'eu' },
      })
      rum.addError(
        Object.assign(new TypeError('Connection refused'), {
          dd_fingerprint: 'save-failure',
          dd_context: { retryable: true },
        }),
        { attempt: 2 },
        { resource }
      )
      rum.stopResource('https://example.com/api/save', { resourceKey: 'save-42' })
      return resource
    })
    expect(resource).toEqual({ url: 'https://example.com/api/save', method: 'POST', statusCode: 503 })
    await flushEvents()
    const resources = intakeRegistry.rumResourceEvents.filter(
      (event) => event.resource.url === 'https://example.com/api/save'
    )
    expect(resources).toHaveLength(1)
    expect(resources[0]).toMatchObject({
      resource: { method: 'POST', status_code: 503, type: 'fetch', size: 42 },
      context: { level: 'forest', region: 'eu' },
    })
    expect(resources[0].resource.duration).toBeGreaterThanOrEqual(0)
    expect(resources[0].context).not.toHaveProperty('attempt')
    expect(intakeRegistry.rumErrorEvents).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents[0]).toMatchObject({
      error: {
        message: 'Connection refused',
        type: 'TypeError',
        source: 'network',
        stack: expect.stringContaining('TypeError: Connection refused'),
        handling_stack: expect.stringContaining('HandlingStack: error'),
        fingerprint: 'save-failure',
        resource: { url: 'https://example.com/api/save', method: 'POST', status_code: 503 },
      },
      context: { retryable: true, attempt: 2 },
    })
    expect(intakeRegistry.rumErrorEvents[0].context).not.toHaveProperty('level')
  })

createTest('compose stopping a resource and adding its error in the public API')
  .withRum({ trackResources: false })
  .withRumSlim()
  .run(async ({ page, intakeRegistry, flushEvents }) => {
    await page.evaluate(() => {
      const rum = window.DD_RUM!
      rum.startResource('https://example.com/api/wrapped', { method: 'POST', context: { level: 'forest' } })
      rum.stopResourceWithError('https://example.com/api/wrapped', {
        statusCode: 503,
        context: { region: 'eu' },
        error: new Error('Connection refused'),
        errorContext: { attempt: 2 },
      })
    })
    await flushEvents()
    const resources = intakeRegistry.rumResourceEvents.filter(
      (event) => event.resource.url === 'https://example.com/api/wrapped'
    )
    expect(resources).toHaveLength(1)
    expect(resources[0]).toMatchObject({
      resource: { method: 'POST', status_code: 503 },
      context: { level: 'forest', region: 'eu' },
    })
    expect(resources[0].context).not.toHaveProperty('attempt')
    expect(intakeRegistry.rumErrorEvents).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents[0]).toMatchObject({
      error: {
        message: 'Connection refused',
        source: 'network',
        resource: { url: 'https://example.com/api/wrapped', method: 'POST', status_code: 503 },
      },
      context: { attempt: 2 },
    })
    expect(intakeRegistry.rumErrorEvents[0].context).not.toHaveProperty('level')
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
      window.DD_RUM!.stopResourceWithError('https://example.com/api/load', {
        statusCode: 0,
        error: new Error('Connection refused'),
      })
    })
    await flushEvents()
    expect(
      intakeRegistry.rumResourceEvents.filter((event) => event.resource.url === 'https://example.com/api/load')
    ).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents).toHaveLength(0)
  })

createTest('buffer stops before init without returning deferred resource details')
  .withRum({ trackResources: false })
  .withRumSlim()
  .withRumInit((configuration) => {
    const rum = window.DD_RUM!
    rum.startResource('https://example.com/api/early', { method: 'POST', resourceKey: 'early' })
    const resource = rum.stopResource('https://example.com/api/early', { resourceKey: 'early', statusCode: 503 })
    rum.addError(new Error('early failure'), { attempt: 2, resourceAvailable: resource !== undefined }, { resource })
    const missing = rum.stopResource('https://example.com/missing')
    rum.addError(new Error('missing resource'), undefined, { resource: missing })
    rum.addError(new Error('custom error'), { resource: { url: '/somewhere', method: 'POST', statusCode: 418 } })
    rum.init(configuration)
  })
  .run(async ({ intakeRegistry, flushEvents }) => {
    await flushEvents()
    expect(
      intakeRegistry.rumResourceEvents.filter((event) => event.resource.url === 'https://example.com/api/early')
    ).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents).toHaveLength(3)
    expect(intakeRegistry.rumErrorEvents[0]).toMatchObject({
      error: {
        message: 'early failure',
        source: 'custom',
      },
      context: { attempt: 2, resourceAvailable: false },
    })
    expect(intakeRegistry.rumErrorEvents[0].error.resource).toBeUndefined()
    expect(intakeRegistry.rumErrorEvents[1].error).toMatchObject({ message: 'missing resource', source: 'custom' })
    expect(intakeRegistry.rumErrorEvents[1].error.resource).toBeUndefined()
    expect(intakeRegistry.rumErrorEvents[2]).toMatchObject({
      error: { message: 'custom error', source: 'custom' },
      context: { resource: { url: '/somewhere', method: 'POST', statusCode: 418 } },
    })
    expect(intakeRegistry.rumErrorEvents[2].error.resource).toBeUndefined()
  })
