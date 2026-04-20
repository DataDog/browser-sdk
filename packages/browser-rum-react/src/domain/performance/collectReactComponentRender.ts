import type { Duration, TimeStamp } from '@datadog/js-core/time'
import { getRunningReactProfiler } from '../reactPlugin'

export function collectReactComponentRender({
  component,
  startTime,
  duration,
  phase,
  renderPhaseDuration,
  layoutEffectPhaseDuration,
  effectPhaseDuration,
  baseDurationMs,
}: {
  component: string
  startTime: TimeStamp
  duration: Duration
  phase: 'mount' | 'update' | 'nested-update'
  renderPhaseDuration?: Duration
  layoutEffectPhaseDuration?: Duration
  effectPhaseDuration?: Duration
  /** Base duration in milliseconds as reported by React.Profiler (already a float ms value). */
  baseDurationMs?: number
}) {
  getRunningReactProfiler()?.addComponentRender({
    component,
    startTime,
    duration,
    phase,
    renderPhaseDuration,
    layoutEffectPhaseDuration,
    effectPhaseDuration,
    baseDurationMs,
  })
}
