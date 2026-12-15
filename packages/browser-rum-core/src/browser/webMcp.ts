import { isThenable } from '@datadog/browser-core'
import { monitorError } from '@datadog/js-core/monitor'
import { globalObject, noop } from '@datadog/js-core/util'

export interface WebMcpToolAnnotations {
  readOnlyHint?: boolean
  consequentialHint?: boolean
  untrustedContentHint?: boolean
  destructiveHint?: boolean
  idempotentHint?: boolean
  openWorldHint?: boolean
}

export interface WebMcpTool {
  name: string
  title?: string
  description: string
  inputSchema?: Record<string, unknown>
  annotations?: WebMcpToolAnnotations
  execute: (input: unknown, client?: unknown) => unknown
}

export interface WebMcpRegisterToolOptions {
  signal?: AbortSignal
}

export interface ModelContext {
  registerTool: (tool: WebMcpTool, options?: WebMcpRegisterToolOptions) => void | Promise<void>
  waitForToolsUntil?: (promise: Promise<unknown>) => void
}

interface ModelContextContainer {
  modelContext?: ModelContext
}

/**
 * Returns the browser's WebMCP ModelContext when supported.
 * Prefers the current `document.modelContext` API and falls back to `navigator.modelContext`.
 */
export function getModelContext(): ModelContext | undefined {
  const modelContext =
    (globalObject.document as ModelContextContainer | undefined)?.modelContext ??
    (globalObject.navigator as ModelContextContainer | undefined)?.modelContext
  return modelContext && typeof modelContext.registerTool === 'function' ? modelContext : undefined
}

export function registerWebMcpTools(
  tools: WebMcpTool[],
  modelContext: ModelContext | undefined = getModelContext()
): { stop: () => void } {
  if (!modelContext || tools.length === 0) {
    return { stop: noop }
  }

  const abortController = new AbortController()
  const pendingRegistrations: Array<Promise<unknown>> = []

  for (const tool of tools) {
    try {
      const registration = modelContext.registerTool(tool, { signal: abortController.signal })
      if (isThenable(registration)) {
        // Never leave an unhandled rejection on the customer page, and never
        // hand waitForToolsUntil a rejected promise.
        pendingRegistrations.push(Promise.resolve(registration).catch(monitorError))
      }
    } catch (error) {
      monitorError(error)
    }
  }

  if (pendingRegistrations.length > 0 && modelContext.waitForToolsUntil) {
    modelContext.waitForToolsUntil(
      pendingRegistrations.length === 1 ? pendingRegistrations[0] : Promise.all(pendingRegistrations).then(noop)
    )
  }

  return {
    stop: () => {
      abortController.abort()
    },
  }
}
