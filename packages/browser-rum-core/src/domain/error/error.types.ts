import type { RawError, ErrorSource } from '@datadog/browser-core'
import type { RumErrorEvent } from '../../rumEvent.types'

/** A WebAssembly module used to symbolicate an error stack trace. */
export interface ErrorWasmModule {
  url: string
  buildId: string
  debugInfoType?: 'dwarf' | 'sourcemap' | 'unknown'
}

/** Error source and stack symbolication details. */
export interface ErrorOptions {
  /** The origin of the error. Defaults to `custom`. */
  source?: ErrorSource
  /** The language or platform of the stack trace. Defaults to `browser`. */
  sourceType?: NonNullable<RumErrorEvent['error']['source_type']>
  wasmModules?: ErrorWasmModule[]
}

export interface RumError extends RawError {
  sourceType?: ErrorOptions['sourceType']
  wasmModules?: ErrorWasmModule[]
}
