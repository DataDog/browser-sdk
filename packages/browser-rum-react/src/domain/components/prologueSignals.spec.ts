import { globalObject } from '@datadog/js-core/util'
import { registerCleanupTask } from '@datadog/browser-core/test'
import type { PrologueSignals } from './prologueSignals'
import { enablePrologueSignals, takePrologueSignals } from './prologueSignals'

type GlobalWithRuntime = typeof globalObject & { $dd_rc?: unknown }

// The `signals` part of the build plugins' `$dd_rc` runtime: `take()` returns what was recorded
// since its last call.
function installFakeRuntime({ v = 5, canRecord = true }: { v?: number; canRecord?: boolean } = {}) {
  let recording = false
  let recorded: PrologueSignals = { bodies: {}, effects: {} }
  const runtime = {
    v,
    signals: {
      enable: jasmine.createSpy('enable').and.callFake(() => {
        recording = canRecord
        return recording
      }),
      take: () => {
        const taken = recorded
        recorded = { bodies: {}, effects: {} }
        return taken
      },
    },
  }
  ;(globalObject as GlobalWithRuntime).$dd_rc = runtime
  registerCleanupTask(() => {
    delete (globalObject as GlobalWithRuntime).$dd_rc
  })
  return {
    runtime,
    // What instrumented code records once recording is on.
    record: (signals: PrologueSignals) => {
      if (recording) {
        recorded = signals
      }
    },
  }
}

describe('prologue signals', () => {
  it('enables recording on a v5 runtime', () => {
    const { runtime } = installFakeRuntime()

    expect(enablePrologueSignals()).toBeTrue()
    expect(runtime.signals.enable).toHaveBeenCalledTimes(1)
  })

  it('takes what the runtime recorded, then nothing until it records again', () => {
    const { record } = installFakeRuntime()
    enablePrologueSignals()
    record({
      bodies: { feedpg01: [2, 1.5] },
      effects: { feedpg01: [1, 0.2, 0, 0] },
      window: [100, 104.5],
    })

    expect(takePrologueSignals()).toEqual({
      bodies: { feedpg01: [2, 1.5] },
      effects: { feedpg01: [1, 0.2, 0, 0] },
      window: [100, 104.5],
    })
    expect(takePrologueSignals()).toEqual({ bodies: {}, effects: {} })
  })

  it('is off on a runtime that cannot record', () => {
    installFakeRuntime({ canRecord: false })

    expect(enablePrologueSignals()).toBeFalse()
  })

  it('is off on a v4 runtime', () => {
    const { runtime } = installFakeRuntime({ v: 4 })

    expect(enablePrologueSignals()).toBeFalse()
    expect(runtime.signals.enable).not.toHaveBeenCalled()
    expect(takePrologueSignals()).toBeUndefined()
  })

  it('is off without a runtime', () => {
    expect(enablePrologueSignals()).toBeFalse()
    expect(takePrologueSignals()).toBeUndefined()
  })
})
