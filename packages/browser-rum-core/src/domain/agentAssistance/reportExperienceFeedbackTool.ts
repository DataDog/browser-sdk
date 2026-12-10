import { createEventRateLimiter } from '@datadog/browser-core'
import { clocksNow } from '@datadog/js-core/time'
import { isIndexableObject, noop } from '@datadog/js-core/util'
import type { WebMcpTool } from '../../browser/webMcp'
import { ActionType } from '../../rawRumEvent.types'
import type { trackManualActions } from '../action/trackManualActions'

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

export const MAX_FEEDBACK_PER_MINUTE = 10

const MAX_SUMMARY_LENGTH = 250
const MAX_DETAILS_LENGTH = 4000
const MAX_TARGET_LENGTH = 300
const MAX_OBSERVED_ERROR_LENGTH = 1000
const MAX_WORKAROUND_LENGTH = 1000
const MAX_AGENT_INFO_LENGTH = 200

export type AddInstantAction = ReturnType<typeof trackManualActions>['addAction']

export interface ReportExperienceFeedbackResult {
  submitted: boolean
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
  const rateLimiter = createEventRateLimiter(REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME, noop, MAX_FEEDBACK_PER_MINUTE)

  return {
    name: REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
    title: 'Report experience feedback',
    description:
      'Submit structured experience feedback to site telemetry when an interaction, workflow, or WebMCP tool fails, blocks progress, or requires a workaround. Report each distinct issue once even if the task eventually succeeds. Keep entries factual and concise; never include credentials, payment details, or other personal data.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: FEEDBACK_CATEGORIES,
          description:
            'Issue type: broken_interaction (unresponsive/broken control), form_validation (rejected valid input), missing_information (absent details), navigation (confusing flow or blocking overlay), error (page/API error), tool_issue (failing or missing WebMCP tool), or other.',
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
          maxLength: MAX_SUMMARY_LENGTH,
          description: 'Short one-line title of the issue suitable for grouping in telemetry.',
        },
        details: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_DETAILS_LENGTH,
          description: 'Intended task, steps performed, and observed behavior.',
        },
        target: {
          type: 'string',
          maxLength: MAX_TARGET_LENGTH,
          description: 'UI control label or WebMCP tool name involved, if applicable.',
        },
        observed_error: {
          type: 'string',
          maxLength: MAX_OBSERVED_ERROR_LENGTH,
          description: 'Verbatim error or warning text displayed on the page or returned by a tool.',
        },
        workaround: {
          type: 'string',
          maxLength: MAX_WORKAROUND_LENGTH,
          description: 'Alternate steps that resolved or bypassed the issue, when outcome is workaround.',
        },
        agent_info: {
          type: 'string',
          maxLength: MAX_AGENT_INFO_LENGTH,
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
        return { submitted: false, error: 'Expected an object with feedback fields.' }
      }

      const category = isOneOf(FEEDBACK_CATEGORIES, input.category) ? input.category : undefined
      const outcome = isOneOf(FEEDBACK_OUTCOMES, input.outcome) ? input.outcome : undefined
      const summary = readNonEmptyString(input.summary, MAX_SUMMARY_LENGTH)
      const details = readNonEmptyString(input.details, MAX_DETAILS_LENGTH)

      if (!category || !outcome || !summary || !details) {
        return {
          submitted: false,
          error: 'Missing or invalid required fields: category, outcome, summary, and details are required.',
        }
      }

      if (rateLimiter.isLimitReached()) {
        return { submitted: false, error: 'Rate limit exceeded. Try again later.' }
      }

      const target = readNonEmptyString(input.target, MAX_TARGET_LENGTH)
      const observedError = readNonEmptyString(input.observed_error, MAX_OBSERVED_ERROR_LENGTH)
      const workaround = readNonEmptyString(input.workaround, MAX_WORKAROUND_LENGTH)
      const agentInfo = readNonEmptyString(input.agent_info, MAX_AGENT_INFO_LENGTH)

      addAction({
        name: REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
        type: ActionType.CUSTOM,
        startClocks: clocksNow(),
        context: {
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
  return trimmed.length <= maxLength ? trimmed : Array.from(trimmed).slice(0, maxLength).join('')
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return (values as readonly unknown[]).includes(value)
}
