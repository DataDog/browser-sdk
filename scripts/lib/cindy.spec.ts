import assert from 'node:assert/strict'
import path from 'node:path'
import { before, beforeEach, describe, it, mock } from 'node:test'
import { createMockResponse, mockCommandImplementation, mockModule } from '../deploy/lib/testHelpers.ts'
import type * as Cindy from './cindy.ts'

describe('cindy', () => {
  const commandMock = mock.fn()
  const fetchMock = mock.fn((_url: string, _options?: RequestInit) => Promise.resolve(createMockResponse()))
  const printWarningMock = mock.fn()
  const timeoutMock = mock.fn((_ms: number) => Promise.resolve())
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
    await mockModule(path.resolve(import.meta.dirname, './executionUtils.ts'), {
      printWarning: printWarningMock,
      timeout: timeoutMock,
    })
    mockCommandImplementation(commandMock, () => 'FAKE_TOKEN\n')
    cindy = await import('./cindy.ts')
  })

  beforeEach(() => {
    fetchMock.mock.resetCalls()
    fetchMock.mock.mockImplementation(() => Promise.resolve(createMockResponse()))
    printWarningMock.mock.resetCalls()
  })

  describe('sendNotification', () => {
    /**
     * Mock the send call, then one delivery check per item of `deliveredChannelsPerCheck`: the
     * number of channels that have the Slack message at each check.
     */
    function mockSend(sendResponse: object, deliveredChannelsPerCheck: number[] = [2]): void {
      let check = 0
      fetchMock.mock.mockImplementation((url: string) => {
        if (url.endsWith('/notifications/send')) {
          return Promise.resolve(createMockResponse({ json: sendResponse }))
        }
        const delivered = deliveredChannelsPerCheck[Math.min(check++, deliveredChannelsPerCheck.length - 1)]
        const channelRecipients = Array.from({ length: delivered }, (_, index) => ({ externalId: `ts-${index}` }))
        return Promise.resolve(
          createMockResponse({
            json: { notifications: [{ destinationAnnotations: { slack: { channelRecipients } } }] },
          })
        )
      })
    }

    function sendRequest() {
      const call = fetchMock.mock.calls.find(({ arguments: [url] }) => url.endsWith('/notifications/send'))!
      const [url, options] = call.arguments
      return {
        url,
        method: options?.method,
        headers: options?.headers as Record<string, string>,
        body: JSON.parse(options?.body as string),
      }
    }

    function deliveryChecks(): string[] {
      return fetchMock.mock.calls
        .map(({ arguments: [url] }) => url)
        .filter((url) => url.includes('/notifications?notificationUuid='))
    }

    it('should send a Markdown message to Slack channels and return its UUID', async () => {
      mockSend({ notificationUuid: 'uuid-1' })

      const uuid = await cindy.sendNotification(
        { title: 'Title', descriptions: ['First', 'Second'] },
        { channels: ['chan-a', 'chan-b'], type: 'my-type' }
      )

      assert.equal(uuid, 'uuid-1')
      const request = sendRequest()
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

    it('should wait until every channel has the Slack message', async () => {
      mockSend({ notificationUuid: 'uuid-1' }, [0, 1, 2])

      await cindy.sendNotification({ title: 'T', descriptions: [] }, { channels: ['chan-a', 'chan-b'], type: 't' })

      assert.deepEqual(deliveryChecks(), [
        'https://notifications-api.us1.ddbuild.io/notifications?notificationUuid=uuid-1',
        'https://notifications-api.us1.ddbuild.io/notifications?notificationUuid=uuid-1',
        'https://notifications-api.us1.ddbuild.io/notifications?notificationUuid=uuid-1',
      ])
      assert.equal(printWarningMock.mock.callCount(), 0)
    })

    it('should warn and return the UUID when the message is not delivered in time', async () => {
      mockSend({ notificationUuid: 'uuid-1' }, [0])
      mock.timers.enable({ apis: ['Date'] })
      timeoutMock.mock.mockImplementation((ms: number) => {
        mock.timers.tick(ms)
        return Promise.resolve()
      })

      try {
        assert.equal(
          await cindy.sendNotification({ title: 'T', descriptions: [] }, { channels: ['c'], type: 't' }),
          'uuid-1'
        )
      } finally {
        mock.timers.reset()
        timeoutMock.mock.mockImplementation(() => Promise.resolve())
      }
      assert.match(String(printWarningMock.mock.calls[0].arguments[0]), /not delivered to Slack after 30s/)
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

  describe('findNotifications', () => {
    it('should find the notifications of a type in a channel, newest first', async () => {
      fetchMock.mock.mockImplementation(() =>
        Promise.resolve(
          createMockResponse({
            json: {
              notifications: [
                { id: 'uuid-1', title: 'Title', descriptions: [{ content: 'line 1', format: 'MARKDOWN' }] },
                { title: 'No id' },
              ],
            },
          })
        )
      )

      const notifications = await cindy.findNotifications({ channel: 'browser-sdk-deploy', type: 'release-v1' })

      assert.deepEqual(notifications, [{ uuid: 'uuid-1', title: 'Title', descriptions: ['line 1'] }])
      const [url, options] = fetchMock.mock.calls[0].arguments
      assert.equal(options?.method, 'GET')
      const query = new URL(url).searchParams
      assert.equal(query.get('destination'), 'slack')
      assert.equal(query.get('annotations'), '{"channel_names":["browser-sdk-deploy"]}')
      assert.equal(query.get('where.clientNotificationType.included'), 'release-v1')
      assert.equal(query.get('order.field'), 'ORDER_BY_FIELD_CREATED_AT')
      assert.equal(query.get('order.direction'), 'ORDER_BY_DIRECTION_DESC')
    })
  })

  describe('updateNotification', () => {
    it('should replace the message of the notification', async () => {
      await cindy.updateNotification('uuid-1', { title: 'New', descriptions: ['Text'] })

      const request = lastRequest()
      assert.equal(request.url, 'https://notifications-api.us1.ddbuild.io/notifications')
      assert.equal(request.method, 'PATCH')
      assert.deepEqual(request.body, {
        notificationUuid: 'uuid-1',
        originService: 'browser-sdk-ci',
        updateMessage: {
          title: { format: 'FORMAT_MARKDOWN', text: 'New' },
          descriptions: [{ format: 'FORMAT_MARKDOWN', text: 'Text' }],
        },
      })
    })

    it('should warn when a destination fails', async () => {
      fetchMock.mock.mockImplementationOnce(() =>
        Promise.resolve(
          createMockResponse({
            json: { destinationResponse: { slack: { ok: true, errors: [{ message: 'channel_not_found' }] } } },
          })
        )
      )

      await cindy.updateNotification('uuid-1', { title: 'New', descriptions: [] })

      assert.match(String(printWarningMock.mock.calls[0].arguments[0]), /CINDY update failed for slack/)
    })
  })

  describe('replyToNotification', () => {
    it('should reply in the thread and tag the given users', async () => {
      await cindy.replyToNotification(
        'uuid-1',
        { title: 'Reply', descriptions: [] },
        { ccUserEmails: ['a@datadoghq.com'] }
      )

      const request = lastRequest()
      assert.equal(request.url, 'https://notifications-api.us1.ddbuild.io/notifications/reply')
      assert.equal(request.body.parentNotificationUuid, 'uuid-1')
      assert.deepEqual(request.body.destinations, [
        { name: 'slack', annotations: { cc_user_emails: { values: ['a@datadoghq.com'] } } },
      ])
    })

    it('should not set destinations without users to tag', async () => {
      await cindy.replyToNotification('uuid-1', { title: 'Reply', descriptions: [] })

      assert.equal(lastRequest().body.destinations, undefined)
    })
  })

  describe('slackLink', () => {
    it('should escape the label', () => {
      assert.equal(cindy.slackLink('https://example.com', 'a <b> & c'), '<https://example.com|a &lt;b&gt; &amp; c>')
    })
  })
})
