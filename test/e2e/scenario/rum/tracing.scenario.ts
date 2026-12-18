import { test, expect } from '@playwright/test'
import type { IntakeRegistry } from '../../lib/framework'
import { createTest } from '../../lib/framework'

const DOCUMENT_TRACE_ID = '0af7651916cd43dd8448eb211c80319c'
const DOCUMENT_SPAN_ID = 'b7ad6b7169203331'

test.describe('tracing', () => {
  createTest('trace xhr')
    .withRum({ service: 'service', allowedTracingUrls: ['LOCATION_ORIGIN'] })
    .run(async ({ intakeRegistry, sendXhr, flushEvents }) => {
      const rawHeaders = await sendXhr('/headers', [
        ['x-foo', 'bar'],
        ['x-foo', 'baz'],
      ])
      const headers = parseHeaders(rawHeaders)
      checkRequestHeaders(headers)
      expect(headers['x-foo']).toBe('bar, baz')
      await flushEvents()
      checkTraceAssociatedToRumEvent(intakeRegistry)
    })

  createTest('trace fetch')
    .withRum({ service: 'service', allowedTracingUrls: ['LOCATION_ORIGIN'] })
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      const rawHeaders = await page.evaluate(() =>
        window
          .fetch('/headers', {
            headers: [
              ['x-foo', 'bar'],
              ['x-foo', 'baz'],
            ],
          })
          .then((response) => response.text())
          .catch(() => new Error('Fetch request failed!'))
      )
      const headers = parseHeaders(rawHeaders)
      checkRequestHeaders(headers)
      expect(headers['x-foo']).toBe('bar, baz')
      await flushEvents()
      checkTraceAssociatedToRumEvent(intakeRegistry)
    })

  createTest('trace fetch with Request argument')
    .withRum({ service: 'service', allowedTracingUrls: ['LOCATION_ORIGIN'] })
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      const rawHeaders = await page.evaluate(() =>
        window
          .fetch(new Request('/headers', { headers: { 'x-foo': 'bar, baz' } }))
          .then((response) => response.text())
          .catch(() => new Error('Fetch request failed!'))
      )
      const headers = parseHeaders(rawHeaders)
      checkRequestHeaders(headers)
      expect(headers['x-foo']).toBe('bar, baz')
      await flushEvents()
      checkTraceAssociatedToRumEvent(intakeRegistry)
    })

  createTest('trace single argument fetch')
    .withRum({ service: 'service', allowedTracingUrls: ['LOCATION_ORIGIN'] })
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      const rawHeaders = await page.evaluate(() =>
        window
          .fetch('/headers')
          .then((response) => response.text())
          .catch(() => new Error('Fetch request failed!'))
      )
      const headers = parseHeaders(rawHeaders)
      checkRequestHeaders(headers)
      await flushEvents()
      checkTraceAssociatedToRumEvent(intakeRegistry)
    })

  createTest('propagate trace baggage with user and account')
    .withRum({
      service: 'service',
      allowedTracingUrls: ['LOCATION_ORIGIN'],
      enableExperimentalFeatures: ['user_account_trace_header'],
    })
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        window.DD_RUM!.setUser({ id: 'p1745' })
        window.DD_RUM!.setAccount({ id: 'c9wpq8xrvd9t' })
      })
      const rawHeaders = await page.evaluate(() =>
        window
          .fetch('/headers')
          .then((response) => response.text())
          .catch(() => new Error('Fetch request failed!'))
      )
      const headers = parseHeaders(rawHeaders)
      checkRequestHeaders(headers)
      expect(headers['baggage']).toMatch(/user\.id=p1745/)
      expect(headers['baggage']).toMatch(/account\.id=c9wpq8xrvd9t/)
      await flushEvents()
      checkTraceAssociatedToRumEvent(intakeRegistry)
    })

  createTest('do not propagate trace baggage when disabled')
    .withRum({
      service: 'service',
      allowedTracingUrls: ['LOCATION_ORIGIN'],
      propagateTraceBaggage: false,
    })
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      const rawHeaders = await page.evaluate(() =>
        window
          .fetch('/headers')
          .then((response) => response.text())
          .catch(() => new Error('Fetch request failed!'))
      )
      const headers = parseHeaders(rawHeaders)
      checkRequestHeaders(headers, { withBaggage: false })
      await flushEvents()
      checkTraceAssociatedToRumEvent(intakeRegistry)
    })

  createTest('use the trace context sent by the server for the initial document')
    .withRum()
    .withDocumentHeaders(() => ({
      'Server-Timing': `traceparent;desc="00-${DOCUMENT_TRACE_ID}-${DOCUMENT_SPAN_ID}-01", dd-trace-time;desc="${Date.now()}"`,
    }))
    .run(async ({ intakeRegistry, flushEvents }) => {
      await flushEvents()
      const documentEvents = intakeRegistry.rumResourceEvents.filter((event) => event.resource.type === 'document')
      expect(documentEvents).toHaveLength(1)
      expect(documentEvents[0]._dd.trace_id).toBe(DOCUMENT_TRACE_ID)
      expect(documentEvents[0]._dd.span_id).toBe(BigInt(`0x${DOCUMENT_SPAN_ID}`).toString(10))
    })

  interface ParsedHeaders {
    [key: string]: string
  }

  function parseHeaders(rawHeaders: string | Error): ParsedHeaders {
    expect(rawHeaders).not.toBeInstanceOf(Error)

    if (rawHeaders instanceof Error) {
      return {}
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return JSON.parse(rawHeaders)
  }

  // By default, we send both Datadog and W3C tracecontext headers, and baggage with session.id
  function checkRequestHeaders(
    headers: ParsedHeaders,
    { withBaggage }: { withBaggage: boolean } = { withBaggage: true }
  ) {
    expect(headers['x-datadog-trace-id']).toMatch(/\d+/)
    expect(headers['x-datadog-origin']).toBe('rum')
    expect(headers['traceparent']).toMatch(/^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
    if (withBaggage) {
      expect(headers['baggage']).toMatch(/session\.id=\S+/)
    } else {
      expect(headers['baggage']).toBeUndefined()
    }
  }

  function checkTraceAssociatedToRumEvent(intakeRegistry: IntakeRegistry) {
    const requests = intakeRegistry.rumResourceEvents.filter(
      (event) => event.resource.type === 'xhr' || event.resource.type === 'fetch'
    )
    expect(requests).toHaveLength(1)
    expect(requests[0]._dd.trace_id).toMatch(/\d+/)
    expect(requests[0]._dd.span_id).toMatch(/\d+/)
    expect(requests[0].resource.id).toBeDefined()
  }
})
