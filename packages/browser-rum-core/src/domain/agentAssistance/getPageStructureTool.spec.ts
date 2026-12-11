import { describe, expect, it, vi } from 'vitest'
import { registerCleanupTask } from '@datadog/browser-core/test'
import { ActionType } from '../../rawRumEvent.types'
import type { PageStructureResult } from './getPageStructureTool'
import {
  createGetPageStructureTool,
  GET_PAGE_STRUCTURE_TOOL_NAME,
  MAX_PAGE_STRUCTURE_ACTIONS_PER_MINUTE,
} from './getPageStructureTool'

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

describe('getPageStructureTool', () => {
  it('should define read-only WebMCP tool metadata and annotations', () => {
    const tool = createGetPageStructureTool(vi.fn())

    expect(tool.name).toBe(GET_PAGE_STRUCTURE_TOOL_NAME)
    expect(tool.title).toBe('Get page structure')
    expect(tool.annotations).toEqual({
      readOnlyHint: true,
      consequentialHint: false,
      idempotentHint: true,
    })
    expect(tool.inputSchema).toEqual({
      type: 'object',
      properties: {},
    })
  })

  it('should return structured page metadata and emit a RUM custom action', () => {
    setDocumentFixture(
      '  Docs   Guide  ',
      `
        <header aria-label="Site header">
          <nav aria-label="Primary">
            <a href="/getting-started">Getting Started</a>
            <a href="javascript:void(0)">Ignored JS link</a>
            <a href="/icon-only" aria-label="Home"></a>
          </nav>
        </header>
        <main>
          <h1 id="intro">  Welcome   to Docs </h1>
          <h2>Setup</h2>
          <div hidden>
            <h2>Hidden heading</h2>
            <a href="/hidden">Hidden link</a>
          </div>
          <div aria-hidden="true">
            <h3>Aria hidden heading</h3>
          </div>
          <form name="search-form" action="/search" method="post">
            <input type="hidden" name="csrf" value="secret-token" />
            <input type="text" name="query" value="sensitive-user-input" />
            <button type="submit">Go</button>
          </form>
        </main>
      `
    )

    const addAction = vi.fn()
    const tool = createGetPageStructureTool(addAction)

    const result = tool.execute({}) as PageStructureResult

    expect(result).toEqual({
      title: 'Docs Guide',
      url: window.location.href,
      headings: [
        { level: 1, text: 'Welcome to Docs', id: 'intro' },
        { level: 2, text: 'Setup' },
      ],
      landmarks: [{ role: 'banner', label: 'Site header' }, { role: 'navigation', label: 'Primary' }, { role: 'main' }],
      forms: [
        {
          name: 'search-form',
          action: '/search',
          method: 'POST',
          fields: ['query', 'submit'],
        },
      ],
      links: [
        { text: 'Getting Started', href: '/getting-started' },
        { text: 'Home', href: '/icon-only' },
      ],
    })
    expect(JSON.stringify(result)).not.toContain('sensitive-user-input')
    expect(JSON.stringify(result)).not.toContain('secret-token')

    expect(addAction).toHaveBeenCalledTimes(1)
    expect(addAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: GET_PAGE_STRUCTURE_TOOL_NAME,
        type: ActionType.CUSTOM,
        context: {
          agent_assistance: {
            headings_count: 2,
            landmarks_count: 3,
            forms_count: 1,
            links_count: 2,
          },
        },
      })
    )
  })

  it('should rate limit RUM actions while still returning page structure', () => {
    setDocumentFixture('Simple Page', '<h1>Title</h1>')
    const addAction = vi.fn()
    const tool = createGetPageStructureTool(addAction)

    for (let i = 0; i < MAX_PAGE_STRUCTURE_ACTIONS_PER_MINUTE + 3; i += 1) {
      const result = tool.execute({}) as PageStructureResult
      expect(result.title).toBe('Simple Page')
      expect(result.headings).toEqual([{ level: 1, text: 'Title' }])
    }

    expect(addAction).toHaveBeenCalledTimes(MAX_PAGE_STRUCTURE_ACTIONS_PER_MINUTE)
  })
})
