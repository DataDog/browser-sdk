import { command } from './command.ts'
import { fetchHandlingError } from './fetchUtils.ts'

/**
 * Client for CINDY (notifications-api), the internal notification service of the Change Governance
 * team. CINDY holds the Slack tokens: it sends the messages for us.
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

const REQUEST_TIMEOUT = 30_000

let authToken: string | undefined

function getAuthToken(): string {
  authToken ??= command`authanywhere --audience notifications --raw`.run().trim()
  return authToken
}

async function callCindy<T>(method: 'POST', path: string, body?: unknown): Promise<T> {
  const response = await fetchHandlingError(`${CINDY_API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${getAuthToken()}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  })
  return (await response.json()) as T
}

/**
 * Send a message to Slack channels.
 *
 * @returns the UUID of the notification.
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

  return uuid
}

function toCindyMessage({ title, descriptions }: CindyMessage) {
  return {
    title: { format: 'FORMAT_MARKDOWN', text: title },
    descriptions: descriptions.map((text) => ({ format: 'FORMAT_MARKDOWN', text })),
  }
}

function slackDestination({ channels, ccUserEmails }: { channels: string[]; ccUserEmails?: string[] }) {
  return {
    name: 'slack',
    annotations: {
      channel_names: { values: channels },
      ...(ccUserEmails?.length && { cc_user_emails: { values: ccUserEmails } }),
    },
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
