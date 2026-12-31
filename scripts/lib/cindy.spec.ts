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

  describe('waitForDelivery', () => {
    /**
     * Mock one delivery check per item: the number of channels that have the Slack message.
     */
    function mockDeliveryChecks(...deliveredChannels: number[]): void {
      let check = 0
      fetchMock.mock.mockImplementation(() => {
        const delivered = deliveredChannels[Math.min(check++, deliveredChannels.length - 1)]
        const channelRecipients = Array.from({ length: delivered }, (_, index) => ({ externalId: `ts-${index}` }))
        return Promise.resolve(
          createMockResponse({
            json: { notifications: [{ destinationAnnotations: { slack: { channelRecipients } } }] },
          })
        )
      })
    }

    it('should wait until every channel has the Slack message', async () => {
      mockDeliveryChecks(0, 1, 2)

      await cindy.waitForDelivery('uuid-1', 2)

      assert.deepEqual(
        fetchMock.mock.calls.map(({ arguments: [url] }) => url),
        Array(3).fill('https://notifications-api.us1.ddbuild.io/notifications?notificationUuid=uuid-1')
      )
      assert.equal(printWarningMock.mock.callCount(), 0)
    })

    it('should warn when the message is not delivered in time', async () => {
      mockDeliveryChecks(0)
      mock.timers.enable({ apis: ['Date'] })
      timeoutMock.mock.mockImplementation((ms: number) => {
        mock.timers.tick(ms)
        return Promise.resolve()
      })

      try {
        await cindy.waitForDelivery('uuid-1', 1)
      } finally {
        mock.timers.reset()
        timeoutMock.mock.mockImplementation(() => Promise.resolve())
      }
      assert.match(String(printWarningMock.mock.calls[0].arguments[0]), /not delivered to Slack after 30s/)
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
    it('should reply in the thread', async () => {
      await cindy.replyToNotification('uuid-1', { title: 'Reply', descriptions: [] })

      const request = lastRequest()
      assert.equal(request.url, 'https://notifications-api.us1.ddbuild.io/notifications/reply')
      assert.equal(request.body.parentNotificationUuid, 'uuid-1')
      assert.equal(request.body.message.title.text, 'Reply')
    })
  })
})
