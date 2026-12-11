import { describe, expect, it, vi } from 'vitest'
import { addExperimentalFeatures, ExperimentalFeature } from '@datadog/browser-core'
import { globalObject } from '@datadog/js-core/util'
import { registerCleanupTask } from '@datadog/browser-core/test'
import type { WebMcpTool } from '../../browser/webMcp'
import { ActionType } from '../../rawRumEvent.types'
import { GET_PAGE_STRUCTURE_TOOL_NAME } from './getPageStructureTool'
import { REPORT_AGENT_TASK_OUTCOME_TOOL_NAME } from './reportExperienceFeedbackTool'
import { startAgentAssistance } from './startAgentAssistance'

function mockProperty(target: object, property: string, value: unknown) {
  const originalDescriptor = Object.getOwnPropertyDescriptor(target, property)
  Object.defineProperty(target, property, {
    value,
    configurable: true,
    writable: true,
  })
  registerCleanupTask(() => {
    if (originalDescriptor) {
      Object.defineProperty(target, property, originalDescriptor)
    } else {
      delete (target as Record<string, unknown>)[property]
    }
  })
}

describe('startAgentAssistance', () => {
  it('should not register WebMCP tools when the experimental feature is disabled', () => {
    const registerTool = vi.fn()
    mockProperty(globalObject.document, 'modelContext', { registerTool })

    const { stop } = startAgentAssistance(vi.fn())
    registerCleanupTask(stop)

    expect(registerTool).not.toHaveBeenCalled()
  })

  it('should register and unregister agent assistance tools when enabled and WebMCP is supported', () => {
    const registeredTools: WebMcpTool[] = []
    let registeredSignal: AbortSignal | undefined
    const registerTool = vi.fn((tool: WebMcpTool, options?: { signal?: AbortSignal }) => {
      registeredTools.push(tool)
      registeredSignal = options?.signal
    })
    mockProperty(globalObject.document, 'modelContext', { registerTool })
    addExperimentalFeatures([ExperimentalFeature.AGENT_ASSISTANCE])

    const addAction = vi.fn()
    const { stop } = startAgentAssistance(addAction)
    registerCleanupTask(stop)

    expect(registerTool).toHaveBeenCalledTimes(2)
    expect(registeredTools.map((tool) => tool.name)).toEqual([
      REPORT_AGENT_TASK_OUTCOME_TOOL_NAME,
      GET_PAGE_STRUCTURE_TOOL_NAME,
    ])
    expect(registeredSignal?.aborted).toBe(false)

    const result = registeredTools[0].execute({
      outcome: 'failure',
      friction: 'high',
      feedback: 'Entered promo code SAVE10 and clicked Apply; total remained unchanged.',
    })

    expect(result).toEqual({ submitted: true })
    expect(addAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: REPORT_AGENT_TASK_OUTCOME_TOOL_NAME,
        type: ActionType.CUSTOM,
      })
    )

    stop()
    expect(registeredSignal?.aborted).toBe(true)
  })

  it('should be a no-op when enabled in a browser without WebMCP support', () => {
    mockProperty(globalObject.document, 'modelContext', undefined)
    mockProperty(globalObject.navigator!, 'modelContext', undefined)
    addExperimentalFeatures([ExperimentalFeature.AGENT_ASSISTANCE])

    const { stop } = startAgentAssistance(vi.fn())

    expect(() => stop()).not.toThrow()
  })
})
