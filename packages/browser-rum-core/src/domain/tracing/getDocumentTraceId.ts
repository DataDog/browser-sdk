import { ONE_MINUTE, getTimeOrigin } from '@datadog/js-core/time'
import type { TimeStamp } from '@datadog/js-core/time'
import { findCommaSeparatedValue } from '@datadog/browser-core'
import { isCommentNode, isTextNode } from '../../browser/htmlDomUtils'
import type { RumPerformanceNavigationTiming } from '../../browser/performanceObservable'

export interface DocumentTraceData {
  traceId: string
  traceTime: TimeStamp
  spanId?: string
}

export const INITIAL_DOCUMENT_OUTDATED_TRACE_ID_THRESHOLD = 2 * ONE_MINUTE

export function getDocumentTraceContext(
  document: Document,
  navigationEntry: Pick<RumPerformanceNavigationTiming, 'serverTiming' | 'transferSize' | 'decodedBodySize'>
): DocumentTraceData | undefined {
  return (
    freshOrUndefined(getDocumentTraceDataFromServerTiming(navigationEntry)) ||
    freshOrUndefined(getDocumentTraceDataFromMeta(document) || getDocumentTraceDataFromComment(document))
  )
}

function freshOrUndefined(data: DocumentTraceData | undefined) {
  if (data && data.traceTime > getTimeOrigin() - INITIAL_DOCUMENT_OUTDATED_TRACE_ID_THRESHOLD) {
    return data
  }
}

const TRACEPARENT_REGEXP = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/
const INVALID_TRACE_ID = '00000000000000000000000000000000'
const INVALID_SPAN_ID = '0000000000000000'

export function getDocumentTraceDataFromServerTiming(
  navigationEntry: Pick<RumPerformanceNavigationTiming, 'serverTiming' | 'transferSize' | 'decodedBodySize'>
): DocumentTraceData | undefined {
  const serverTiming = navigationEntry.serverTiming
  if (!serverTiming || (navigationEntry.transferSize === 0 && navigationEntry.decodedBodySize)) {
    return undefined
  }

  for (let i = 1; i < serverTiming.length; i += 1) {
    const previous = serverTiming[i - 1]
    if (serverTiming[i].name === 'dd-trace-time' && (previous.name === 'traceparent' || previous.name === 'trace')) {
      return parseTraceparent(previous.description, serverTiming[i].description)
    }
  }
}

function parseTraceparent(traceparent: string, traceTime: string) {
  const match = TRACEPARENT_REGEXP.exec(traceparent)
  if (
    !match ||
    match[1] === INVALID_TRACE_ID ||
    match[2] === INVALID_SPAN_ID ||
    // eslint-disable-next-line no-bitwise
    (parseInt(match[3], 16) & 1) === 0
  ) {
    return undefined
  }
  return createDocumentTraceData(match[1], traceTime, BigInt(`0x${match[2]}`).toString(10))
}

export function getDocumentTraceDataFromMeta(document: Document): DocumentTraceData | undefined {
  const traceIdMeta = document.querySelector<HTMLMetaElement>('meta[name=dd-trace-id]')
  const traceTimeMeta = document.querySelector<HTMLMetaElement>('meta[name=dd-trace-time]')
  return createDocumentTraceData(traceIdMeta?.content, traceTimeMeta?.content)
}

export function getDocumentTraceDataFromComment(document: Document): DocumentTraceData | undefined {
  const comment = findTraceComment(document)
  if (!comment) {
    return undefined
  }
  return createDocumentTraceData(
    findCommaSeparatedValue(comment, 'trace-id'),
    findCommaSeparatedValue(comment, 'trace-time')
  )
}

export function createDocumentTraceData(
  traceId: string | undefined | null,
  rawTraceTime: string | undefined | null,
  spanId?: string
): DocumentTraceData | undefined {
  const traceTime = rawTraceTime && (Number(rawTraceTime) as TimeStamp)
  if (!traceId || !traceTime) {
    return undefined
  }

  return spanId ? { traceId, traceTime, spanId } : { traceId, traceTime }
}

export function findTraceComment(document: Document): string | undefined {
  // 1. Try to find the comment as a direct child of the document
  // Note: TSLint advises to use a 'for of', but TS doesn't allow to use 'for of' if the iterated
  // value is not an array or string (here, a NodeList).
  for (let i = 0; i < document.childNodes.length; i += 1) {
    const comment = getTraceCommentFromNode(document.childNodes[i])
    if (comment) {
      return comment
    }
  }

  // 2. If the comment is placed after the </html> tag, but have some space or new lines before or
  // after, the DOM parser will lift it (and the surrounding text) at the end of the <body> tag.
  // Try to look for the comment at the end of the <body> by by iterating over its child nodes in
  // reverse order, stopping if we come across a non-text node.
  if (document.body) {
    for (let i = document.body.childNodes.length - 1; i >= 0; i -= 1) {
      const node = document.body.childNodes[i]
      const comment = getTraceCommentFromNode(node)
      if (comment) {
        return comment
      }
      if (!isTextNode(node)) {
        break
      }
    }
  }
}

function getTraceCommentFromNode(node: Node | null) {
  if (node && isCommentNode(node)) {
    const match = /^\s*DATADOG;(.*?)\s*$/.exec(node.data)
    if (match) {
      return match[1]
    }
  }
}
