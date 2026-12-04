import { deepClone } from '@datadog/js-core/util'
import type { Profiler, ProfilerConstructor, ProfilerTrace } from '@datadog/js-core/util'
import { createIdentityEncoder, display, isSafari } from '@datadog/browser-core'
import { LifeCycle, createHooks } from '@datadog/browser-rum-core'
import {
  createSessionManagerMock,
  mockEventBridge,
  replaceMockableWithSpy,
  restorePageVisibility,
  setPageVisibility,
} from '@datadog/browser-core/test'
import { mockRumConfiguration, mockViewHistory } from '../../../../../browser-rum-core/test'
import { mockProfiler } from '../../../../test'
import { mockedTrace } from '../test-utils/mockedTrace'
import { createRumProfiler } from '../datadogProfiler'
import { checkProfilingQuota } from '../quotaCheck'
import { startProfilingContext } from '../profilingContext'
import { createBridgeEmitter } from '../transport/profilingBridge'
import type { ProfilingPayload } from '../types'
import type { WorkerTraceAssemblyParams } from './workerProfilerCoordinator'
import { createWorkerProfilerCoordinator } from './workerProfilerCoordinator'
import { createWorkerProfiler } from './workerProfiler'
import type { WorkerGlobalTarget } from './workerProfiler'
import { profileWorker, resetWorkerProfilingPlugin, workerProfilingPlugin } from './workerProfilingPlugin'

interface SimulatedWorker {
  readonly worker: Worker
  readonly profiler: ReturnType<typeof createWorkerProfiler>
  readonly instances: Array<Profiler & { triggerBufferFull: () => void }>
  readonly terminateSpy: jasmine.Spy
  readonly closeSpy: jasmine.Spy
}

function createSimulatedWorker(
  options: { name?: string; url?: string; profilerError?: Error; trace?: ProfilerTrace } = {}
): SimulatedWorker {
  const instances: Array<Profiler & { triggerBufferFull: () => void }> = []
  const messageTarget = new EventTarget()
  const closeSpy = jasmine.createSpy('self.close')
  const terminateSpy = jasmine.createSpy('worker.terminate')
  const trace = options.trace ?? deepClone(mockedTrace)

  const ProfilerCtor = function FakeWorkerProfiler(this: Profiler & { triggerBufferFull: () => void }) {
    if (options.profilerError) {
      throw options.profilerError
    }
    const listeners = new Set<() => void>()
    let stopped = false
    Object.defineProperty(this, 'sampleInterval', { value: 10 })
    Object.defineProperty(this, 'stopped', { get: () => stopped })
    this.stop = () => {
      stopped = true
      return Promise.resolve(deepClone(trace))
    }
    this.addEventListener = ((type: string, listener: () => void) => {
      if (type === 'samplebufferfull') {
        listeners.add(listener)
      }
    }) as Profiler['addEventListener']
    this.removeEventListener = ((type: string, listener: () => void) => {
      if (type === 'samplebufferfull') {
        listeners.delete(listener)
      }
    }) as Profiler['removeEventListener']
    this.dispatchEvent = () => true
    this.triggerBufferFull = () => {
      listeners.forEach((fn) => fn())
    }
    instances.push(this)
  } as unknown as ProfilerConstructor

  const target: WorkerGlobalTarget = {
    Profiler: ProfilerCtor,
    name: options.name ?? '',
    location: { href: options.url ?? 'https://example.com/assets/compute.worker.js?v=1' },
    addEventListener: (type, listener) => {
      messageTarget.addEventListener(type, listener as EventListener)
    },
    removeEventListener: (type, listener) => {
      messageTarget.removeEventListener(type, listener as EventListener)
    },
    close: closeSpy,
  }

  const profiler = createWorkerProfiler({}, target)

  const worker = {
    postMessage: (data: unknown, transfer?: Transferable[]) => {
      const ports = (transfer ?? []).filter((t): t is MessagePort => t instanceof MessagePort)
      messageTarget.dispatchEvent(new MessageEvent('message', { data, ports }))
    },
    terminate: terminateSpy,
  } as unknown as Worker

  return { worker, profiler, instances, terminateSpy, closeSpy }
}

async function waitForCondition(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error('Timed out waiting for condition')
    }
    await new Promise((r) => setTimeout(r, 5))
  }
}

// Safari does not support the JS Self-Profiling API: skip these suites there.
const describeUnlessSafari = isSafari() ? xdescribe : describe
describeUnlessSafari('workerProfilerCoordinator', () => {
  afterEach(() => {
    restorePageVisibility()
    resetWorkerProfilingPlugin()
  })

  it('connects a top-level worker, emits traces, and resolves script basename fallback name', async () => {
    const assembled: WorkerTraceAssemblyParams[] = []
    const coordinator = createWorkerProfilerCoordinator(
      (params) => assembled.push(params),
      { sampleIntervalMs: 10, collectIntervalMs: 60_000, minProfileDurationMs: 5000 },
      () => 'session-1',
      'main-thread-1'
    )
    coordinator.start()

    const sim = createSimulatedWorker({ url: 'https://example.com/assets/image-decoder.js?hash=abc' })
    const channel = new MessageChannel()
    coordinator.attachWorkerPort({ workerId: 'worker-1', port: channel.port1, worker: sim.worker })
    sim.profiler.connect(channel.port2)

    await waitForCondition(() => sim.instances.length === 1)
    await new Promise((r) => setTimeout(r, 15))
    sim.instances[0].triggerBufferFull()

    await waitForCondition(() => assembled.length === 1)
    expect(assembled[0]).toEqual(
      jasmine.objectContaining({
        sessionId: 'session-1',
        workerId: 'worker-1',
        parentThreadId: 'main-thread-1',
        workerName: 'image-decoder.js',
      })
    )

    await coordinator.stopWorker('worker-1', { flush: true })
    await waitForCondition(() => assembled.length === 2)
    expect(coordinator.getActiveWorkerCount()).toBe(0)
  })

  it('omits workerName fallback for blob: URLs to avoid high-cardinality tags', async () => {
    const assembled: WorkerTraceAssemblyParams[] = []
    const coordinator = createWorkerProfilerCoordinator(
      (params) => assembled.push(params),
      { sampleIntervalMs: 10, collectIntervalMs: 60_000, minProfileDurationMs: 5000 },
      () => 'session-1',
      'main-thread-1'
    )
    coordinator.start()

    const sim = createSimulatedWorker({ name: '', url: 'blob:https://example.com/1234-5678' })
    const channel = new MessageChannel()
    coordinator.attachWorkerPort({ workerId: 'blob-worker', port: channel.port1, worker: sim.worker })
    sim.profiler.connect(channel.port2)

    await new Promise((r) => setTimeout(r, 15))
    await sim.profiler.close()

    await waitForCondition(() => assembled.length === 1)
    expect(assembled[0].workerName).toBeUndefined()
    expect(coordinator.getActiveWorkerCount()).toBe(0)
  })

  it('supports arbitrarily nested dedicated workers communicating directly with the main thread', async () => {
    const assembled: WorkerTraceAssemblyParams[] = []
    const coordinator = createWorkerProfilerCoordinator(
      (params) => assembled.push(params),
      { sampleIntervalMs: 10, collectIntervalMs: 60_000, minProfileDurationMs: 5000 },
      () => 'session-nested',
      'main-id-1'
    )
    coordinator.start()

    // Top-level worker
    const parentSim = createSimulatedWorker({ name: 'parent-worker' })
    const parentChannel = new MessageChannel()
    coordinator.attachWorkerPort({ workerId: 'parent-id', port: parentChannel.port1, worker: parentSim.worker })
    parentSim.profiler.connect(parentChannel.port2)

    // Nested child worker spawned from parent worker
    const childSim = createSimulatedWorker({ name: 'child-worker' })
    const childHandle = parentSim.profiler.profileWorker(childSim.worker, { name: 'child-worker' })

    await waitForCondition(() => coordinator.getActiveWorkerCount() === 2)
    await new Promise((r) => setTimeout(r, 15))

    // Parent closes gracefully; child stays connected directly to main thread!
    await parentSim.profiler.close()
    await waitForCondition(() => assembled.length === 1)
    expect(assembled[0]).toEqual(
      jasmine.objectContaining({
        workerId: 'parent-id',
        parentThreadId: 'main-id-1',
        workerName: 'parent-worker',
      })
    )
    expect(coordinator.getActiveWorkerCount()).toBe(1)

    // Child keeps flushing straight to main thread even after parent closed!
    childSim.instances[0].triggerBufferFull()
    await waitForCondition(() => assembled.length === 2)
    expect(assembled[1]).toEqual(
      jasmine.objectContaining({
        parentThreadId: 'parent-id',
        workerName: 'child-worker',
      })
    )

    // Child closes cleanly
    await childSim.profiler.close()
    await waitForCondition(() => assembled.length === 3 && coordinator.getActiveWorkerCount() === 0)
    await childHandle.stop()
  })

  it('flushes and terminates a nested worker via parent subHandle.terminate()', async () => {
    const assembled: WorkerTraceAssemblyParams[] = []
    const coordinator = createWorkerProfilerCoordinator(
      (params) => assembled.push(params),
      { sampleIntervalMs: 10, collectIntervalMs: 60_000, minProfileDurationMs: 5000 },
      () => 'session-nested',
      'main-id-1'
    )
    coordinator.start()

    const parentSim = createSimulatedWorker({ name: 'parent-worker' })
    const parentChannel = new MessageChannel()
    coordinator.attachWorkerPort({ workerId: 'parent-id', port: parentChannel.port1, worker: parentSim.worker })
    parentSim.profiler.connect(parentChannel.port2)

    const childSim = createSimulatedWorker({ name: 'child-worker' })
    const childHandle = parentSim.profiler.profileWorker(childSim.worker, { name: 'child-worker' })

    await waitForCondition(() => coordinator.getActiveWorkerCount() === 2)
    await new Promise((r) => setTimeout(r, 15))

    await childHandle.terminate(500)

    expect(childSim.terminateSpy).toHaveBeenCalledTimes(1)
    expect(assembled.length).toBe(1)
    expect(assembled[0].workerName).toBe('child-worker')
    expect(coordinator.getActiveWorkerCount()).toBe(1)

    await parentSim.profiler.close()
    await waitForCondition(() => coordinator.getActiveWorkerCount() === 0)
  })

  it('warns when a worker reports missing Document-Policy header', async () => {
    const warnSpy = spyOn(display, 'warn')
    const coordinator = createWorkerProfilerCoordinator(
      () => undefined,
      { sampleIntervalMs: 10, collectIntervalMs: 60_000, minProfileDurationMs: 5000 },
      () => 'session-1',
      'main-id-1'
    )
    coordinator.start()

    const sim = createSimulatedWorker({ profilerError: new Error('Profiler is disabled by Document Policy') })
    const channel = new MessageChannel()
    coordinator.attachWorkerPort({ workerId: 'worker-no-header', port: channel.port1, worker: sim.worker })
    sim.profiler.connect(channel.port2)

    await waitForCondition(() => warnSpy.calls.count() === 1)
    expect(warnSpy.calls.mostRecent().args[0]).toContain('Document-Policy: js-profiling')

    await coordinator.stopWorker('worker-no-header', { flush: false })
    await sim.profiler.stop()
  })

  it('resolves stopWorker after timeoutMs if a worker is unresponsive', async () => {
    const coordinator = createWorkerProfilerCoordinator(
      () => undefined,
      { sampleIntervalMs: 10, collectIntervalMs: 60_000, minProfileDurationMs: 5000 },
      () => 'session-1',
      'main-id-1'
    )
    coordinator.start()

    // Unresponsive port (nobody listening on port2)
    const channel = new MessageChannel()
    coordinator.attachWorkerPort({ workerId: 'hung-worker', port: channel.port1 })

    const startTime = Date.now()
    await coordinator.stopWorker('hung-worker', { flush: true, timeoutMs: 40 })
    expect(Date.now() - startTime).toBeGreaterThanOrEqual(30)
    expect(coordinator.getActiveWorkerCount()).toBe(0)
    channel.port2.close()
  })

  it('does NOT pause workers when tab visibility becomes hidden and correlates main_thread_id with main thread', async () => {
    const emittedPayloads: ProfilingPayload[] = []
    mockEventBridge()
    replaceMockableWithSpy(createBridgeEmitter).and.returnValue((payload: ProfilingPayload) => {
      emittedPayloads.push(payload)
    })
    replaceMockableWithSpy(checkProfilingQuota).and.returnValue(
      Promise.resolve({ decision: 'quota_ok', reason: 'quota_ok' })
    )
    mockProfiler(deepClone(mockedTrace))

    const lifeCycle = new LifeCycle()
    const hooks = createHooks()
    const rumProfiler = createRumProfiler(
      mockRumConfiguration({ applicationId: 'app-1' }),
      lifeCycle,
      createSessionManagerMock().setId('session-1'),
      startProfilingContext(hooks),
      createIdentityEncoder,
      mockViewHistory(),
      { sampleIntervalMs: 10, collectIntervalMs: 60_000, minProfileDurationMs: 0 }
    )
    const plugin = workerProfilingPlugin()
    plugin.onRumStart?.({
      sessionManager: createSessionManagerMock().setId('session-1'),
      registerProfilerExtension: rumProfiler.attachExtension,
    })
    rumProfiler.start()

    const sim = createSimulatedWorker({ name: 'bg-worker' })
    profileWorker(sim.worker, { name: 'bg-worker' })

    await new Promise((r) => setTimeout(r, 15))

    // Hide tab: main thread pauses (and emits its profile), worker stays running!
    setPageVisibility('hidden')
    window.dispatchEvent(new Event('visibilitychange'))

    await waitForCondition(() => emittedPayloads.length === 1)
    expect(rumProfiler.isPaused()).toBeTrue()
    expect(sim.instances[0].stopped).toBeFalse()

    // Worker still flushes while tab is hidden
    sim.instances[0].triggerBufferFull()
    await waitForCondition(() => emittedPayloads.length === 2)

    const mainTags = emittedPayloads[0].profile.tags_profiler.split(',')
    const workerTags = emittedPayloads[1].profile.tags_profiler.split(',')

    const mainThreadTag = mainTags.find((t) => t.startsWith('main_thread_id:'))
    expect(mainThreadTag).toBeDefined()
    expect(mainTags).toContain('thread_type:main')
    expect(workerTags).toContain('thread_type:worker')
    expect(workerTags).toContain(mainThreadTag!)
    expect(workerTags).toContain('worker_name:bg-worker')

    await sim.profiler.close()
    await waitForCondition(() => emittedPayloads.length === 3)
    rumProfiler.stop()
    await new Promise((r) => setTimeout(r, 10))
  })

  it('flushes active worker traces before closing ports when rumProfiler.stop() is called', async () => {
    const emittedPayloads: ProfilingPayload[] = []
    mockEventBridge()
    replaceMockableWithSpy(createBridgeEmitter).and.returnValue((payload: ProfilingPayload) => {
      emittedPayloads.push(payload)
    })
    replaceMockableWithSpy(checkProfilingQuota).and.returnValue(
      Promise.resolve({ decision: 'quota_ok', reason: 'quota_ok' })
    )
    mockProfiler(deepClone(mockedTrace))

    const lifeCycle = new LifeCycle()
    const hooks = createHooks()
    const rumProfiler = createRumProfiler(
      mockRumConfiguration({ applicationId: 'app-1' }),
      lifeCycle,
      createSessionManagerMock().setId('session-1'),
      startProfilingContext(hooks),
      createIdentityEncoder,
      mockViewHistory(),
      { sampleIntervalMs: 10, collectIntervalMs: 60_000, minProfileDurationMs: 5000 }
    )
    const plugin = workerProfilingPlugin()
    plugin.onRumStart?.({
      sessionManager: createSessionManagerMock().setId('session-1'),
      registerProfilerExtension: rumProfiler.attachExtension,
    })
    rumProfiler.start()

    const sim = createSimulatedWorker({ name: 'flushed-on-stop' })
    profileWorker(sim.worker, { name: 'flushed-on-stop' })

    await new Promise((r) => setTimeout(r, 15))

    // Explicit user stop should still receive the worker's flushed final trace before port cleanup
    rumProfiler.stop()

    await waitForCondition(() =>
      emittedPayloads.some((p) => p.profile.tags_profiler.includes('worker_name:flushed-on-stop'))
    )
    expect(emittedPayloads.some((p) => p.profile.tags_profiler.includes('worker_name:flushed-on-stop'))).toBeTrue()
    await new Promise((r) => setTimeout(r, 10))
  })
})
