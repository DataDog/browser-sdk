import { deepClone, globalObject } from '@datadog/js-core/util'
import { isSafari } from '@datadog/browser-core'
import { clocksNow, clocksOrigin } from '@datadog/js-core/time'
import type { RelativeTime, TimeStamp } from '@datadog/js-core/time'
import type {
  ProfilerExtension,
  ProfilerExtensionTraceParams,
  ProfilerHost,
  RumPlugin,
} from '@datadog/browser-rum-core'
import { createSessionManagerMock, mockClock, registerCleanupTask } from '@datadog/browser-core/test'
import { mockedTrace } from '../test-utils/mockedTrace'
import { buildWorkerProfilerDebugIds } from './workerDebugIds'
import {
  createWorkerProfilingPort,
  profileWorker,
  resetWorkerProfilingPlugin,
  workerProfilingPlugin,
} from './workerProfilingPlugin'
import type { WorkerToMainMessage } from './workerProtocol'

function createMockWorker() {
  const receivedPorts: MessagePort[] = []
  const postMessage = jasmine.createSpy('postMessage').and.callFake((_data: unknown, transfer?: Transferable[]) => {
    if (transfer?.[0]) {
      receivedPorts.push(transfer[0] as MessagePort)
    }
  })
  const terminate = jasmine.createSpy('terminate')
  return {
    worker: { postMessage, terminate } as unknown as Worker,
    postMessage,
    terminate,
    receivedPorts,
  }
}

// Safari does not support the JS Self-Profiling API: skip these suites there.
const describeUnlessSafari = isSafari() ? xdescribe : describe
describeUnlessSafari('workerProfilingPlugin', () => {
  afterEach(() => {
    resetWorkerProfilingPlugin()
  })

  it('auto-registers with DD_RUM.onReady -> DD_RUM.addPlugin when profileWorker() is called', () => {
    const addPluginSpy = jasmine.createSpy('addPlugin')
    const originalRum = (globalObject as { DD_RUM?: unknown }).DD_RUM
    registerCleanupTask(() => {
      ;(globalObject as { DD_RUM?: unknown }).DD_RUM = originalRum
    })

    ;(globalObject as { DD_RUM?: unknown }).DD_RUM = {
      onReady: (cb: () => void) => cb(),
      addPlugin: addPluginSpy,
    }

    const { worker, receivedPorts } = createMockWorker()
    profileWorker(worker, { name: 'auto-worker' })

    expect(addPluginSpy).toHaveBeenCalledTimes(1)
    const plugin = addPluginSpy.calls.mostRecent().args[0] as RumPlugin
    expect(plugin.name).toBe('worker-profiling')

    receivedPorts[0].close()
  })

  it('is idempotent when profileWorker() is called twice for the same Worker', () => {
    const { worker, postMessage, receivedPorts } = createMockWorker()

    const first = profileWorker(worker, { name: 'dup-worker' })
    const second = profileWorker(worker, { name: 'dup-worker' })

    expect(second).toBe(first)
    expect(postMessage).toHaveBeenCalledTimes(1)
    receivedPorts[0].close()
  })

  it('immediately discards pending workers when running on browser-rum-slim (no registerProfilerExtension)', async () => {
    const { worker, receivedPorts, terminate } = createMockWorker()
    const handle = profileWorker(worker)

    const plugin = workerProfilingPlugin()
    plugin.onRumStart?.({
      sessionManager: createSessionManagerMock().setId('session-1'),
      // browser-rum-slim omits registerProfilerExtension
    })

    const receivedMessage = await new Promise<unknown>((resolve) => {
      receivedPorts[0].onmessage = (event) => resolve(event.data)
    })
    expect(receivedMessage).toEqual({ type: 'stop', discard: true })
    receivedPorts[0].close()

    await handle.terminate()
    expect(terminate).toHaveBeenCalledTimes(1)
  })

  it('normalizes worker timestamps onto page clocksOrigin, sanitizes worker_name, and resolves worker debugIds', async () => {
    const clock = mockClock()
    clock.tick(5000)
    const workerTimeOrigin = clocksNow().timeStamp
    const workerOriginOffset = workerTimeOrigin - clocksOrigin().timeStamp

    const emitted: ProfilerExtensionTraceParams[] = []
    let resolveEmitted!: () => void
    const emittedPromise = new Promise<void>((resolve) => {
      resolveEmitted = resolve
    })
    let registeredExtension: ProfilerExtension | undefined

    const plugin = workerProfilingPlugin()
    plugin.onRumStart?.({
      sessionManager: createSessionManagerMock().setId('session-1'),
      registerProfilerExtension: (ext) => {
        registeredExtension = ext
      },
    })

    const host: ProfilerHost = {
      mainThreadId: 'main-thread-42',
      sampleIntervalMs: 10,
      collectIntervalMs: 60_000,
      getSessionId: () => 'session-1',
      emitTrace: (params) => {
        emitted.push(params)
        resolveEmitted()
      },
    }

    const portHandle = createWorkerProfilingPort({ name: '  my, heavy worker  ' })
    registeredExtension!.onStart(host)

    const workerUrl = 'https://example.com/worker.js'
    const rawSamples = [
      { timestamp: 10, stackId: 0 },
      { timestamp: 20, stackId: 1 },
    ]
    const trace = { ...deepClone(mockedTrace), resources: [workerUrl], samples: deepClone(rawSamples) }

    portHandle.port.postMessage({
      type: 'trace',
      workerId: 'w-ignored',
      trace,
      startClocks: { relative: 10 as RelativeTime, timeStamp: (workerTimeOrigin + 10) as TimeStamp },
      endClocks: { relative: 35 as RelativeTime, timeStamp: (workerTimeOrigin + 35) as TimeStamp },
      timeOrigin: workerTimeOrigin,
      sampleInterval: 16,
      sourceCodeContext: {
        [`Error: ctx\n    at work (${workerUrl}:1:1)`]: { ddDebugId: 'worker-debug-1' },
      },
      reason: 'interval',
    } satisfies WorkerToMainMessage)

    await emittedPromise

    expect(emitted.length).toBe(1)
    expect(emitted[0].startClocks.relative).toBe((workerOriginOffset + 10) as RelativeTime)
    expect(emitted[0].endClocks.relative).toBe((workerOriginOffset + 35) as RelativeTime)
    expect(emitted[0].trace.samples).toEqual([
      { timestamp: workerOriginOffset + 10, stackId: 0 },
      { timestamp: workerOriginOffset + 20, stackId: 1 },
    ])
    expect(emitted[0].sampleInterval).toBe(16)
    expect(emitted[0].debugIds).toEqual([{ resourceId: 0, debugId: 'worker-debug-1' }])
    expect(emitted[0].extraTags).toContain('thread_type:worker')
    expect(emitted[0].extraTags).toContain('main_thread_id:main-thread-42')
    expect(emitted[0].extraTags).toContain('parent_thread_id:main-thread-42')
    expect(emitted[0].extraTags).toContain('worker_name:my_heavy_worker')

    registeredExtension!.onStop({ discard: true, closePorts: true })
    portHandle.port.close()
  })
})

describeUnlessSafari('buildWorkerProfilerDebugIds', () => {
  it('resolves worker resource debug IDs from forwarded sourceCodeContext', () => {
    const workerUrl = 'http://example.com/worker.js'
    const otherUrl = 'http://example.com/other.js'

    const debugIds = buildWorkerProfilerDebugIds([otherUrl, workerUrl], {
      [`Error: ctx\n    at fn (${workerUrl}:1:1)`]: { ddDebugId: 'worker-debug-id' },
    })

    expect(debugIds).toEqual([{ resourceId: 1, debugId: 'worker-debug-id' }])
  })

  it('returns undefined when no sourceCodeContext is provided', () => {
    expect(buildWorkerProfilerDebugIds(['http://example.com/worker.js'])).toBeUndefined()
  })
})
