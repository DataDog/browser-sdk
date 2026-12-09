import { describe, expect, it, vi } from 'vitest'
import { ActionType } from '../../rawRumEvent.types'
import {
  createReportExperienceFeedbackTool,
  FEEDBACK_SEVERITIES,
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
      required: ['goal', 'what_i_tried', 'what_went_wrong', 'severity'],
      properties: {
        severity: {
          type: 'string',
          enum: FEEDBACK_SEVERITIES,
        },
      },
    })
  })

  it('should emit a RUM custom action with structured feedback context', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)

    const result = tool.execute({
      goal: 'Complete checkout as guest',
      what_i_tried: 'Filled shipping form and clicked Continue to payment',
      what_went_wrong: 'Button stayed disabled after filling all required fields',
      severity: 'blocking',
      element: "'Continue to payment' button",
      error_shown: 'Invalid postal code',
      what_worked: 'Adding a space inside the postal code enabled the button',
      tool: 'submit_checkout',
      agent: 'Claude in Chrome',
      unexpected_field: 'should be ignored',
    })

    expect(result).toEqual({ recorded: true })
    expect(addAction).toHaveBeenCalledTimes(1)
    expect(addAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
        type: ActionType.CUSTOM,
        context: {
          agent_assistance: {
            feedback: {
              goal: 'Complete checkout as guest',
              what_i_tried: 'Filled shipping form and clicked Continue to payment',
              what_went_wrong: 'Button stayed disabled after filling all required fields',
              severity: 'blocking',
              element: "'Continue to payment' button",
              error_shown: 'Invalid postal code',
              what_worked: 'Adding a space inside the postal code enabled the button',
              tool: 'submit_checkout',
              agent: 'Claude in Chrome',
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
      goal: 'Find return policy',
      what_i_tried: 'Opened footer links and searched FAQ',
      what_went_wrong: 'Return policy page returned 404',
      severity: 'medium',
      element: '   ',
      error_shown: 123,
    })

    expect(result).toEqual({ recorded: true })
    expect(addAction.mock.calls[0][0].context).toEqual({
      agent_assistance: {
        feedback: {
          goal: 'Find return policy',
          what_i_tried: 'Opened footer links and searched FAQ',
          what_went_wrong: 'Return policy page returned 404',
          severity: 'medium',
        },
      },
    })
  })

  it('should truncate fields exceeding schema maxLength bounds', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)

    tool.execute({
      goal: 'g'.repeat(600),
      what_i_tried: 't'.repeat(4500),
      what_went_wrong: 'w'.repeat(4500),
      severity: 'low',
      element: 'e'.repeat(400),
    })

    const feedback = addAction.mock.calls[0][0].context.agent_assistance.feedback
    expect(feedback.goal.length).toBe(500)
    expect(feedback.what_i_tried.length).toBe(4000)
    expect(feedback.what_went_wrong.length).toBe(4000)
    expect(feedback.element.length).toBe(300)
  })

  it('should reject invalid inputs without emitting a RUM action', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)

    expect(tool.execute(null)).toEqual({
      recorded: false,
      error: expect.any(String),
    })
    expect(
      tool.execute({
        goal: '   ',
        what_i_tried: 'clicked button',
        what_went_wrong: 'nothing happened',
        severity: 'high',
      })
    ).toEqual({
      recorded: false,
      error: expect.any(String),
    })
    expect(
      tool.execute({
        goal: 'Checkout',
        what_i_tried: 'clicked button',
        what_went_wrong: 'nothing happened',
        severity: 'critical',
      })
    ).toEqual({
      recorded: false,
      error: expect.any(String),
    })
    expect(addAction).not.toHaveBeenCalled()
  })
})
