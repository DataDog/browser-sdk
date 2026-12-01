import { version as reactPackageVersion } from 'react'
import { addTelemetryDebug } from '@datadog/browser-core'
import { globalObject } from '@datadog/js-core/util'

/**
 * Single gate for everything that reads React internals (fibers, the commit walk). It fails
 * closed on React majors the readers weren't checked against, and reports once per page when it
 * does, or when React rendered without injecting into the build plugins' DevTools hook.
 */

const SUPPORTED_MAJORS = ['18', '19']

interface DevtoolsRenderers {
  renderers: Array<{ id: number; version?: string }>
}

let hasReportedDisabled = false
let hasReportedLateHook = false

export function isSupportedReactVersion(version: string | undefined) {
  return !!version && SUPPORTED_MAJORS.includes(version.split('.')[0])
}

// Renderers that injected into the hook decide; with none (late installer), the `react` package
// version does.
export function isReactAdapterEnabled() {
  const renderers = getDevtools()?.renderers ?? []
  const versions = renderers.length ? renderers.map((renderer) => renderer.version) : [reactPackageVersion]
  const isEnabled = versions.every(isSupportedReactVersion)
  if (!isEnabled) {
    reportUnsupportedReact(versions)
  }
  return isEnabled
}

export function reportUnsupportedReact(versions: Array<string | undefined>) {
  if (!hasReportedDisabled) {
    hasReportedDisabled = true
    // monitor-until: forever, React releases can break the internals we read
    addTelemetryDebug('React adapter disabled', { react_versions: versions.join(',') })
  }
}

// A fiber on a DOM node proves React rendered; no renderer in the hook means it injected first.
export function reportFiberFound() {
  if (getDevtools()?.renderers.length === 0 && !hasReportedLateHook) {
    hasReportedLateHook = true
    // monitor-until: forever, render signals are off on these pages
    addTelemetryDebug('React hook installed late', { react_version: reactPackageVersion })
  }
}

function getDevtools(): DevtoolsRenderers | undefined {
  return (globalObject as { $dd_rc?: { devtools?: DevtoolsRenderers } }).$dd_rc?.devtools
}
