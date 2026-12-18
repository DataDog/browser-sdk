import { describe, expect, it } from 'vitest'
import type { TimeStamp } from '@datadog/js-core/time'
import { getTimeOrigin } from '@datadog/js-core/time'
import {
  createDocumentTraceData,
  findTraceComment,
  getDocumentTraceContext,
  getDocumentTraceDataFromMeta,
  getDocumentTraceDataFromServerTiming,
  INITIAL_DOCUMENT_OUTDATED_TRACE_ID_THRESHOLD,
} from './getDocumentTraceId'

const HTML_DOCTYPE = '\n<!DOCTYPE html>\n'
const HTML_CONTENT = '\n<html><head></head><body></body></html>\n'
const NETWORK_LOAD = { transferSize: 1234, decodedBodySize: 1000 }

describe('getDocumentTraceContext', () => {
  it('gets a trace id found from a document comment', () => {
    expect(
      getDocumentTraceContext(
        createDocument(
          `<!-- DATADOG;trace-id=foo;trace-time=${getTimeOrigin()} -->
          ${HTML_DOCTYPE}
          <html>
            <head>
            </head>
            <body>
            </body>
          </html>`
        ),
        NETWORK_LOAD
      )?.traceId
    ).toEqual('foo')
  })

  it('gets a trace id found from meta tags', () => {
    expect(
      getDocumentTraceContext(
        createDocument(
          `${HTML_DOCTYPE}
          <html>
            <head>
              <meta name="dd-trace-id" content="foo" />
              <meta name="dd-trace-time" content="${getTimeOrigin()}" />
            </head>
            <body>
            </body>
          </html>`
        ),
        NETWORK_LOAD
      )?.traceId
    ).toEqual('foo')
  })

  it('uses the meta strategy in priority', () => {
    expect(
      getDocumentTraceContext(
        createDocument(
          `<!-- DATADOG;trace-id=comment;trace-time=${getTimeOrigin()} -->
          ${HTML_DOCTYPE}
          <html>
            <head>
              <meta name="dd-trace-id" content="meta" />
              <meta name="dd-trace-time" content="${getTimeOrigin()}" />
            </head>
            <body>
            </body>
          </html>`
        ),
        NETWORK_LOAD
      )?.traceId
    ).toEqual('meta')
  })

  it('returns undefined if nothing is present', () => {
    expect(getDocumentTraceContext(createDocument(HTML_DOCTYPE + HTML_CONTENT), NETWORK_LOAD)).toEqual(undefined)
  })

  it('ignores the trace id if it has been created too long ago', () => {
    expect(
      getDocumentTraceContext(
        createDocument(`<!-- DATADOG;trace-id=foo;trace-time=${
          getTimeOrigin() - INITIAL_DOCUMENT_OUTDATED_TRACE_ID_THRESHOLD
        } -->
          ${HTML_DOCTYPE}
          <html>
            <head>
            </head>
            <body>
            </body>
          </html>`),
        NETWORK_LOAD
      )
    ).toBe(undefined)
  })
})

describe('getDocumentTraceDataFromMeta', () => {
  it('gets data from meta', () => {
    expect(
      getDocumentTraceDataFromMeta(
        createDocument(
          `${HTML_DOCTYPE}
          <html>
            <head>
              <meta name="dd-trace-id" content="123" />
              <meta name="dd-trace-time" content="456" />
            </head>
            <body>
            </body>
          </html>`
        )
      )
    ).toEqual({ traceId: '123', traceTime: 456 as TimeStamp })
  })

  it('returns undefined if a meta is missing', () => {
    expect(
      getDocumentTraceDataFromMeta(
        createDocument(
          `${HTML_DOCTYPE}
          <html>
            <head>
              <meta name="dd-trace-id" content="123" />
            </head>
            <body>
            </body>
          </html>`
        )
      )
    ).toEqual(undefined)
  })
})

describe('findTraceComment', () => {
  const DATADOG_COMMENT = '\n<!-- DATADOG;foo=bar -->\n'

  it('returns undefined if no comment is present', () => {
    expect(findTraceComment(createDocument(HTML_DOCTYPE + HTML_CONTENT))).toBe(undefined)
  })

  it('returns undefined if no body is present', () => {
    expect(findTraceComment(createDocument(`${HTML_DOCTYPE}<html></html>`))).toBe(undefined)
  })

  it('finds a comment before the doctype', () => {
    expect(findTraceComment(createDocument(DATADOG_COMMENT + HTML_DOCTYPE + HTML_CONTENT))).toBe('foo=bar')
  })

  it('finds a comment before the HTML content', () => {
    expect(findTraceComment(createDocument(HTML_DOCTYPE + DATADOG_COMMENT + HTML_CONTENT))).toBe('foo=bar')
  })

  it('finds a comment after the HTML content', () => {
    expect(findTraceComment(createDocument(HTML_DOCTYPE + HTML_CONTENT + DATADOG_COMMENT))).toBe('foo=bar')
  })

  it('finds a comment at the end of the body', () => {
    expect(findTraceComment(createDocument(`${HTML_DOCTYPE}<html><body>${DATADOG_COMMENT}</body></html>`))).toBe(
      'foo=bar'
    )
  })

  it("doesn't match comments without the DATADOG; prefix", () => {
    expect(findTraceComment(createDocument(`${HTML_DOCTYPE}${HTML_CONTENT}<!-- foo=bar -->`))).toBe(undefined)
  })

  it("doesn't look for comments nested below the body", () => {
    expect(
      findTraceComment(createDocument(`${HTML_DOCTYPE}<html><body><div>${DATADOG_COMMENT}</div></body></html>`))
    ).toBe(undefined)
  })

  it('finds a comment surrounded by newlines', () => {
    expect(findTraceComment(createDocument(`<!--\nDATADOG;foo=bar\n-->${HTML_DOCTYPE}${HTML_CONTENT}`))).toBe('foo=bar')
  })
})

describe('createDocumentTraceData', () => {
  it('parses a trace comment', () => {
    expect(createDocumentTraceData('123', '456')).toEqual({
      traceId: '123',
      traceTime: 456 as TimeStamp,
    })
  })

  it('returns undefined if the time is not a number', () => {
    expect(createDocumentTraceData('123', '4x6')).toBe(undefined)
  })

  it('returns undefined if the time is missing', () => {
    expect(createDocumentTraceData('123', undefined)).toBe(undefined)
  })

  it('returns undefined if the trace id is missing', () => {
    expect(createDocumentTraceData(undefined, '456')).toBe(undefined)
  })

  it('returns undefined if the trace id is empty', () => {
    expect(createDocumentTraceData('', '456')).toBe(undefined)
  })
})

function createDocument(content: string) {
  return new DOMParser().parseFromString(content, 'text/html')
}

describe('getDocumentTraceDataFromServerTiming', () => {
  const TRACE_ID = '0af7651916cd43dd8448eb211c80319c'
  const PARENT_ID = 'b7ad6b7169203331'
  const SPAN_ID = BigInt(`0x${PARENT_ID}`).toString(10)

  function serverTiming(traceparent = `00-${TRACE_ID}-${PARENT_ID}-01`, name = 'traceparent') {
    return [
      { name, description: traceparent },
      { name: 'dd-trace-time', description: String(getTimeOrigin()) },
    ]
  }

  function read(metrics: Array<{ name: string; description: string }>, entry: object = NETWORK_LOAD) {
    return getDocumentTraceDataFromServerTiming({ ...entry, serverTiming: metrics })
  }

  it('reads the trace id and the reserved document span id', () => {
    expect(read(serverTiming())).toEqual({ traceId: TRACE_ID, traceTime: getTimeOrigin(), spanId: SPAN_ID })
  })

  it('accepts the W3C Trace Context Level 3 `trace` metric name', () => {
    expect(read(serverTiming(undefined, 'trace'))?.spanId).toBe(SPAN_ID)
  })

  it('uses the trace context sent right before dd-trace-time', () => {
    const other = { name: 'traceparent', description: `00-${'1'.repeat(32)}-${'1'.repeat(16)}-01` }
    expect(read([other, ...serverTiming()])?.traceId).toBe(TRACE_ID)
    expect(read([...serverTiming(), other])?.traceId).toBe(TRACE_ID)
  })

  it('ignores a traceparent without dd-trace-time, as other vendors send it with the server span id', () => {
    expect(read([{ name: 'traceparent', description: `00-${TRACE_ID}-${PARENT_ID}-01` }])).toBeUndefined()
    expect(read([{ name: 'dd-trace-time', description: '0' }])).toBeUndefined()
  })

  it('ignores a trace the server did not keep', () => {
    expect(read(serverTiming(`00-${TRACE_ID}-${PARENT_ID}-00`))).toBeUndefined()
  })

  it('ignores a malformed or invalid traceparent', () => {
    expect(read(serverTiming('not-a-traceparent'))).toBeUndefined()
    expect(read(serverTiming(`00-${TRACE_ID.toUpperCase()}-${PARENT_ID}-01`))).toBeUndefined()
    expect(read(serverTiming(`00-${'0'.repeat(32)}-${PARENT_ID}-01`))).toBeUndefined()
    expect(read(serverTiming(`00-${TRACE_ID}-${'0'.repeat(16)}-01`))).toBeUndefined()
  })

  it('ignores a document served from the browser HTTP cache', () => {
    expect(read(serverTiming(), { transferSize: 0, decodedBodySize: 1000 })).toBeUndefined()
  })

  it('accepts a revalidated document, and a browser that does not report transferSize', () => {
    expect(read(serverTiming(), { transferSize: 300, decodedBodySize: 1000, deliveryType: 'cache' })?.traceId).toBe(
      TRACE_ID
    )
    expect(read(serverTiming(), { decodedBodySize: 1000 })?.traceId).toBe(TRACE_ID)
  })

  it('takes precedence over meta tags, which are used when the header is outdated', () => {
    const document = createDocument(
      `${HTML_DOCTYPE}<html><head><meta name="dd-trace-id" content="foo" /><meta name="dd-trace-time" content="${getTimeOrigin()}" /></head><body></body></html>`
    )
    expect(getDocumentTraceContext(document, { ...NETWORK_LOAD, serverTiming: serverTiming() })?.traceId).toBe(TRACE_ID)

    const outdated = [
      { name: 'traceparent', description: `00-${TRACE_ID}-${PARENT_ID}-01` },
      { name: 'dd-trace-time', description: String(getTimeOrigin() - INITIAL_DOCUMENT_OUTDATED_TRACE_ID_THRESHOLD) },
    ]
    expect(getDocumentTraceContext(document, { ...NETWORK_LOAD, serverTiming: outdated })).toEqual({
      traceId: 'foo',
      traceTime: getTimeOrigin(),
    })
  })
})
