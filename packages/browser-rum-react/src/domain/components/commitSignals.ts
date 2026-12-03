import { takePrologueSignals } from './prologueSignals'

/**
 * Assigns the render prologue signals (`prologueSignals.ts`) to commits. React runs a commit's
 * bodies and layout effects before `onCommitFiberRoot`, and its passive effects after it, before
 * the next commit renders. So at a commit, a take holds this commit's bodies and layout effects,
 * and the passive effects of the commit before.
 */

export type RunsAndMs = [runs: number, ms: number]

export interface CommitSignals {
  // Component bodies, render attempts React discarded included.
  bodies: Map<string, RunsAndMs>
  layoutEffects: Map<string, RunsAndMs>
  // First body start to last body end: the render phase, minus React's work before the first
  // stamped body and after the last one.
  renderMs: number | undefined
}

interface PendingSignals {
  bodies: Map<string, RunsAndMs>
  layoutEffects: Map<string, RunsAndMs>
  window: [number, number] | undefined
}

let isRecording = false
let pending: PendingSignals | undefined

export function startCommitSignals(recording: boolean) {
  isRecording = recording
}

export function stopCommitSignals() {
  isRecording = false
  pending = undefined
}

// In the commit listener: the passive effects of the commit before, and this commit's signals.
export function takeCommitSignals(): { passiveEffects: Map<string, RunsAndMs>; commit: CommitSignals } | undefined {
  const passiveEffects = take()
  if (!passiveEffects || !pending) {
    return
  }
  const { bodies, layoutEffects, window } = pending
  pending = undefined
  return { passiveEffects, commit: { bodies, layoutEffects, renderMs: window && window[1] - window[0] } }
}

// Between commits: the passive effects of the latest commit. A render in progress (time-sliced)
// may have run bodies already: they wait for its commit.
export function takePassiveEffects(): Map<string, RunsAndMs> | undefined {
  return take()
}

function take() {
  const signals = isRecording ? takePrologueSignals() : undefined
  if (!signals) {
    return
  }
  const next = pending ?? { bodies: new Map(), layoutEffects: new Map(), window: undefined }
  const passiveEffects = new Map<string, RunsAndMs>()
  for (const id of Object.keys(signals.bodies)) {
    addRuns(next.bodies, id, signals.bodies[id])
  }
  for (const id of Object.keys(signals.effects)) {
    const [passiveRuns, passiveMs, layoutRuns, layoutMs] = signals.effects[id]
    if (passiveRuns) {
      addRuns(passiveEffects, id, [passiveRuns, passiveMs])
    }
    if (layoutRuns) {
      addRuns(next.layoutEffects, id, [layoutRuns, layoutMs])
    }
  }
  if (signals.window) {
    const [start, end] = signals.window
    next.window = next.window ? [Math.min(next.window[0], start), Math.max(next.window[1], end)] : [start, end]
  }
  pending = next
  return passiveEffects
}

export function addRuns(totals: Map<string, RunsAndMs>, id: string, [runs, ms]: RunsAndMs) {
  const total = totals.get(id)
  if (total) {
    total[0] += runs
    total[1] += ms
  } else {
    totals.set(id, [runs, ms])
  }
}
