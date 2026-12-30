// Only import types: the notifications must work when `yarn` failed, so use the `fetch` of Node.js.
import type { RequestInit, Response } from 'undici'

export class FetchError extends Error {
  public readonly response: Response

  constructor(response: Response, options?: ErrorOptions) {
    super(`HTTP Error Response: ${response.status} ${response.statusText}`, options)
    this.response = response
  }
}

export async function createFetchError(response: Response): Promise<FetchError> {
  let cause: unknown
  const body = await response.text()
  try {
    cause = JSON.parse(body)
  } catch {
    cause = body
  }
  return new FetchError(response, { cause })
}

export async function fetchHandlingError(url: string, options?: RequestInit): Promise<Response> {
  const response = await fetch(url, options)
  if (!response.ok) {
    throw await createFetchError(response)
  }

  return response
}
