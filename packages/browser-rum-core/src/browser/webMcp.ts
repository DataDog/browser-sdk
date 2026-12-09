import { isThenable } from '@datadog/browser-core'
import { monitorError } from '@datadog/js-core/monitor'
import { globalObject, noop } from '@datadog/js-core/util'

export interface WebMcpToolAnnotations {
  readOnlyHint?: boolean
  destructiveHint?: boolean
  idempotentHint?: boolean
  openWorldHint?: boolean
}

export interface WebMcpToolExecuteOptions {
  signal?: AbortSignal
}

export interface WebMcpTool {
  name: string
  title?: string
  description: string
  inputSchema?: Record<string, unknown>
  annotations?: WebMcpToolAnnotations
  execute: (input: unknown, options?: WebMcpToolExecuteOptions) => unknown
}

export interface WebMcpRegisterToolOptions {
  signal?: AbortSignal
}

export interface ModelContext {
  registerTool: (tool: WebMcpTool, options?: WebMcpRegisterToolOptions) => void | Promise<void>
  unregisterTool?: (name: string) => void
}

interface ModelContextContainer {
  modelContext?: ModelContext
}

/**
 * Returns the browser's WebMCP ModelContext when supported.
 * Prefers the current `document.modelContext` API and falls back to the legacy `navigator.modelContext` preview API.
 */
export function getModelContext(): ModelContext | undefined {
  const modelContext =
    (globalObject.document as (Document & ModelContextContainer) | undefined)?.modelContext ??
    (globalObject.navigator as (typeof globalObject.navigator & ModelContextContainer) | undefined)?.modelContext

  if (modelContext && typeof modelContext.registerTool === 'function') {
    return modelContext
  }
}

export function registerWebMcpTools(
  tools: WebMcpTool[],
  modelContext: ModelContext | undefined = getModelContext()
): { stop: () => void } {
  if (!modelContext || tools.length === 0) {
    return { stop: noop }
  }

  const abortController = globalObject.AbortController ? new globalObject.AbortController() : undefined
  const registerOptions: WebMcpRegisterToolOptions | undefined = abortController
    ? { signal: abortController.signal }
    : undefined
  const registeredToolNames: string[] = []
  let stopped = false

  tools.forEach((tool) => {
    const safeTool: WebMcpTool = {
      ...tool,
      execute: (input, options) => {
        try {
          const result = tool.execute(input, options)
          if (isThenable(result)) {
            return Promise.resolve(result).catch((error) => {
              monitorError(error)
              return { error: 'Tool execution failed' }
            })
          }
          return result
        } catch (error) {
          monitorError(error)
          return { error: 'Tool execution failed' }
        }
      },
    }

    try {
      const registration = modelContext.registerTool(safeTool, registerOptions)
      registeredToolNames.push(tool.name)
      if (isThenable(registration)) {
        registration.then(undefined, monitorError)
      }
    } catch (error) {
      monitorError(error)
    }
  })

  return {
    stop: () => {
      if (stopped) {
        return
      }
      stopped = true
      abortController?.abort()

      // Support legacy preview builds (Chrome 146-147) that used unregisterTool(name) instead of AbortSignal.
      if (typeof modelContext.unregisterTool === 'function') {
        registeredToolNames.forEach((name) => {
          try {
            modelContext.unregisterTool!(name)
          } catch (error) {
            monitorError(error)
          }
        })
      }
    },
  }
}
