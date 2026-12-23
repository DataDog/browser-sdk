import { command } from './command.ts'
import { printWarning, timeout } from './executionUtils.ts'
import { fetchHandlingError } from './fetchUtils.ts'

/**
 * Client for CINDY (notifications-api), the internal notification service of the Change Governance
 * team. CINDY holds the Slack tokens: it sends a message, updates it later and replies in its thread.
 *
 * Docs: https://datadoghq.atlassian.net/wiki/spaces/CHANCE/pages/4622483879
 * OpenAPI: https://notifications-api.us1.ddbuild.io/version/v1.json
 */
const CINDY_API_URL = 'https://notifications-api.us1.ddbuild.io'
const ORIGIN_SERVICE = 'browser-sdk-ci'

export interface CindyMessage {
  /** Slack-flavored Markdown. Use `<url|label>` for links. */
  title: string
  descriptions: string[]
}

export interface SendNotificationOptions {
  /** Slack channel names, without `#`. */
  channels: string[]
  /** Stored as the notification type, to find the notification later. */
  type: string
  /** Users to tag on the message, so they get a Slack notification. */
  ccUserEmails?: string[]
}

interface SendNotificationResponse {
  notificationUuid?: string
  notification_uuid?: string
}

interface DestinationResponse {
  ok?: boolean
  errors?: Array<{ message?: string }>
  percentSuccess?: number
}

interface UpdateNotificationResponse {
  destinationResponse?: Record<string, DestinationResponse>
}

interface GetNotificationResponse {
  notifications?: Array<{
    id?: string
    title?: string
    descriptions?: Array<{ content?: string }>
    destinationAnnotations?: {
      slack?: {
        /** `externalId` is the timestamp of the Slack message, set once CINDY delivered it. */
        channelRecipients?: Array<{ channelName?: string; externalId?: string }>
      }
    }
  }>
}

const DELIVERY_TIMEOUT = 30_000
const DELIVERY_POLL_INTERVAL = 1_000

let authToken: string | undefined

function getAuthToken(): string {
  authToken ??= command`authanywhere --audience notifications --raw`.run().trim()
  return authToken
}

async function callCindy<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  const response = await fetchHandlingError(`${CINDY_API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${getAuthToken()}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return (await response.json()) as T
}

/**
 * Send a message to Slack channels, and wait until Slack has it.
 *
 * CINDY delivers the message asynchronously, and it can't update or reply to a Slack message that
 * is not delivered yet: an update sent too early changes the stored notification but not the Slack
 * message.
 *
 * @returns the UUID of the notification, to update it or reply to it later.
 */
export async function sendNotification(
  message: CindyMessage,
  { channels, type, ccUserEmails }: SendNotificationOptions
): Promise<string> {
  const response = await callCindy<SendNotificationResponse>('POST', '/notifications/send', {
    message: toCindyMessage(message),
    destinations: [slackDestination({ channels, ccUserEmails })],
    annotations: { notification_type: { values: [type] } },
    originService: ORIGIN_SERVICE,
    version: '1',
  })

  const uuid = response.notificationUuid ?? response.notification_uuid
  if (!uuid) {
    throw new Error(`CINDY returned no notification UUID: ${JSON.stringify(response)}`)
  }

  await waitForDelivery(uuid, channels.length)
  return uuid
}

/**
 * Wait until every channel has the Slack message (the channel recipient has a Slack message
 * timestamp), or give up after DELIVERY_TIMEOUT.
 */
async function waitForDelivery(uuid: string, channelCount: number): Promise<void> {
  const deadline = Date.now() + DELIVERY_TIMEOUT
  while (Date.now() < deadline) {
    const { notifications } = await callCindy<GetNotificationResponse>(
      'GET',
      `/notifications?notificationUuid=${encodeURIComponent(uuid)}`
    )
    const recipients = notifications?.[0]?.destinationAnnotations?.slack?.channelRecipients ?? []
    if (recipients.filter((recipient) => recipient.externalId).length >= channelCount) {
      return
    }
    await timeout(DELIVERY_POLL_INTERVAL)
  }
  printWarning(`CINDY notification ${uuid} not delivered to Slack after ${DELIVERY_TIMEOUT / 1000}s`)
}

export interface FoundNotification {
  uuid: string
  title: string
  descriptions: string[]
}

/**
 * Find the notifications of a type sent to a Slack channel, newest first.
 */
export async function findNotifications({
  channel,
  type,
}: {
  channel: string
  type: string
}): Promise<FoundNotification[]> {
  const query = new URLSearchParams({
    destination: 'slack',
    annotations: JSON.stringify({ channel_names: [channel] }),
    'where.clientNotificationType.included': type,
    'order.field': 'ORDER_BY_FIELD_CREATED_AT',
    'order.direction': 'ORDER_BY_DIRECTION_DESC',
  })
  const { notifications } = await callCindy<GetNotificationResponse>('GET', `/notifications?${query.toString()}`)
  return (notifications ?? []).flatMap(({ id, title, descriptions }) =>
    id
      ? [
          {
            uuid: id,
            title: title ?? '',
            descriptions: (descriptions ?? []).map((description) => description.content ?? ''),
          },
        ]
      : []
  )
}

/**
 * Replace the title and descriptions of a notification. The Slack message is edited in place.
 */
export async function updateNotification(uuid: string, message: CindyMessage): Promise<void> {
  const response = await callCindy<UpdateNotificationResponse>('PATCH', '/notifications', {
    notificationUuid: uuid,
    originService: ORIGIN_SERVICE,
    updateMessage: toCindyMessage(message),
  })
  warnOnDestinationErrors('update', response)
}

/**
 * Reply in the Slack thread of a notification.
 */
export async function replyToNotification(
  parentUuid: string,
  message: CindyMessage,
  { ccUserEmails }: { ccUserEmails?: string[] } = {}
): Promise<void> {
  const response = await callCindy<UpdateNotificationResponse>('POST', '/notifications/reply', {
    parentNotificationUuid: parentUuid,
    message: toCindyMessage(message),
    ...(ccUserEmails?.length && { destinations: [slackDestination({ ccUserEmails })] }),
    originService: ORIGIN_SERVICE,
    version: '1',
  })
  warnOnDestinationErrors('reply', response)
}

function toCindyMessage({ title, descriptions }: CindyMessage) {
  return {
    title: { format: 'FORMAT_MARKDOWN', text: title },
    descriptions: descriptions.map((text) => ({ format: 'FORMAT_MARKDOWN', text })),
  }
}

function slackDestination({ channels, ccUserEmails }: { channels?: string[]; ccUserEmails?: string[] }) {
  return {
    name: 'slack',
    annotations: {
      ...(channels?.length && { channel_names: { values: channels } }),
      ...(ccUserEmails?.length && { cc_user_emails: { values: ccUserEmails } }),
    },
  }
}

/**
 * CINDY answers 200 even when a destination fails (e.g. an unknown channel): report it.
 */
function warnOnDestinationErrors(operation: string, response: UpdateNotificationResponse): void {
  for (const [destination, result] of Object.entries(response.destinationResponse ?? {})) {
    if (result.ok === false || result.errors?.length) {
      printWarning(`CINDY ${operation} failed for ${destination}:`, JSON.stringify(result))
    }
  }
}

/**
 * Escape the characters that Slack reads as markup in user content, such as commit subjects.
 */
export function escapeSlackText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function slackLink(url: string, label: string): string {
  return `<${url}|${escapeSlackText(label)}>`
}
