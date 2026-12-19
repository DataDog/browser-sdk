import { globalObject } from '@datadog/js-core/util'
import type { ErrorWithCause } from '@datadog/browser-core'
import type { BrowserWindow } from '../entries/main'
import { LIVE_DEBUGGER_PROBES_GLOBAL } from './abi'
import { display } from './display'
import { compile } from './expression'
import type { CompiledExpression, ExpressionNode } from './expression'
import type { ProbeEntryFn, ProbeRegistry } from './invocation'
import { templateRequiresEvaluation, compileSegments } from './template'
import type { TemplateSegment } from './template'
import type { CaptureOptions } from './capture'

// Sampling rate limits
const DEFAULT_MAX_SNAPSHOTS_PER_SECOND_GLOBALLY = 25
const DEFAULT_MAX_SNAPSHOTS_PER_SECOND_PER_PROBE = 1
const DEFAULT_MAX_NON_SNAPSHOTS_PER_SECOND_PER_PROBE = 5000
const DEFAULT_MAX_SNAPSHOTS_PER_PROBE_LIFETIME = 1000
const DEFAULT_MAX_NON_SNAPSHOTS_PER_PROBE_LIFETIME = 50000
const DEFAULT_MS_BETWEEN_CONDITION_ERRORS = 5 * 60 * 1000

// Global snapshot rate limiting
let globalSnapshotSamplingRateWindowStart = 0
let snapshotsSampledWithinTheLastSecond = 0

export interface ProbeWhere {
  /**
   * Opaque function ID embedded by the build plugin in the instrumented function. Used as-is to match
   * the probe, never computed or parsed.
   */
  functionId: string
  typeName?: string
  methodName?: string
  sourceFile?: string
  lines?: string[]
  /**
   * Ordered parameter and top-level local variable names emitted by the build plugin in SymDB,
   * used to hydrate positional argument and exit-frame arrays into named records.
   */
  paramNames?: string[]
  localNames?: string[]
}

export interface ProbeWhen {
  dsl: string
  json: any
}

export interface ProbeSampling {
  snapshotsPerSecond?: number
}

export interface ProbeBudgetConfiguration {
  maxSnapshotsPerSecondGlobally?: number
  maxSnapshotsPerSecondPerProbe?: number
  maxNonSnapshotsPerSecondPerProbe?: number
  maxSnapshotsPerProbeLifetime?: number
  maxNonSnapshotsPerProbeLifetime?: number
}

export interface ProbeCaptureExpression {
  name: string
  expr: {
    dsl: string
    json: ExpressionNode
  }
  capture?: CaptureOptions
}

export interface CompiledCaptureExpression {
  name: string
  evaluate: CompiledExpression
  capture: CaptureOptions
}

export interface Probe {
  id: string
  version: number
  type: string
  where: ProbeWhere
  when?: ProbeWhen
  template: string
  segments?: TemplateSegment[]
  captureSnapshot: boolean
  capture: CaptureOptions
  captureExpressions?: ProbeCaptureExpression[]
  sampling?: ProbeSampling
  evaluateAt: 'ENTRY' | 'EXIT'
  location?: {
    file?: string
    lines?: string[]
    method?: string
  }
}

export interface InitializedProbe extends Probe {
  condition?: CompiledExpression
  evaluateTemplate?: (context: Record<string, any>) => unknown[]
  compiledCaptureExpressions?: CompiledCaptureExpression[]
  msBetweenSampling: number
  lastCaptureMs: number
  lastConditionErrorMs: number
  eventsSentInLifetime: number
  lifetimeBudgetWarningEmitted: boolean
  discarded: boolean
  rumActionStarted: boolean
}

// Pre-populate with a placeholder key to help V8 optimize property lookups.
// Removing this shows a much larger performance overhead.
// Benchmarks show that using an object is much faster than a Map.
const activeProbes: Record<string, InitializedProbe[]> = {
  // @ts-expect-error - Pre-populate with a placeholder key to help V8 optimize property lookups.
  __placeholder__: undefined,
}
const probeIdToFunctionId: Record<string, string> = {
  // @ts-expect-error - Pre-populate with a placeholder key to help V8 optimize property lookups.
  __placeholder__: undefined,
}
// Entry registry exposed on `globalThis.$dd1` whenever at least one probe is active, and set back
// to `undefined` when dormant so instrumented functions short-circuit on entry without allocating.
let entryFactory: ((probes: InitializedProbe[]) => ProbeEntryFn) | undefined
let activeEntryFunctions: ProbeRegistry = {}

function rebuildActiveEntryFunctions(): void {
  if (!entryFactory) {
    return
  }
  const rebuilt: ProbeRegistry = {}
  let hasActiveFunction = false
  for (const functionId of Object.keys(activeProbes)) {
    if (functionId !== '__placeholder__') {
      const probes = activeProbes[functionId]
      if (probes?.length) {
        rebuilt[functionId] = entryFactory(probes)
        hasActiveFunction = true
      }
    }
  }
  activeEntryFunctions = rebuilt
  ;(globalObject as BrowserWindow)[LIVE_DEBUGGER_PROBES_GLOBAL] = hasActiveFunction ? activeEntryFunctions : undefined
}

/**
 * Enable synchronization of `globalThis.$dd1` with the active probe registry.
 * Called once during `DD_DEBUGGER.init()`.
 */
export function enableProbeRegistry(createEntry: (probes: InitializedProbe[]) => ProbeEntryFn): void {
  entryFactory = createEntry
  rebuildActiveEntryFunctions()
}

/**
 * Disable synchronization of `globalThis.$dd1` (for testing).
 */
export function resetProbeRegistry(): void {
  entryFactory = undefined
  activeEntryFunctions = {}
  delete (globalObject as BrowserWindow)[LIVE_DEBUGGER_PROBES_GLOBAL]
}
let currentProbeBudgetConfiguration: Required<ProbeBudgetConfiguration> = {
  maxSnapshotsPerSecondGlobally: DEFAULT_MAX_SNAPSHOTS_PER_SECOND_GLOBALLY,
  maxSnapshotsPerSecondPerProbe: DEFAULT_MAX_SNAPSHOTS_PER_SECOND_PER_PROBE,
  maxNonSnapshotsPerSecondPerProbe: DEFAULT_MAX_NON_SNAPSHOTS_PER_SECOND_PER_PROBE,
  maxSnapshotsPerProbeLifetime: DEFAULT_MAX_SNAPSHOTS_PER_PROBE_LIFETIME,
  maxNonSnapshotsPerProbeLifetime: DEFAULT_MAX_NON_SNAPSHOTS_PER_PROBE_LIFETIME,
}

export function setProbeBudgetConfiguration(configuration: ProbeBudgetConfiguration = {}): void {
  currentProbeBudgetConfiguration = {
    maxSnapshotsPerSecondGlobally: normalizeProbeBudgetRate(
      configuration.maxSnapshotsPerSecondGlobally,
      DEFAULT_MAX_SNAPSHOTS_PER_SECOND_GLOBALLY
    ),
    maxSnapshotsPerSecondPerProbe: normalizeProbeBudgetRate(
      configuration.maxSnapshotsPerSecondPerProbe,
      DEFAULT_MAX_SNAPSHOTS_PER_SECOND_PER_PROBE
    ),
    maxNonSnapshotsPerSecondPerProbe: normalizeProbeBudgetRate(
      configuration.maxNonSnapshotsPerSecondPerProbe,
      DEFAULT_MAX_NON_SNAPSHOTS_PER_SECOND_PER_PROBE
    ),
    maxSnapshotsPerProbeLifetime: normalizeProbeLifetimeLimit(
      configuration.maxSnapshotsPerProbeLifetime,
      DEFAULT_MAX_SNAPSHOTS_PER_PROBE_LIFETIME
    ),
    maxNonSnapshotsPerProbeLifetime: normalizeProbeLifetimeLimit(
      configuration.maxNonSnapshotsPerProbeLifetime,
      DEFAULT_MAX_NON_SNAPSHOTS_PER_PROBE_LIFETIME
    ),
  }
}

export function resetProbeBudgetConfiguration(): void {
  setProbeBudgetConfiguration()
}

/**
 * Add a probe to the registry
 *
 * @param probe - The probe configuration
 */
export function addProbe(probe: Probe): void {
  initializeProbe(probe)
  const functionId = probe.where.functionId
  const existing = Object.prototype.hasOwnProperty.call(activeProbes, functionId) ? activeProbes[functionId] : undefined
  const probes = existing ? existing.concat(probe) : [probe]
  activeProbes[functionId] = probes
  probeIdToFunctionId[probe.id] = functionId
  if (entryFactory) {
    activeEntryFunctions[functionId] = entryFactory(probes)
    ;(globalObject as BrowserWindow)[LIVE_DEBUGGER_PROBES_GLOBAL] = activeEntryFunctions
  }
}

/**
 * Get initialized probes by function ID
 *
 * @param functionId - The probe function ID
 * @returns The initialized probes
 */
export function getProbes(functionId: string): InitializedProbe[] | undefined {
  return activeProbes[functionId]
}

/**
 * Get all active probes across all functions
 *
 * @returns Array of all active probes
 */
export function getAllProbes(): InitializedProbe[] {
  const allProbes: InitializedProbe[] = []
  for (const probes of Object.values(activeProbes)) {
    if (probes) {
      allProbes.push(...probes)
    }
  }
  return allProbes
}

/**
 * Remove a probe from the registry.
 *
 * Passing an initialized probe removes only that exact registered instance, so
 * stale in-flight returns cannot remove a newer replacement with the same id.
 */
export function removeProbe(id: string): void
export function removeProbe(probe: InitializedProbe): void
export function removeProbe(idOrProbe: string | InitializedProbe): void {
  const id = typeof idOrProbe === 'string' ? idOrProbe : idOrProbe.id
  const expectedProbe = typeof idOrProbe === 'string' ? undefined : idOrProbe
  const functionId = probeIdToFunctionId[id]
  if (!functionId) {
    if (expectedProbe) {
      // Identity-checked removal is best-effort: the in-flight probe instance
      // may already have been removed or replaced by the delivery API.
      return
    }
    throw new Error(`Probe with id ${id} not found`)
  }
  const probes = activeProbes[functionId]
  if (!probes) {
    if (expectedProbe) {
      // The id mapping can outlive the probe array briefly for stale in-flight
      // instances; there is nothing left for this instance to unregister.
      return
    }
    throw new Error(`Probes with function id ${functionId} not found`)
  }
  for (let i = 0; i < probes.length; i++) {
    const probe = probes[i]
    if (probe.id === id && (!expectedProbe || probe === expectedProbe)) {
      const remainingProbes = probes.slice(0, i).concat(probes.slice(i + 1))
      if (remainingProbes.length === 0) {
        delete activeProbes[functionId]
        // Rebuild a fresh object rather than deleting from `activeEntryFunctions` to avoid
        // delete-triggered dictionary-mode transitions for small registries, and toggle `$dd1` back
        // to `undefined` when empty.
        rebuildActiveEntryFunctions()
      } else {
        activeProbes[functionId] = remainingProbes
        if (entryFactory) {
          activeEntryFunctions[functionId] = entryFactory(remainingProbes)
        }
      }
      delete probeIdToFunctionId[id]
      return
    }
  }
  const hasReplacementWithSameId = expectedProbe && probes.some((probe) => probe.id === id)
  if (hasReplacementWithSameId) {
    // Stale in-flight instance: a replacement with the same id is already registered.
    return
  }

  // No matching registered probe exists, so the id mapping is orphaned.
  delete probeIdToFunctionId[id]
  if (activeProbes[functionId]?.length === 0) {
    delete activeProbes[functionId]
    rebuildActiveEntryFunctions()
  }
}

/**
 * Clear all probes (useful for testing)
 */
export function clearProbes(): void {
  for (const probes of Object.values(activeProbes)) {
    if (probes) {
      for (const probe of probes) {
        // Unlike removeProbe(), clearProbes() is an aggressive teardown used by
        // tests and the delivery API circuit breaker. Discard in-flight entries so
        // stale captured probe instances cannot emit after the debugger is disabled.
        probe.discarded = true
      }
    }
  }
  for (const functionId of Object.keys(activeProbes)) {
    if (functionId !== '__placeholder__') {
      delete activeProbes[functionId]
    }
  }
  for (const probeId of Object.keys(probeIdToFunctionId)) {
    if (probeId !== '__placeholder__') {
      delete probeIdToFunctionId[probeId]
    }
  }
  activeEntryFunctions = {}
  if (entryFactory) {
    ;(globalObject as BrowserWindow)[LIVE_DEBUGGER_PROBES_GLOBAL] = undefined
  }
  globalSnapshotSamplingRateWindowStart = 0
  snapshotsSampledWithinTheLastSecond = 0
}

/**
 * Check global snapshot sampling budget
 *
 * @param now - Current timestamp in milliseconds
 * @param captureSnapshot - Whether this probe captures snapshots
 * @returns True if within budget, false if rate limited
 */
export function checkGlobalSnapshotBudget(now: number, captureSnapshot: boolean): boolean {
  // Only enforce global budget for probes that capture snapshots or capture expressions
  if (!captureSnapshot) {
    return true
  }

  // Reset counter if a second has passed
  // This algorithm is not a perfect sliding window, but it's quick and easy
  if (now - globalSnapshotSamplingRateWindowStart > 1000) {
    snapshotsSampledWithinTheLastSecond = 1
    globalSnapshotSamplingRateWindowStart = now
    return true
  }

  // Check if we've exceeded the global limit
  if (snapshotsSampledWithinTheLastSecond >= currentProbeBudgetConfiguration.maxSnapshotsPerSecondGlobally) {
    return false
  }

  // Increment counter and allow
  snapshotsSampledWithinTheLastSecond++
  return true
}

function hasProbeLifetimeBudgetRemaining(probe: InitializedProbe): boolean {
  if (isProbeLifetimeBudgetExhausted(probe)) {
    if (!probe.lifetimeBudgetWarningEmitted) {
      probe.lifetimeBudgetWarningEmitted = true
      display.warn(
        `Probe ${probe.id} version ${probe.version} reached max ${
          isSnapshotProducingProbe(probe) ? 'snapshot' : 'non-snapshot'
        } events per lifetime: ${getMaxProbeLifetimeEvents(probe)}`
      )
    }
    return false
  }

  return true
}

export function enforceProbeLifetimeBudget(probe: InitializedProbe): boolean {
  if (!hasProbeLifetimeBudgetRemaining(probe)) {
    removeProbe(probe)
    return false
  }

  return true
}

export function recordProbeEventSent(probe: InitializedProbe): void {
  probe.eventsSentInLifetime++
  if (isProbeLifetimeBudgetExhausted(probe)) {
    removeProbe(probe)
  }
}

export function isProbeLifetimeBudgetExhausted(probe: InitializedProbe): boolean {
  return probe.eventsSentInLifetime >= getMaxProbeLifetimeEvents(probe)
}

export function checkConditionErrorBudget(probe: InitializedProbe, now: number): boolean {
  if (now - probe.lastConditionErrorMs < DEFAULT_MS_BETWEEN_CONDITION_ERRORS) {
    return false
  }

  probe.lastConditionErrorMs = now
  return true
}

/**
 * Initialize a probe by preprocessing template segments, conditions, and sampling
 *
 * @param probe - The probe configuration
 */
export function initializeProbe(probe: Probe): asserts probe is InitializedProbe {
  // Compile condition if present
  try {
    if (probe.when?.json) {
      ;(probe as InitializedProbe).condition = compile(probe.when.json)
    }
  } catch (err) {
    // TODO: Report to the debugger intake as a diagnostics message with state ERROR.
    const conditionError = new Error(
      `Cannot compile condition expression: ${probe.when!.dsl} (probe: ${probe.id}, version: ${probe.version})`
    )
    ;(conditionError as ErrorWithCause).cause = err
    throw conditionError
  }

  if (templateRequiresEvaluation(probe.segments)) {
    ;(probe as InitializedProbe).evaluateTemplate = compileSegments(probe.segments!)
  }
  delete probe.segments

  if (!probe.captureSnapshot && probe.captureExpressions?.length) {
    ;(probe as InitializedProbe).compiledCaptureExpressions = compileCaptureExpressions(probe)
  }
  delete probe.captureExpressions

  // Optimize for fast calculations when probe is hit - calculate sampling budget
  const snapshotsPerSecond =
    probe.sampling?.snapshotsPerSecond ??
    (isSnapshotProducingProbe(probe)
      ? currentProbeBudgetConfiguration.maxSnapshotsPerSecondPerProbe
      : currentProbeBudgetConfiguration.maxNonSnapshotsPerSecondPerProbe)
  ;(probe as InitializedProbe).msBetweenSampling = (1 / snapshotsPerSecond) * 1000 // Convert to milliseconds
  ;(probe as InitializedProbe).lastCaptureMs = -Infinity // Initialize to -Infinity to allow first call
  ;(probe as InitializedProbe).lastConditionErrorMs = -Infinity
  ;(probe as InitializedProbe).eventsSentInLifetime = 0
  ;(probe as InitializedProbe).lifetimeBudgetWarningEmitted = false
  ;(probe as InitializedProbe).discarded = false
  ;(probe as InitializedProbe).rumActionStarted = false
}

function normalizeProbeLifetimeLimit(limit: number | undefined, defaultLimit: number): number {
  return typeof limit === 'number' && Number.isFinite(limit) && limit >= 0 ? limit : defaultLimit
}

function normalizeProbeBudgetRate(rate: number | undefined, defaultRate: number): number {
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : defaultRate
}

function getMaxProbeLifetimeEvents(probe: InitializedProbe): number {
  return isSnapshotProducingProbe(probe)
    ? currentProbeBudgetConfiguration.maxSnapshotsPerProbeLifetime
    : currentProbeBudgetConfiguration.maxNonSnapshotsPerProbeLifetime
}

function isSnapshotProducingProbe(probe: Probe): boolean {
  return (
    probe.captureSnapshot ||
    (probe.captureExpressions?.length ?? (probe as InitializedProbe).compiledCaptureExpressions?.length ?? 0) > 0
  )
}

function compileCaptureExpressions(probe: Probe): CompiledCaptureExpression[] {
  return probe.captureExpressions!.map((captureExpression) => {
    try {
      return {
        name: captureExpression.name,
        evaluate: compile(captureExpression.expr.json),
        capture: {
          maxReferenceDepth: captureExpression.capture?.maxReferenceDepth ?? probe.capture?.maxReferenceDepth,
          maxCollectionSize: captureExpression.capture?.maxCollectionSize ?? probe.capture?.maxCollectionSize,
          maxFieldCount: captureExpression.capture?.maxFieldCount ?? probe.capture?.maxFieldCount,
          maxLength: captureExpression.capture?.maxLength ?? probe.capture?.maxLength,
        },
      }
    } catch (err) {
      const captureExpressionError = new Error(
        `Cannot compile capture expression: ${captureExpression.name} (probe: ${probe.id}, version: ${probe.version})`
      )
      ;(captureExpressionError as ErrorWithCause).cause = err
      throw captureExpressionError
    }
  })
}
