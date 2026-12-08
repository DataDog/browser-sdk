import type { RawError, ErrorSource } from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import type { RumErrorEvent } from '../../rumEvent.types'

/** A WebAssembly module used to symbolicate a supplied error stack trace. */
export interface ErrorWasmModule {
  url: string
  buildId: string
  debugInfoType?: 'dwarf' | 'sourcemap' | 'unknown'
}

/** Error details captured by a cross-platform SDK, without JavaScript stack parsing. */
export interface ErrorDetails {
  type?: string
  stack?: string
  /** The origin of the error. Defaults to `custom`. */
  source?: ErrorSource
  fingerprint?: string
  /** The language or platform of the supplied stack trace. Defaults to `browser`. */
  sourceType?: NonNullable<RumErrorEvent['error']['source_type']>
  wasmModules?: ErrorWasmModule[]
}

/** Options for reporting an error captured outside the JavaScript runtime. */
export interface ErrorOptions extends ErrorDetails {
  context?: Context
  /** Capture time in milliseconds since the Unix epoch. Defaults to the current time. */
  startTime?: number
}

export interface RumError extends RawError {
  resource?: {
    method: NonNullable<RumErrorEvent['error']['resource']>['method']
    url: string
    statusCode: number
  }
  sourceType?: ErrorDetails['sourceType']
  wasmModules?: ErrorWasmModule[]
}
