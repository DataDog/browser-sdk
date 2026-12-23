/**
 * Entry point that exports the recorder and profiler boot APIs, without the recording domain
 * code. Bundlers that use this entry point can keep the recorder code in the lazily-loaded chunk,
 * unlike `internal` which also re-exports snapshot helpers from the recording domain.
 *
 * WARNING: this module is not intended for public usages, and won't follow semver for breaking
 * changes.
 */
export { makeRecorderApi } from '../boot/recorderApi'
export { makeProfilerApi } from '../boot/profilerApi'
