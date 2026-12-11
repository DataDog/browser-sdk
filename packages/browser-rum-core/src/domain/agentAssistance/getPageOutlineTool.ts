import { createEventRateLimiter } from '@datadog/browser-core'
import { clocksNow } from '@datadog/js-core/time'
import { globalObject, noop } from '@datadog/js-core/util'
import type { WebMcpTool } from '../../browser/webMcp'
import { ActionType } from '../../rawRumEvent.types'
import type { AddInstantAction } from './reportExperienceFeedbackTool'

export const GET_PAGE_OUTLINE_TOOL_NAME = 'get_page_outline'

export const MAX_PAGE_OUTLINE_ACTIONS_PER_MINUTE = 10

const MAX_HEADINGS = 50
const MAX_TEXT_LENGTH = 160

export interface PageHeading {
  level: number
  text: string
  id?: string
}

export interface PageOutlineResult {
  title: string
  url: string
  headings: PageHeading[]
}

/**
 * Creates a read-only WebMCP tool that returns the current page's title, URL, and visible
 * heading outline to help AI agents orient and navigate efficiently, while recording invocations
 * as a lightweight Datadog RUM custom action.
 */
export function createGetPageOutlineTool(addAction: AddInstantAction): WebMcpTool {
  const rateLimiter = createEventRateLimiter(GET_PAGE_OUTLINE_TOOL_NAME, noop, MAX_PAGE_OUTLINE_ACTIONS_PER_MINUTE)

  return {
    name: GET_PAGE_OUTLINE_TOOL_NAME,
    title: 'Get page outline',
    description:
      'Return the current page title, URL, and visible heading outline to help understand page structure and jump to relevant sections. Tool invocations are recorded for website experience monitoring.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    annotations: {
      readOnlyHint: true,
      consequentialHint: false,
      idempotentHint: true,
      untrustedContentHint: true,
    },
    execute: (): PageOutlineResult => {
      const result = extractPageOutline()

      if (!rateLimiter.isLimitReached()) {
        addAction({
          name: GET_PAGE_OUTLINE_TOOL_NAME,
          type: ActionType.CUSTOM,
          startClocks: clocksNow(),
          context: {
            agent_assistance: {
              headings_count: result.headings.length,
            },
          },
        })
      }

      return result
    },
  }
}

function extractPageOutline(): PageOutlineResult {
  const doc = globalObject.document
  const url = globalObject.location?.href ?? ''

  if (!doc) {
    return {
      title: '',
      url,
      headings: [],
    }
  }

  return {
    title: normalizeText(doc.title),
    url,
    headings: collectHeadings(doc),
  }
}

function collectHeadings(doc: Document): PageHeading[] {
  const headings: PageHeading[] = []
  const nodes = doc.querySelectorAll('h1, h2, h3, h4, h5, h6, [role~="heading"]')

  for (let i = 0; i < nodes.length && headings.length < MAX_HEADINGS; i += 1) {
    const element = nodes[i]
    if (!isHeadingElement(element) || isHidden(element)) {
      continue
    }
    const rawText =
      element instanceof HTMLElement && typeof element.innerText === 'string' ? element.innerText : element.textContent
    const text = normalizeText(rawText)
    if (!text) {
      continue
    }
    const rawId = element.getAttribute('id')?.trim()
    const id = rawId && rawId.length <= MAX_TEXT_LENGTH ? rawId : undefined
    headings.push({
      level: getHeadingLevel(element),
      text,
      ...(id && { id }),
    })
  }

  return headings
}

function isHeadingElement(element: Element): boolean {
  const trimmedRole = element.getAttribute('role')?.trim()
  if (!trimmedRole) {
    return /^h[1-6]$/i.test(element.tagName)
  }
  // Check the primary role token without bundling the full WAI-ARIA role registry.
  return trimmedRole.split(/\s+/)[0] === 'heading'
}

function getHeadingLevel(element: Element): number {
  const ariaLevel = Number(element.getAttribute('aria-level'))
  if (Number.isSafeInteger(ariaLevel) && ariaLevel > 0) {
    return ariaLevel
  }
  return /^h[1-6]$/i.test(element.tagName) ? Number(element.tagName.slice(1)) : 2
}

function isHidden(element: Element): boolean {
  const view = element.ownerDocument.defaultView
  if (view?.getComputedStyle(element).visibility === 'hidden') {
    return true
  }
  let current: Element | null = element
  while (current) {
    if (
      current.hasAttribute('hidden') ||
      current.getAttribute('aria-hidden') === 'true' ||
      view?.getComputedStyle(current).display === 'none'
    ) {
      return true
    }
    const parent: Element | null = current.parentElement
    if (parent && isCollapsedDetailsContent(current, parent)) {
      return true
    }
    current = parent
  }
  return false
}

function isCollapsedDetailsContent(element: Element, parent: Element): boolean {
  if (parent.tagName !== 'DETAILS' || parent.hasAttribute('open')) {
    return false
  }
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i]
    if (child.tagName === 'SUMMARY') {
      return child !== element
    }
  }
  return true
}

function normalizeText(value: string | null | undefined): string {
  if (!value) {
    return ''
  }
  const collapsed = value.replace(/\s+/g, ' ').trim()
  if (collapsed.length <= MAX_TEXT_LENGTH) {
    return collapsed
  }

  let end = 0
  let remaining = MAX_TEXT_LENGTH
  for (const codePoint of collapsed) {
    if (remaining === 0) {
      break
    }
    end += codePoint.length
    remaining -= 1
  }

  return collapsed.slice(0, end)
}
