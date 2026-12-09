import { describe, expect, it, vi } from 'vitest'
import { startMonitorErrorCollection, stopMonitorErrorCollection } from '@datadog/js-core/monitor'
import { globalObject } from '@datadog/js-core/util'
import { registerCleanupTask } from '@datadog/browser-core/test'
import type { ModelContext, WebMcpTool } from './webMcp'
import { getModelContext, registerWebMcpTools } from './webMcp'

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

function createFakeTool(overrides: Partial<WebMcpTool> = {}): WebMcpTool {
  return {
    name: 'sample_tool',
    description: 'Sample tool',
    execute: () => ({ ok: true }),
    ...overrides,
  }
}

describe('webMcp', () => {
  describe('getModelContext', () => {
    it('should return document.modelContext when supported', () => {
      const documentModelContext: ModelContext = { registerTool: vi.fn() }
      const navigatorModelContext: ModelContext = { registerTool: vi.fn() }
      mockProperty(globalObject.document, 'modelContext', documentModelContext)
      mockProperty(globalObject.navigator!, 'modelContext', navigatorModelContext)

      expect(getModelContext()).toBe(documentModelContext)
    })

    it('should fall back to navigator.modelContext when document.modelContext is absent', () => {
      const navigatorModelContext: ModelContext = { registerTool: vi.fn() }
      mockProperty(globalObject.document, 'modelContext', undefined)
      mockProperty(globalObject.navigator!, 'modelContext', navigatorModelContext)

      expect(getModelContext()).toBe(navigatorModelContext)
    })

    it('should return undefined when WebMCP is not supported', () => {
      mockProperty(globalObject.document, 'modelContext', undefined)
      mockProperty(globalObject.navigator!, 'modelContext', undefined)

      expect(getModelContext()).toBeUndefined()
    })
  })

  describe('registerWebMcpTools', () => {
    it('should register tools with an AbortSignal and abort it on stop', () => {
      const registerTool = vi.fn()
      const modelContext: ModelContext = { registerTool }

      const { stop } = registerWebMcpTools(
        [createFakeTool({ name: 'tool_a' }), createFakeTool({ name: 'tool_b' })],
        modelContext
      )

      expect(registerTool).toHaveBeenCalledTimes(2)
      const firstOptions = registerTool.mock.calls[0][1]
      const secondOptions = registerTool.mock.calls[1][1]
      expect(firstOptions?.signal).toBeInstanceOf(AbortSignal)
      expect(firstOptions?.signal).toBe(secondOptions?.signal)
      expect(firstOptions?.signal?.aborted).toBe(false)

      stop()
      expect(firstOptions?.signal?.aborted).toBe(true)
    })

    it('should call legacy unregisterTool once per registered tool on stop', () => {
      const registerTool = vi.fn()
      const unregisterTool = vi.fn()
      const modelContext: ModelContext = { registerTool, unregisterTool }

      const { stop } = registerWebMcpTools([createFakeTool({ name: 'tool_a' })], modelContext)

      stop()
      stop()

      expect(unregisterTool).toHaveBeenCalledTimes(1)
      expect(unregisterTool).toHaveBeenCalledWith('tool_a')
    })

    it('should be a no-op when modelContext is undefined', () => {
      const { stop } = registerWebMcpTools([createFakeTool()], undefined)

      expect(() => stop()).not.toThrow()
    })

    it('should monitor synchronous and asynchronous registration errors without throwing', async () => {
      const monitoredErrors: unknown[] = []
      startMonitorErrorCollection((error) => monitoredErrors.push(error))
      registerCleanupTask(stopMonitorErrorCollection)

      const syncError = new Error('sync failure')
      const asyncError = new Error('async failure')
      const registerTool = vi
        .fn()
        .mockImplementationOnce(() => {
          throw syncError
        })
        .mockImplementationOnce(() => Promise.reject(asyncError))

      registerWebMcpTools([createFakeTool({ name: 'sync_fail' }), createFakeTool({ name: 'async_fail' })], {
        registerTool,
      })

      await Promise.resolve()

      expect(monitoredErrors).toEqual([syncError, asyncError])
    })

    it('should catch and monitor errors thrown during tool execution', async () => {
      const monitoredErrors: unknown[] = []
      startMonitorErrorCollection((error) => monitoredErrors.push(error))
      registerCleanupTask(stopMonitorErrorCollection)

      const registeredTools: WebMcpTool[] = []
      const modelContext: ModelContext = {
        registerTool: (tool) => {
          registeredTools.push(tool)
        },
      }

      const syncError = new Error('sync execute failure')
      const asyncError = new Error('async execute failure')

      registerWebMcpTools(
        [
          createFakeTool({
            name: 'sync_throw',
            execute: () => {
              throw syncError
            },
          }),
          createFakeTool({
            name: 'async_reject',
            execute: () => Promise.reject(asyncError),
          }),
        ],
        modelContext
      )

      expect(registeredTools[0].execute({})).toEqual({ error: 'Tool execution failed' })
      expect(await registeredTools[1].execute({})).toEqual({ error: 'Tool execution failed' })
      expect(monitoredErrors).toEqual([syncError, asyncError])
    })
  })
})
