import { ExperimentalFeature, isExperimentalFeatureEnabled } from '@datadog/browser-core'
import { noop } from '@datadog/js-core/util'
import { getModelContext, registerWebMcpTools } from '../../browser/webMcp'
import { createGetPageStructureTool } from './getPageStructureTool'
import type { AddInstantAction } from './reportExperienceFeedbackTool'
import { createReportExperienceFeedbackTool } from './reportExperienceFeedbackTool'

export function startAgentAssistance(addAction: AddInstantAction) {
  if (!isExperimentalFeatureEnabled(ExperimentalFeature.AGENT_ASSISTANCE)) {
    return { stop: noop }
  }

  const modelContext = getModelContext()
  if (!modelContext) {
    return { stop: noop }
  }

  return registerWebMcpTools(
    [createReportExperienceFeedbackTool(addAction), createGetPageStructureTool(addAction)],
    modelContext
  )
}
