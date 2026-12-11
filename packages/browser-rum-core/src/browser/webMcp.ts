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
  unregisterTool?: (name: string) => void | Promise<void>
  waitForToolsUntil?: (promise: Promise<unknown>) => void
}

interface ModelContextContainer {
  modelContext?: ModelContext
}

/**
 * Returns the browser's WebMCP ModelContext when supported.
 * Prefers the current `document.modelContext` API and falls back to the legacy `navigator.modelContext` preview API.
 */
export function getModelContext(): ModelContext | undefined {
  try {
    const modelContext =
      (globalObject.document as ModelContextContainer | undefined)?.modelContext ??
      (globalObject.navigator as ModelContextContainer | undefined)?.modelContext

    if (modelContext && typeof modelContext.registerTool === 'function') {
      return modelContext
    }
  } catch (error) {
    monitorError(error)
  }
}

export function registerWebMcpTools(
  tools: WebMcpTool[],
  modelContext: ModelContext | undefined = getModelContext()
): { stop: () => void } {
  if (!modelContext || tools.length === 0) {
    return { stop: noop }
  }

  // Legacy preview builds (Chrome 146-147) expose unregisterTool(name) instead of honoring AbortSignal.
  const useLegacyUnregister = typeof modelContext.unregisterTool === 'function'
  const abortController = useLegacyUnregister ? undefined : createAbortController()
  const registerOptions: WebMcpRegisterToolOptions | undefined = abortController
    ? { signal: abortController.signal }
    : undefined
  const registeredToolNames: string[] = []
  const pendingRegistrations: Array<Promise<unknown>> = []
  let stopped = false

  function safeUnregisterTool(name: string) {
    try {
      const result = modelContext!.unregisterTool!(name)
      if (isThenable(result)) {
        result.then(undefined, monitorError)
      }
    } catch (error) {
      monitorError(error)
    }
  }

  tools.forEach((tool) => {
    const safeTool: WebMcpTool = {
      ...tool,
      execute: (input, client) => {
        if (stopped) {
          return { error: 'Tool has been unregistered' }
        }
        try {
          const result = tool.execute(input, client)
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
      if (isThenable(registration)) {
        pendingRegistrations.push(
          Promise.resolve(registration).then(() => {
            if (!useLegacyUnregister) {
              return
            }
            if (stopped) {
              safeUnregisterTool(tool.name)
            } else {
              registeredToolNames.push(tool.name)
            }
          }, monitorError)
        )
      } else if (useLegacyUnregister) {
        registeredToolNames.push(tool.name)
      }
    } catch (error) {
      monitorError(error)
    }
  })

  if (pendingRegistrations.length > 0 && typeof modelContext.waitForToolsUntil === 'function') {
    const registrationPromise =
      pendingRegistrations.length === 1 ? pendingRegistrations[0] : Promise.all(pendingRegistrations).then(noop)
    try {
      modelContext.waitForToolsUntil(registrationPromise)
    } catch (error) {
      monitorError(error)
    }
  }

  return {
    stop: () => {
      if (stopped) {
        return
      }
      stopped = true

      if (abortController) {
        try {
          abortController.abort()
        } catch (error) {
          monitorError(error)
        }
      }

      if (useLegacyUnregister) {
        registeredToolNames.forEach(safeUnregisterTool)
        registeredToolNames.length = 0
      }
    },
  }
}

function createAbortController(): AbortController | undefined {
  if (typeof globalObject.AbortController !== 'function') {
    return undefined
  }
  try {
    return new globalObject.AbortController()
  } catch (error) {
    monitorError(error)
    return undefined
  }
}
