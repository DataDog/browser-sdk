import assert from 'node:assert/strict'
import path from 'node:path'
import { before, beforeEach, describe, it, mock } from 'node:test'
import { createMockResponse, mockCommandImplementation, mockModule } from '../deploy/lib/testHelpers.ts'
import type * as Cindy from './cindy.ts'

describe('cindy', () => {
  const commandMock = mock.fn()
  const fetchMock = mock.fn((_url: string, _options?: RequestInit) => Promise.resolve(createMockResponse()))
  let cindy: typeof Cindy

  function lastRequest(): { url: string; method?: string; headers: Record<string, string>; body: any } {
    const [url, options] = fetchMock.mock.calls.at(-1)!.arguments
    return {
      url,
      method: options?.method,
      headers: options?.headers as Record<string, string>,
      body: JSON.parse(options?.body as string),
    }
  }

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, './command.ts'), { command: commandMock })
    await mockModule(path.resolve(import.meta.dirname, './fetchUtils.ts'), { fetchHandlingError: fetchMock })
    mockCommandImplementation(commandMock, () => 'FAKE_TOKEN\n')
    cindy = await import('./cindy.ts')
  })

  beforeEach(() => {
    fetchMock.mock.resetCalls()
    fetchMock.mock.mockImplementation(() => Promise.resolve(createMockResponse()))
  })

  describe('sendNotification', () => {
    function mockSend(response: object): void {
      fetchMock.mock.mockImplementation(() => Promise.resolve(createMockResponse({ json: response })))
    }

    it('should send a Markdown message to Slack channels and return its UUID', async () => {
      mockSend({ notificationUuid: 'uuid-1' })

      const uuid = await cindy.sendNotification(
        { title: 'Title', descriptions: ['First', 'Second'] },
        { channels: ['chan-a', 'chan-b'], type: 'my-type' }
      )

      assert.equal(uuid, 'uuid-1')
      const request = lastRequest()
      assert.equal(request.url, 'https://notifications-api.us1.ddbuild.io/notifications/send')
      assert.equal(request.method, 'POST')
      assert.equal(request.headers.Authorization, 'Bearer FAKE_TOKEN')
      assert.deepEqual(request.body, {
        message: {
          title: { format: 'FORMAT_MARKDOWN', text: 'Title' },
          descriptions: [
            { format: 'FORMAT_MARKDOWN', text: 'First' },
            { format: 'FORMAT_MARKDOWN', text: 'Second' },
          ],
        },
        destinations: [{ name: 'slack', annotations: { channel_names: { values: ['chan-a', 'chan-b'] } } }],
        annotations: { notification_type: { values: ['my-type'] } },
        originService: 'browser-sdk-ci',
        version: '1',
      })
    })

    it('should tag the given users', async () => {
      mockSend({ notificationUuid: 'uuid-1' })

      await cindy.sendNotification(
        { title: 'T', descriptions: [] },
        { channels: ['c'], type: 't', ccUserEmails: ['a@datadoghq.com'] }
      )

      assert.deepEqual(lastRequest().body.destinations, [
        {
          name: 'slack',
          annotations: { channel_names: { values: ['c'] }, cc_user_emails: { values: ['a@datadoghq.com'] } },
        },
      ])
    })

    it('should accept a snake_case UUID', async () => {
      mockSend({ notification_uuid: 'uuid-2' })

      assert.equal(
        await cindy.sendNotification({ title: 'T', descriptions: [] }, { channels: ['c'], type: 't' }),
        'uuid-2'
      )
    })

    it('should throw when CINDY returns no UUID', async () => {
      mockSend({})

      await assert.rejects(
        cindy.sendNotification({ title: 'T', descriptions: [] }, { channels: ['c'], type: 't' }),
        /no notification UUID/
      )
    })
  })

  describe('slackLink', () => {
    it('should escape the label', () => {
      assert.equal(cindy.slackLink('https://example.com', 'a <b> & c'), '<https://example.com|a &lt;b&gt; &amp; c>')
    })
  })
})
