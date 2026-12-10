import { describe, expect, it, vi } from 'vitest'
import { ActionType } from '../../rawRumEvent.types'
import {
  createReportExperienceFeedbackTool,
  FEEDBACK_CATEGORIES,
  FEEDBACK_OUTCOMES,
  MAX_FEEDBACK_PER_MINUTE,
  REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
} from './reportExperienceFeedbackTool'

describe('reportExperienceFeedbackTool', () => {
  it('should define the expected WebMCP tool metadata and input schema', () => {
    const tool = createReportExperienceFeedbackTool(vi.fn())

    expect(tool.name).toBe(REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME)
    expect(tool.title).toBe('Report experience feedback')
    expect(tool.annotations).toEqual({ readOnlyHint: false })
    expect(tool.inputSchema).toMatchObject({
      type: 'object',
      required: ['category', 'outcome', 'summary', 'details'],
      properties: {
        category: {
          type: 'string',
          enum: FEEDBACK_CATEGORIES,
        },
        outcome: {
          type: 'string',
          enum: FEEDBACK_OUTCOMES,
        },
      },
    })
  })

  it('should emit a RUM custom action with structured feedback context', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)

    const result = tool.execute({
      category: 'form_validation',
      outcome: 'workaround',
      summary: 'Continue to payment stayed disabled for valid postal code',
      details:
        'Filled guest checkout shipping form with a valid Canadian postal code; submit button remained disabled.',
      target: 'Continue to payment button',
      observed_error: 'Invalid postal code',
      workaround: 'Inserting a space in the postal code enabled submission',
      agent_info: 'Browser Agent / Model X',
      unexpected_field: 'should be ignored',
    })

    expect(result).toEqual({ submitted: true })
    expect(addAction).toHaveBeenCalledTimes(1)
    expect(addAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
        type: ActionType.CUSTOM,
        context: {
          agent_assistance: {
            feedback: {
              category: 'form_validation',
              outcome: 'workaround',
              summary: 'Continue to payment stayed disabled for valid postal code',
              details:
                'Filled guest checkout shipping form with a valid Canadian postal code; submit button remained disabled.',
              target: 'Continue to payment button',
              observed_error: 'Invalid postal code',
              workaround: 'Inserting a space in the postal code enabled submission',
              agent_info: 'Browser Agent / Model X',
            },
          },
        },
      })
    )
  })

  it('should omit absent or blank optional fields', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)

    const result = tool.execute({
      category: 'missing_information',
      outcome: 'degraded',
      summary: 'Return policy link returned 404',
      details: 'Navigated to footer Return Policy link while checking eligibility; page showed 404.',
      target: '   ',
      observed_error: 123,
    })

    expect(result).toEqual({ submitted: true })
    expect(addAction.mock.calls[0][0].context).toEqual({
      agent_assistance: {
        feedback: {
          category: 'missing_information',
          outcome: 'degraded',
          summary: 'Return policy link returned 404',
          details: 'Navigated to footer Return Policy link while checking eligibility; page showed 404.',
        },
      },
    })
  })

  it('should truncate fields exceeding schema maxLength bounds by Unicode code points', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)
    const exactCodePointSummary = `${'a'.repeat(248)}😀z`

    tool.execute({
      category: 'broken_interaction',
      outcome: 'blocked',
      summary: exactCodePointSummary,
      details: `${'d'.repeat(3999)}😀x`,
      target: 't'.repeat(400),
      observed_error: 'e'.repeat(1200),
      workaround: 'w'.repeat(1200),
      agent_info: 'a'.repeat(300),
    })

    const feedback = addAction.mock.calls[0][0].context.agent_assistance.feedback
    expect(feedback.summary).toBe(exactCodePointSummary)
    expect(feedback.details).toBe(`${'d'.repeat(3999)}😀`)
    expect(feedback.target.length).toBe(300)
    expect(feedback.observed_error.length).toBe(1000)
    expect(feedback.workaround.length).toBe(1000)
    expect(feedback.agent_info.length).toBe(200)
  })

  it('should reject invalid inputs without emitting a RUM action', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)

    expect(tool.execute(null)).toEqual({
      submitted: false,
      error: expect.any(String),
    })
    expect(
      tool.execute({
        category: 'unknown_category',
        outcome: 'blocked',
        summary: 'Checkout failed',
        details: 'Button did not respond.',
      })
    ).toEqual({
      submitted: false,
      error: expect.any(String),
    })
    expect(
      tool.execute({
        category: 'error',
        outcome: 'critical',
        summary: 'Checkout failed',
        details: 'Button did not respond.',
      })
    ).toEqual({
      submitted: false,
      error: expect.any(String),
    })
    expect(
      tool.execute({
        category: 'error',
        outcome: 'blocked',
        summary: '   ',
        details: 'Button did not respond.',
      })
    ).toEqual({
      submitted: false,
      error: expect.any(String),
    })
    expect(addAction).not.toHaveBeenCalled()
  })

  it('should rate limit excessive feedback submissions', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)
    const payload = {
      category: 'broken_interaction',
      outcome: 'blocked',
      summary: 'Button unresponsive',
      details: 'Clicked submit button and nothing happened.',
    }

    for (let i = 0; i < MAX_FEEDBACK_PER_MINUTE; i += 1) {
      expect(tool.execute(payload)).toEqual({ submitted: true })
    }

    expect(tool.execute(payload)).toEqual({
      submitted: false,
      error: 'Rate limit exceeded. Try again later.',
    })
    expect(addAction).toHaveBeenCalledTimes(MAX_FEEDBACK_PER_MINUTE)
  })
})
