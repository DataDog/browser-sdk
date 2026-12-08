import type { ErrorSource } from '@datadog/browser-core'

/**
 * Error source details.
 *
 * @internal
 */
export interface ErrorOptions {
  /** The origin of the error. Defaults to `custom`. */
  source?: ErrorSource
}
