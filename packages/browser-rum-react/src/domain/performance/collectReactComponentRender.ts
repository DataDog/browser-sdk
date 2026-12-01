import type { Duration, RelativeTime, TimeStamp } from '@datadog/js-core/time'
import { getRunningReactProfiler } from '../reactPlugin'

export function collectReactComponentRender({
  component,
  startTime,
  relativeStartTime,
  commitTime,
  duration,
  phase,
  renderPhaseDuration,
  layoutEffectPhaseDuration,
  effectPhaseDuration,
  baseDurationMs,
}: {
  component: string
  startTime: TimeStamp
  relativeStartTime?: RelativeTime
  commitTime?: RelativeTime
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
    relativeStartTime,
    commitTime,
    duration,
    phase,
    renderPhaseDuration,
    layoutEffectPhaseDuration,
    effectPhaseDuration,
    baseDurationMs,
  })
}
