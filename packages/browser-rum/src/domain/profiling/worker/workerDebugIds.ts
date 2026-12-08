import { computeStackTrace } from '@datadog/browser-core'
import type { ResourceDebugId } from '../../../types'
import type { WorkerSourceCodeContextEntry } from './workerProtocol'

export function buildWorkerProfilerDebugIds(
  resources: string[],
  sourceCodeContext?: Record<string, WorkerSourceCodeContextEntry>
): ResourceDebugId[] | undefined {
  if (!sourceCodeContext) {
    return undefined
  }

  const debugIdByUrl = new Map<string, string>()
  for (const [stack, entry] of Object.entries(sourceCodeContext)) {
    if (entry.ddDebugId === undefined) {
      continue
    }
    const url = computeStackTrace({ stack }).stack[0]?.url
    if (url && !debugIdByUrl.has(url)) {
      debugIdByUrl.set(url, entry.ddDebugId)
    }
  }

  const debugIds: ResourceDebugId[] = []
  resources.forEach((url, resourceId) => {
    const debugId = debugIdByUrl.get(url)
    if (debugId !== undefined) {
      debugIds.push({ resourceId, debugId })
    }
  })

  return debugIds.length ? debugIds : undefined
}
