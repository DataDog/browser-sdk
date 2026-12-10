import { safeTruncate, sanitize } from '@datadog/browser-core'
import { clocksNow } from '@datadog/js-core/time'
import { isIndexableObject } from '@datadog/js-core/util'
import type { WebMcpTool } from '../../browser/webMcp'
import { ActionType } from '../../rawRumEvent.types'
import type { ManualAction } from '../action/trackManualActions'

export const REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME = 'report_experience_feedback'

export const FEEDBACK_CATEGORIES = [
  'broken_interaction',
  'form_validation',
  'missing_information',
  'navigation',
  'error',
  'tool_issue',
  'other',
] as const
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]

export const FEEDBACK_OUTCOMES = ['blocked', 'workaround', 'degraded'] as const
export type FeedbackOutcome = (typeof FEEDBACK_OUTCOMES)[number]

const MAX_LENGTH = {
  summary: 250,
  details: 4000,
  target: 300,
  observedError: 1000,
  workaround: 1000,
  agentInfo: 200,
} as const

export type AddInstantAction = (action: Omit<ManualAction, 'id' | 'duration' | 'counts' | 'frustrationTypes'>) => void

export interface ReportExperienceFeedbackResult {
  recorded: boolean
  error?: string
}

/**
 * Creates a generic WebMCP tool that lets browser AI agents report usability or execution issues
 * directly into Datadog RUM as a custom action.
 *
 * Uses RUM-native faceting fields (`category`, `outcome`, `summary`, `target`) while relying on
 * Browser RUM to attach page URL, view, session, and browser metadata automatically.
 */
export function createReportExperienceFeedbackTool(addAction: AddInstantAction): WebMcpTool {
  return {
    name: REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
    title: 'Report experience feedback',
    description:
      'Submit structured experience feedback to the site telemetry when an interaction, workflow, or WebMCP tool fails, blocks progress, or requires a workaround. Report each distinct issue once even if the task eventually succeeds. Keep entries factual and concise; never include credentials, payment details, or other personal data.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: FEEDBACK_CATEGORIES,
          description:
            'Primary issue classification: broken_interaction, form_validation, missing_information, navigation, error, tool_issue, or other.',
        },
        outcome: {
          type: 'string',
          enum: FEEDBACK_OUTCOMES,
          description:
            'Task impact: blocked (could not complete), workaround (completed via alternate steps), or degraded (completed with friction or delay).',
        },
        summary: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.summary,
          description: 'Short one-line title of the issue suitable for grouping in telemetry.',
        },
        details: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.details,
          description: 'Intended task, steps performed, and observed behavior.',
        },
        target: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.target,
          description: 'UI control label or WebMCP tool name involved, if applicable.',
        },
        observed_error: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.observedError,
          description: 'Verbatim error or warning text displayed on the page or returned by a tool.',
        },
        workaround: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.workaround,
          description: 'Alternate steps that resolved or bypassed the issue, when outcome is workaround.',
        },
        agent_info: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_LENGTH.agentInfo,
          description: 'Optional agent client, framework, and model identifier.',
        },
      },
      required: ['category', 'outcome', 'summary', 'details'],
    },
    annotations: {
      readOnlyHint: false,
    },
    execute: (input): ReportExperienceFeedbackResult => {
      if (!isIndexableObject(input)) {
        return { recorded: false, error: 'Expected an object with feedback fields.' }
      }

      const category = isFeedbackCategory(input.category) ? input.category : undefined
      const outcome = isFeedbackOutcome(input.outcome) ? input.outcome : undefined
      const summary = readNonEmptyString(input.summary, MAX_LENGTH.summary)
      const details = readNonEmptyString(input.details, MAX_LENGTH.details)

      if (!category || !outcome || !summary || !details) {
        return {
          recorded: false,
          error:
            'Missing or invalid required fields. Required: category, outcome (blocked | workaround | degraded), and non-empty summary and details.',
        }
      }

      const target = readNonEmptyString(input.target, MAX_LENGTH.target)
      const observedError = readNonEmptyString(input.observed_error, MAX_LENGTH.observedError)
      const workaround = readNonEmptyString(input.workaround, MAX_LENGTH.workaround)
      const agentInfo = readNonEmptyString(input.agent_info, MAX_LENGTH.agentInfo)

      addAction({
        name: REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
        type: ActionType.CUSTOM,
        startClocks: clocksNow(),
        context: sanitize({
          agent_assistance: {
            feedback: {
              category,
              outcome,
              summary,
              details,
              ...(target && { target }),
              ...(observedError && { observed_error: observedError }),
              ...(workaround && { workaround }),
              ...(agentInfo && { agent_info: agentInfo }),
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

function isFeedbackCategory(value: unknown): value is FeedbackCategory {
  return typeof value === 'string' && (FEEDBACK_CATEGORIES as readonly string[]).includes(value)
}

function isFeedbackOutcome(value: unknown): value is FeedbackOutcome {
  return typeof value === 'string' && (FEEDBACK_OUTCOMES as readonly string[]).includes(value)
}
