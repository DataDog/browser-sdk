import { describe, expect, it, vi } from 'vitest'
import { registerCleanupTask } from '@datadog/browser-core/test'
import { ActionType } from '../../rawRumEvent.types'
import type { PageOutlineResult } from './getPageOutlineTool'
import {
  createGetPageOutlineTool,
  GET_PAGE_OUTLINE_TOOL_NAME,
  MAX_PAGE_OUTLINE_ACTIONS_PER_MINUTE,
} from './getPageOutlineTool'

function setDocumentFixture(title: string, html: string) {
  const originalTitle = document.title
  const originalBody = document.body.innerHTML
  document.title = title
  document.body.innerHTML = html
  registerCleanupTask(() => {
    document.title = originalTitle
    document.body.innerHTML = originalBody
  })
}

describe('getPageOutlineTool', () => {
  it('should define read-only untrusted-content WebMCP tool metadata and annotations', () => {
    const tool = createGetPageOutlineTool(vi.fn())

    expect(tool.name).toBe(GET_PAGE_OUTLINE_TOOL_NAME)
    expect(tool.title).toBe('Get page outline')
    expect(tool.annotations).toEqual({
      readOnlyHint: true,
      consequentialHint: false,
      idempotentHint: true,
      untrustedContentHint: true,
    })
    expect(tool.inputSchema).toEqual({
      type: 'object',
      properties: {},
    })
  })

  it('should return visible headings and emit a RUM custom action', () => {
    setDocumentFixture(
      '  Docs   Guide  ',
      `
        <main>
          <h1 id="intro">  Welcome   to Docs </h1>
          <h2>Setup</h2>
          <div hidden>
            <h2>Hidden attribute heading</h2>
          </div>
          <div aria-hidden="true">
            <h3>Aria hidden heading</h3>
          </div>
          <div style="display: none">
            <h2>CSS display none heading</h2>
          </div>
          <h3 style="visibility: hidden">CSS visibility hidden heading</h3>
        </main>
      `
    )

    const addAction = vi.fn()
    const tool = createGetPageOutlineTool(addAction)

    const result = tool.execute({}) as PageOutlineResult

    expect(result).toEqual({
      title: 'Docs Guide',
      url: window.location.href,
      headings: [
        { level: 1, text: 'Welcome to Docs', id: 'intro' },
        { level: 2, text: 'Setup' },
      ],
    })

    expect(addAction).toHaveBeenCalledTimes(1)
    expect(addAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: GET_PAGE_OUTLINE_TOOL_NAME,
        type: ActionType.CUSTOM,
        context: {
          agent_assistance: {
            headings_count: 2,
          },
        },
      })
    )
  })

  it('should rate limit RUM actions while still returning the page outline', () => {
    setDocumentFixture('Simple Page', '<h1>Title</h1>')
    const addAction = vi.fn()
    const tool = createGetPageOutlineTool(addAction)

    for (let i = 0; i < MAX_PAGE_OUTLINE_ACTIONS_PER_MINUTE + 3; i += 1) {
      const result = tool.execute({}) as PageOutlineResult
      expect(result.title).toBe('Simple Page')
      expect(result.headings).toEqual([{ level: 1, text: 'Title' }])
    }

    expect(addAction).toHaveBeenCalledTimes(MAX_PAGE_OUTLINE_ACTIONS_PER_MINUTE)
  })
})
