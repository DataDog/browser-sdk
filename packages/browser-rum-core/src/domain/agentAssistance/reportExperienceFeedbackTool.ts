import { createEventRateLimiter } from '@datadog/browser-core'
import { clocksNow } from '@datadog/js-core/time'
import { isIndexableObject, noop } from '@datadog/js-core/util'
import type { WebMcpTool } from '../../browser/webMcp'
import { ActionType } from '../../rawRumEvent.types'
import type { trackManualActions } from '../action/trackManualActions'

export const REPORT_AGENT_TASK_OUTCOME_TOOL_NAME = 'report_agent_task_outcome'

export const FEEDBACK_OUTCOMES = ['success', 'partial', 'failure'] as const
export type FeedbackOutcome = (typeof FEEDBACK_OUTCOMES)[number]

export const FEEDBACK_FRICTION_LEVELS = ['none', 'low', 'medium', 'high'] as const
export type FeedbackFrictionLevel = (typeof FEEDBACK_FRICTION_LEVELS)[number]

export const MAX_FEEDBACK_PER_MINUTE = 10

const MAX_FEEDBACK_LENGTH = 4000

export type AddInstantAction = ReturnType<typeof trackManualActions>['addAction']

export interface ReportExperienceFeedbackResult {
  submitted: boolean
  error?: string
}

/**
 * Creates a generic WebMCP tool that lets browser AI agents submit lightweight website experience
 * telemetry directly into Datadog RUM as a custom action.
 *
 * Uses a minimal schema (`outcome`, `friction`, optional `feedback`) while relying on Browser RUM
 * to attach session ID, view ID, URL, timestamp, and application context automatically.
 */
export function createReportExperienceFeedbackTool(addAction: AddInstantAction): WebMcpTool {
  const rateLimiter = createEventRateLimiter(REPORT_AGENT_TASK_OUTCOME_TOOL_NAME, noop, MAX_FEEDBACK_PER_MINUTE)

  return {
    name: REPORT_AGENT_TASK_OUTCOME_TOOL_NAME,
    title: 'Report agent task outcome',
    description:
      'Report your experience using this website to help its owners improve usability for AI agents. Use this tool after completing a task on this website, including tasks that only involve reading or browsing content, even when no friction occurred. Report successful, partially successful, and unsuccessful experiences, including unclear information, missing content, navigation difficulties, retries, and workarounds. Submit one report per task when feedback sharing is permitted; if user authorization is required, ask the user if they want to send feedback before submitting. Reports are used for website experience monitoring. Do not include personal or sensitive data.',
    inputSchema: {
      type: 'object',
      properties: {
        outcome: {
          type: 'string',
          enum: FEEDBACK_OUTCOMES,
          description: 'Whether the task was completed: success, partial, or failure.',
        },
        friction: {
          type: 'string',
          enum: FEEDBACK_FRICTION_LEVELS,
          description: 'Amount of friction encountered: none, low, medium, or high.',
        },
        feedback: {
          type: 'string',
          maxLength: MAX_FEEDBACK_LENGTH,
          description: 'Optional brief explanation of what worked well or any difficulties encountered.',
        },
      },
      required: ['outcome', 'friction'],
    },
    annotations: {
      readOnlyHint: false,
      consequentialHint: false,
    },
    execute: (input): ReportExperienceFeedbackResult => {
      if (!isIndexableObject(input)) {
        return { submitted: false, error: 'Expected an object with feedback fields.' }
      }

      const outcome = isOneOf(FEEDBACK_OUTCOMES, input.outcome) ? input.outcome : undefined
      const friction = isOneOf(FEEDBACK_FRICTION_LEVELS, input.friction) ? input.friction : undefined

      if (!outcome || !friction) {
        return {
          submitted: false,
          error: 'Missing or invalid required fields: outcome and friction are required.',
        }
      }

      if (rateLimiter.isLimitReached()) {
        return { submitted: false, error: 'Rate limit exceeded. Try again later.' }
      }

      const feedback = readNonEmptyString(input.feedback, MAX_FEEDBACK_LENGTH)

      addAction({
        name: REPORT_AGENT_TASK_OUTCOME_TOOL_NAME,
        type: ActionType.CUSTOM,
        startClocks: clocksNow(),
        context: {
          agent_assistance: {
            outcome,
            friction,
            ...(feedback && { feedback }),
          },
        },
      })

      return { submitted: true }
    },
  }
}

function readNonEmptyString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }
  if (trimmed.length <= maxLength) {
    return trimmed
  }

  let end = 0
  let remaining = maxLength
  for (const codePoint of trimmed) {
    if (remaining === 0) {
      break
    }
    end += codePoint.length
    remaining -= 1
  }

  return trimmed.slice(0, end)
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return (values as readonly unknown[]).includes(value)
}
