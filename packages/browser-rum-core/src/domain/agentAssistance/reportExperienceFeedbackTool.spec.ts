import { describe, expect, it, vi } from 'vitest'
import { ActionType } from '../../rawRumEvent.types'
import {
  createReportExperienceFeedbackTool,
  FEEDBACK_FRICTION_LEVELS,
  FEEDBACK_OUTCOMES,
  MAX_FEEDBACK_PER_MINUTE,
  REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME,
} from './reportExperienceFeedbackTool'

describe('reportExperienceFeedbackTool', () => {
  it('should define the expected WebMCP tool metadata, annotations, and input schema', () => {
    const tool = createReportExperienceFeedbackTool(vi.fn())

    expect(tool.name).toBe(REPORT_EXPERIENCE_FEEDBACK_TOOL_NAME)
    expect(tool.title).toBe('Report experience feedback')
    expect(tool.annotations).toEqual({ readOnlyHint: false, consequentialHint: false })
    expect(tool.inputSchema).toMatchObject({
      type: 'object',
      required: ['outcome', 'friction'],
      properties: {
        outcome: {
          type: 'string',
          enum: FEEDBACK_OUTCOMES,
        },
        friction: {
          type: 'string',
          enum: FEEDBACK_FRICTION_LEVELS,
        },
      },
    })
  })

  it('should emit a RUM custom action with outcome, friction, and optional feedback', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)

    const result = tool.execute({
      outcome: 'partial',
      friction: 'medium',
      feedback: 'Found the config docs, but the example was missing the required env variable.',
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
            outcome: 'partial',
            friction: 'medium',
            feedback: 'Found the config docs, but the example was missing the required env variable.',
          },
        },
      })
    )
  })

  it('should accept smooth-visit feedback and omit blank or non-string optional feedback', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)

    expect(
      tool.execute({
        outcome: 'success',
        friction: 'none',
        feedback: '   ',
      })
    ).toEqual({ submitted: true })
    expect(
      tool.execute({
        outcome: 'success',
        friction: 'none',
        feedback: 123,
      })
    ).toEqual({ submitted: true })

    expect(addAction.mock.calls[0][0].context).toEqual({
      agent_assistance: {
        outcome: 'success',
        friction: 'none',
      },
    })
    expect(addAction.mock.calls[1][0].context).toEqual({
      agent_assistance: {
        outcome: 'success',
        friction: 'none',
      },
    })
  })

  it('should truncate feedback exceeding schema maxLength by Unicode code points', () => {
    const addAction = vi.fn()
    const tool = createReportExperienceFeedbackTool(addAction)
    const exactCodePoints = `${'a'.repeat(3998)}😀z`

    tool.execute({
      outcome: 'failure',
      friction: 'high',
      feedback: exactCodePoints,
    })
    tool.execute({
      outcome: 'failure',
      friction: 'high',
      feedback: `${'d'.repeat(3999)}😀x`,
    })

    expect(addAction.mock.calls[0][0].context.agent_assistance.feedback).toBe(exactCodePoints)
    expect(addAction.mock.calls[1][0].context.agent_assistance.feedback).toBe(`${'d'.repeat(3999)}😀`)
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
        outcome: 'unknown',
        friction: 'low',
      })
    ).toEqual({
      submitted: false,
      error: expect.any(String),
    })
    expect(
      tool.execute({
        outcome: 'success',
        friction: 'extreme',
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
      outcome: 'failure',
      friction: 'high',
      feedback: 'Button unresponsive.',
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
