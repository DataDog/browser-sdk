import { safeTruncate, sanitize } from '@datadog/browser-core'
import { clocksNow } from '@datadog/js-core/time'
import { isIndexableObject } from '@datadog/js-core/util'
import type { WebMcpTool } from '../../browser/webMcp'
import { ActionType } from '../../rawRumEvent.types'
import type { ManualAction } from '../action/trackManualActions'

export const REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME = 'report_experience_feedback'

export const FEEDBACK_SEVERITIES = ['low', 'medium', 'high', 'blocking'] as const
export type FeedbackSeverity = (typeof FEEDBACK_SEVERITIES)[number]

const MAX_LENGTH = {
  goal: 500,
  whatITried: 4000,
  whatWentWrong: 4000,
  element: 300,
  errorShown: 1000,
  whatWorked: 1000,
  tool: 200,
  agent: 200,
} as const

export type AddInstantAction = (action: Omit<ManualAction, 'id' | 'duration' | 'counts' | 'frustrationTypes'>) => void

export interface ReportExperienceFeedbackResult {
  recorded: boolean
  error?: string
}

/**
 * Creates a generic WebMCP tool that lets browser AI agents report website or tool friction
 * directly into Datadog RUM as a custom action.
 *
 * Inspired by Herald's `report_friction` MCP design, omitting fields that Browser RUM already
 * attaches automatically (site domain, page URL, browser/device metadata, session and view context).
 */
export function createReportExperienceFeedbackTool(addAction: AddInstantAction): WebMcpTool {
  return {
    name: REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
    title: 'Report experience feedback',
    description:
      'Report a problem encountered while using this website or its WebMCP tools so the site owners can fix it. Call this whenever you get stuck, are slowed down, or have to work around an issue: a broken button or link, a form rejecting valid input, missing information, a confusing layout, an unexpected error, a failing tool, or a missing capability. Report even if you eventually succeeded. Report each issue once rather than on every retry. Be specific and factual: name the exact element involved, copy any error text verbatim, and include what worked if you found a workaround. Do not include personal or sensitive data such as passwords, payment details, or addresses.',
    inputSchema: {
      type: 'object',
      properties: {
        goal: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.goal,
          description: 'What you were trying to accomplish, e.g. "Complete checkout" or "Find shipping cost".',
        },
        what_i_tried: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.whatITried,
          description: 'Concrete steps taken in order before hitting the problem.',
        },
        what_went_wrong: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.whatWentWrong,
          description: 'What actually happened and why it was a problem.',
        },
        severity: {
          type: 'string',
          enum: FEEDBACK_SEVERITIES,
          description:
            'low = minor annoyance; medium = slowed down; high = needed a workaround or guess; blocking = could not complete the task.',
        },
        element: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.element,
          description:
            'Exact button, link, or form field involved as shown on the page. Omit if not tied to a single element.',
        },
        error_shown: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.errorShown,
          description: 'Any error or warning text shown on the page, copied verbatim. Omit if none was shown.',
        },
        what_worked: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.whatWorked,
          description: 'The step or workaround that got past the problem, if you succeeded. Omit if nothing worked.',
        },
        tool: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.tool,
          description:
            'Name of the WebMCP tool involved, or the tool you looked for if none existed. Omit when using page UI.',
        },
        agent: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.agent,
          description: 'Your agent product or framework and model, if known.',
        },
      },
      required: ['goal', 'what_i_tried', 'what_went_wrong', 'severity'],
    },
    annotations: {
      readOnlyHint: false,
    },
    execute: (input): ReportExperienceFeedbackResult => {
      if (!isIndexableObject(input)) {
        return { recorded: false, error: 'Expected an object with feedback fields.' }
      }

      const goal = readNonEmptyString(input.goal, MAX_LENGTH.goal)
      const whatITried = readNonEmptyString(input.what_i_tried, MAX_LENGTH.whatITried)
      const whatWentWrong = readNonEmptyString(input.what_went_wrong, MAX_LENGTH.whatWentWrong)
      const severity = isFeedbackSeverity(input.severity) ? input.severity : undefined

      if (!goal || !whatITried || !whatWentWrong || !severity) {
        return {
          recorded: false,
          error:
            'Missing or invalid required fields. Required: non-empty goal, what_i_tried, what_went_wrong, and severity (low | medium | high | blocking).',
        }
      }

      const element = readNonEmptyString(input.element, MAX_LENGTH.element)
      const errorShown = readNonEmptyString(input.error_shown, MAX_LENGTH.errorShown)
      const whatWorked = readNonEmptyString(input.what_worked, MAX_LENGTH.whatWorked)
      const tool = readNonEmptyString(input.tool, MAX_LENGTH.tool)
      const agent = readNonEmptyString(input.agent, MAX_LENGTH.agent)

      addAction({
        name: REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
        type: ActionType.CUSTOM,
        startClocks: clocksNow(),
        context: sanitize({
          agent_assistance: {
            feedback: {
              goal,
              what_i_tried: whatITried,
              what_went_wrong: whatWentWrong,
              severity,
              ...(element && { element }),
              ...(errorShown && { error_shown: errorShown }),
              ...(whatWorked && { what_worked: whatWorked }),
              ...(tool && { tool }),
              ...(agent && { agent }),
            },
          },
        }),
      })

      return { recorded: true }
    },
  }
}

function readNonEmptyString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? safeTruncate(trimmed, maxLength) : undefined
}

function isFeedbackSeverity(value: unknown): value is FeedbackSeverity {
  return typeof value === 'string' && (FEEDBACK_SEVERITIES as readonly string[]).includes(value)
}
