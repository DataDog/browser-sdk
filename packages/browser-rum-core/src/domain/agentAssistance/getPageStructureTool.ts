import { createEventRateLimiter } from '@datadog/browser-core'
import { clocksNow } from '@datadog/js-core/time'
import { globalObject, noop } from '@datadog/js-core/util'
import type { WebMcpTool } from '../../browser/webMcp'
import { ActionType } from '../../rawRumEvent.types'
import type { AddInstantAction } from './reportExperienceFeedbackTool'

export const GET_PAGE_STRUCTURE_TOOL_NAME = 'get_page_structure'

export const MAX_PAGE_STRUCTURE_ACTIONS_PER_MINUTE = 10

const MAX_HEADINGS = 50
const MAX_LANDMARKS = 20
const MAX_FORMS = 20
const MAX_FORM_FIELDS = 20
const MAX_LINKS = 50
const MAX_TEXT_LENGTH = 160
const MAX_HREF_LENGTH = 300

const LANDMARK_SELECTOR =
  'main, nav, header, footer, aside, [role="main"], [role="navigation"], [role="banner"], [role="contentinfo"], [role="search"], [role="complementary"]'

const IMPLICIT_LANDMARK_ROLES: Record<string, string> = {
  MAIN: 'main',
  NAV: 'navigation',
  HEADER: 'banner',
  FOOTER: 'contentinfo',
  ASIDE: 'complementary',
}

export interface PageHeading {
  level: number
  text: string
  id?: string
}

export interface PageLandmark {
  role: string
  label?: string
}

export interface PageForm {
  name?: string
  action?: string
  method: string
  fields: string[]
}

export interface PageLink {
  text: string
  href: string
}

export interface PageStructureResult {
  title: string
  url: string
  headings: PageHeading[]
  landmarks: PageLandmark[]
  forms: PageForm[]
  links: PageLink[]
}

/**
 * Creates a read-only WebMCP tool that returns a compact structural overview of the current page
 * (title, URL, headings, ARIA landmarks, forms, and links) to help AI agents navigate efficiently,
 * while recording invocations as a lightweight Datadog RUM custom action.
 */
export function createGetPageStructureTool(addAction: AddInstantAction): WebMcpTool {
  const rateLimiter = createEventRateLimiter(GET_PAGE_STRUCTURE_TOOL_NAME, noop, MAX_PAGE_STRUCTURE_ACTIONS_PER_MINUTE)

  return {
    name: GET_PAGE_STRUCTURE_TOOL_NAME,
    title: 'Get page structure',
    description:
      'Return a compact structured overview of the current page — title, URL, headings, ARIA landmarks, forms, and links — to help understand page layout and navigate efficiently. Tool invocations are recorded for website experience monitoring.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    annotations: {
      readOnlyHint: true,
      consequentialHint: false,
      idempotentHint: true,
    },
    execute: (): PageStructureResult => {
      const result = extractPageStructure()

      if (!rateLimiter.isLimitReached()) {
        addAction({
          name: GET_PAGE_STRUCTURE_TOOL_NAME,
          type: ActionType.CUSTOM,
          startClocks: clocksNow(),
          context: {
            agent_assistance: {
              headings_count: result.headings.length,
              landmarks_count: result.landmarks.length,
              forms_count: result.forms.length,
              links_count: result.links.length,
            },
          },
        })
      }

      return result
    },
  }
}

function extractPageStructure(): PageStructureResult {
  const doc = globalObject.document
  const url = normalizeText(globalObject.location?.href, MAX_HREF_LENGTH)

  if (!doc) {
    return {
      title: '',
      url,
      headings: [],
      landmarks: [],
      forms: [],
      links: [],
    }
  }

  return {
    title: normalizeText(doc.title),
    url,
    headings: collectHeadings(doc),
    landmarks: collectLandmarks(doc),
    forms: collectForms(doc),
    links: collectLinks(doc),
  }
}

function collectHeadings(doc: Document): PageHeading[] {
  const headings: PageHeading[] = []
  const nodes = doc.querySelectorAll('h1, h2, h3, h4, h5, h6')

  for (let i = 0; i < nodes.length && headings.length < MAX_HEADINGS; i += 1) {
    const element = nodes[i]
    if (isHidden(element)) {
      continue
    }
    const text = normalizeText(element.textContent)
    if (!text) {
      continue
    }
    const id = normalizeText(element.id)
    headings.push({
      level: Number(element.tagName.slice(1)),
      text,
      ...(id && { id }),
    })
  }

  return headings
}

function collectLandmarks(doc: Document): PageLandmark[] {
  const landmarks: PageLandmark[] = []
  const nodes = doc.querySelectorAll(LANDMARK_SELECTOR)

  for (let i = 0; i < nodes.length && landmarks.length < MAX_LANDMARKS; i += 1) {
    const element = nodes[i]
    if (isHidden(element)) {
      continue
    }
    const role = normalizeText(element.getAttribute('role')) || IMPLICIT_LANDMARK_ROLES[element.tagName]
    if (!role) {
      continue
    }
    const label = normalizeText(element.getAttribute('aria-label'))
    landmarks.push({
      role,
      ...(label && { label }),
    })
  }

  return landmarks
}

function collectForms(doc: Document): PageForm[] {
  const forms: PageForm[] = []
  const nodes = doc.querySelectorAll('form')

  for (let i = 0; i < nodes.length && forms.length < MAX_FORMS; i += 1) {
    const form = nodes[i]
    if (isHidden(form)) {
      continue
    }
    const name = normalizeText(form.getAttribute('name') || form.getAttribute('aria-label') || form.getAttribute('id'))
    const action = normalizeText(form.getAttribute('action'), MAX_HREF_LENGTH)
    const method = normalizeText(form.getAttribute('method')).toUpperCase() || 'GET'
    const fields: string[] = []
    const controls = form.querySelectorAll('input, select, textarea, button')

    for (let j = 0; j < controls.length && fields.length < MAX_FORM_FIELDS; j += 1) {
      const control = controls[j]
      if (isHidden(control) || control.getAttribute('type')?.toLowerCase() === 'hidden') {
        continue
      }
      const fieldLabel = normalizeText(
        control.getAttribute('name') ||
          control.getAttribute('aria-label') ||
          control.getAttribute('placeholder') ||
          control.getAttribute('type') ||
          control.tagName.toLowerCase()
      )
      if (fieldLabel) {
        fields.push(fieldLabel)
      }
    }

    forms.push({
      ...(name && { name }),
      ...(action && { action }),
      method,
      fields,
    })
  }

  return forms
}

function collectLinks(doc: Document): PageLink[] {
  const links: PageLink[] = []
  const nodes = doc.querySelectorAll('a[href]')

  for (let i = 0; i < nodes.length && links.length < MAX_LINKS; i += 1) {
    const element = nodes[i]
    if (isHidden(element)) {
      continue
    }
    const href = normalizeText(element.getAttribute('href'), MAX_HREF_LENGTH)
    if (!href || href.toLowerCase().startsWith('javascript:')) {
      continue
    }
    const text = normalizeText(element.textContent) || normalizeText(element.getAttribute('aria-label'))
    if (!text) {
      continue
    }
    links.push({ text, href })
  }

  return links
}

function isHidden(element: Element): boolean {
  let current: Element | null = element
  while (current) {
    if (current.hasAttribute('hidden') || current.getAttribute('aria-hidden') === 'true') {
      return true
    }
    current = current.parentElement
  }
  return false
}

function normalizeText(value: string | null | undefined, maxLength = MAX_TEXT_LENGTH): string {
  if (!value) {
    return ''
  }
  const collapsed = value.replace(/\s+/g, ' ').trim()
  return collapsed.length <= maxLength ? collapsed : collapsed.slice(0, maxLength)
}
