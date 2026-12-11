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

    it('should pass async registration promise to waitForToolsUntil when supported', async () => {
      const monitoredErrors: unknown[] = []
      startMonitorErrorCollection((error) => monitoredErrors.push(error))
      registerCleanupTask(stopMonitorErrorCollection)

      let resolveFirst!: () => void
      const firstPromise = new Promise<void>((resolve) => {
        resolveFirst = resolve
      })
      const asyncError = new Error('second failed')
      const registerTool = vi
        .fn()
        .mockImplementationOnce(() => firstPromise)
        .mockImplementationOnce(() => Promise.reject(asyncError))
      const waitForToolsUntil = vi.fn()

      registerWebMcpTools([createFakeTool({ name: 'tool_a' }), createFakeTool({ name: 'tool_b' })], {
        registerTool,
        waitForToolsUntil,
      })

      expect(waitForToolsUntil).toHaveBeenCalledTimes(1)
      const waitPromise = waitForToolsUntil.mock.calls[0][0] as Promise<unknown>
      expect(waitPromise).toBeInstanceOf(Promise)

      resolveFirst()
      await expect(waitPromise).resolves.toBeUndefined()
      expect(monitoredErrors).toEqual([asyncError])
    })

    it('should use legacy unregisterTool without AbortSignal and only for succeeded registrations', async () => {
      const monitoredErrors: unknown[] = []
      startMonitorErrorCollection((error) => monitoredErrors.push(error))
      registerCleanupTask(stopMonitorErrorCollection)

      const asyncError = new Error('duplicate tool')
      const registerTool = vi
        .fn()
        .mockImplementationOnce(() => Promise.resolve())
        .mockImplementationOnce(() => Promise.reject(asyncError))
      const unregisterTool = vi.fn()
      const modelContext: ModelContext = { registerTool, unregisterTool }

      const { stop } = registerWebMcpTools(
        [createFakeTool({ name: 'tool_ok' }), createFakeTool({ name: 'tool_rejected' })],
        modelContext
      )

      await Promise.resolve()

      expect(registerTool.mock.calls[0][1]).toBeUndefined()

      stop()
      stop()

      expect(unregisterTool).toHaveBeenCalledTimes(1)
      expect(unregisterTool).toHaveBeenCalledWith('tool_ok')
      expect(monitoredErrors).toEqual([asyncError])
    })

    it('should monitor errors thrown by abort or async unregisterTool during stop', async () => {
      const monitoredErrors: unknown[] = []
      startMonitorErrorCollection((error) => monitoredErrors.push(error))
      registerCleanupTask(stopMonitorErrorCollection)

      const abortError = new Error('abort failed')
      vi.spyOn(AbortController.prototype, 'abort').mockImplementationOnce(() => {
        throw abortError
      })
      const { stop: stopModern } = registerWebMcpTools([createFakeTool()], {
        registerTool: vi.fn(),
      })
      expect(() => stopModern()).not.toThrow()

      const unregisterError = new Error('unregister rejected')
      const { stop: stopLegacy } = registerWebMcpTools([createFakeTool()], {
        registerTool: vi.fn(),
        unregisterTool: () => Promise.reject(unregisterError),
      })
      stopLegacy()
      await Promise.resolve()

      expect(monitoredErrors).toEqual([abortError, unregisterError])
    })

    it('should be a no-op when modelContext is unavailable', () => {
      mockProperty(globalObject.document, 'modelContext', undefined)
      mockProperty(globalObject.navigator!, 'modelContext', undefined)

      const { stop } = registerWebMcpTools([createFakeTool()])

      expect(() => stop()).not.toThrow()
    })

    it('should reject execution after stop without invoking the underlying tool', () => {
      const execute = vi.fn(() => ({ ok: true }))
      const registeredTools: WebMcpTool[] = []
      const { stop } = registerWebMcpTools([createFakeTool({ execute })], {
        registerTool: (tool) => {
          registeredTools.push(tool)
        },
      })

      stop()

      expect(registeredTools[0].execute({})).toEqual({ error: 'Tool has been unregistered' })
      expect(execute).not.toHaveBeenCalled()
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
