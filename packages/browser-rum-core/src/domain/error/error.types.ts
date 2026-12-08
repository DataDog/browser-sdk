import type { RawError, ErrorSource } from '@datadog/browser-core'

/** A WebAssembly module used to symbolicate an error stack trace. */
export interface ErrorWasmModule {
  url: string
  buildId: string
  debugInfoType?: 'dwarf' | 'sourcemap' | 'unknown'
}

/**
 * Error source and stack symbolication details.
 *
 * @internal
 */
export interface ErrorOptions {
  /** The origin of the error. Defaults to `custom`. */
  source?: ErrorSource
  /** The language or platform of the stack trace. Defaults to `browser`. */
  sourceType?: 'browser' | 'browser+wasm'
  wasmModules?: ErrorWasmModule[]
}

export interface RumError extends RawError {
  sourceType?: ErrorOptions['sourceType']
  wasmModules?: ErrorWasmModule[]
}
