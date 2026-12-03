import { deepClone } from '@datadog/js-core/util'
import type { Profiler, ProfilerConstructor, ProfilerTrace } from '@datadog/js-core/util'
import { detectVersion, isSafari } from '@datadog/browser-core'
import { mockClock } from '@datadog/browser-core/test'
import { mockedTrace } from '../test-utils/mockedTrace'
import { createWorkerProfiler, resetWorkerProfiler, startWorkerProfiling } from './workerProfiler'
import type { WorkerGlobalTarget } from './workerProfiler'
import {
  WORKER_PROFILING_HANDSHAKE_KEY,
  WORKER_PROFILING_PROTOCOL_VERSION,
  type MainToWorkerMessage,
  type WorkerToMainMessage,
} from './workerProtocol'

interface FakeProfilerInstance extends Profiler {
  triggerBufferFull: () => void
}

function createFakeWorkerEnv(
  trace: ProfilerTrace = deepClone(mockedTrace),
  overrides: {
    name?: string
    url?: string
    sampleInterval?: number
    profilerError?: Error
    noProfiler?: boolean
  } = {}
) {
  const instances: FakeProfilerInstance[] = []
  const messageTarget = new EventTarget()
  const closeSpy = jasmine.createSpy('self.close')

  const ProfilerCtor = overrides.noProfiler
    ? undefined
    : (function FakeProfiler(this: FakeProfilerInstance) {
        if (overrides.profilerError) {
          throw overrides.profilerError
        }
        const listeners = new Set<() => void>()
        let stopped = false
        Object.defineProperty(this, 'sampleInterval', { value: overrides.sampleInterval ?? 10 })
        Object.defineProperty(this, 'stopped', { get: () => stopped })
        this.stop = jasmine.createSpy('profiler.stop').and.callFake(() => {
          stopped = true
          return Promise.resolve(deepClone(trace))
        })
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
      } as unknown as ProfilerConstructor)

  const target: WorkerGlobalTarget = {
    Profiler: ProfilerCtor,
    name: overrides.name ?? 'test-worker',
    location: { href: overrides.url ?? 'https://example.com/workers/compute.js' },
    addEventListener: (type, listener) => {
      messageTarget.addEventListener(type, listener as EventListener)
    },
    removeEventListener: (type, listener) => {
      messageTarget.removeEventListener(type, listener as EventListener)
    },
    close: closeSpy,
  }

  function dispatchWorkerMessage(data: unknown, ports: MessagePort[] = []) {
    const event = new MessageEvent('message', { data, ports })
    messageTarget.dispatchEvent(event)
  }

  return { target, instances, messageTarget, closeSpy, dispatchWorkerMessage }
}

function collectPortMessages(port: MessagePort) {
  const messages: Array<{ data: WorkerToMainMessage; ports: readonly MessagePort[] }> = []
  const waiters: Array<() => void> = []
  port.onmessage = (event: MessageEvent) => {
    messages.push({ data: event.data as WorkerToMainMessage, ports: event.ports })
    const toNotify = waiters.splice(0, waiters.length)
    toNotify.forEach((fn) => fn())
  }

  async function waitForMessage<T extends WorkerToMainMessage['type']>(
    type: T,
    minIndex = 0
  ): Promise<{ data: Extract<WorkerToMainMessage, { type: T }>; ports: readonly MessagePort[] }> {
    for (;;) {
      for (let i = minIndex; i < messages.length; i++) {
        if (messages[i].data.type === type) {
          return messages[i] as { data: Extract<WorkerToMainMessage, { type: T }>; ports: readonly MessagePort[] }
        }
      }
      await new Promise<void>((resolve) => {
        waiters.push(resolve)
      })
    }
  }

  return { messages, waitForMessage }
}

describe('workerProfiler', () => {
  afterEach(() => {
    resetWorkerProfiler()
  })

  it('starts profiling eagerly before any MessagePort connects', () => {
    const { target, instances } = createFakeWorkerEnv()
    const workerProfiler = createWorkerProfiler({}, target)

    expect(instances.length).toBe(1)
    expect(instances[0].stopped).toBeFalse()

    void workerProfiler.stop()
  })

  it('intercepts the one-time handshake via stopImmediatePropagation without leaking to user handlers', async () => {
    const { target, messageTarget, dispatchWorkerMessage } = createFakeWorkerEnv()
    const workerProfiler = createWorkerProfiler({}, target)

    // Register a user listener AFTER startWorkerProfiling(), just like user worker code
    const userMessages: unknown[] = []
    messageTarget.addEventListener('message', (event) => {
      userMessages.push((event as MessageEvent).data)
    })

    const channel = new MessageChannel()
    const collector = collectPortMessages(channel.port1)

    dispatchWorkerMessage(
      {
        [WORKER_PROFILING_HANDSHAKE_KEY]: WORKER_PROFILING_PROTOCOL_VERSION,
        workerId: 'worker-123',
        name: 'override-name',
      },
      [channel.port2]
    )

    // Normal user messages must still arrive untouched
    dispatchWorkerMessage({ type: 'USER_JOB', payload: 42 })

    const hello = await collector.waitForMessage('hello')
    expect(hello.data).toEqual(
      jasmine.objectContaining({
        type: 'hello',
        workerId: 'worker-123',
        name: 'override-name',
        url: 'https://example.com/workers/compute.js',
        status: 'running',
      })
    )
    expect(userMessages).toEqual([{ type: 'USER_JOB', payload: 42 }])

    await workerProfiler.stop()
    channel.port1.close()
  })

  it('supports explicit connect(port) escape hatch and adopts the eager Profiler on start', async () => {
    const { target, instances } = createFakeWorkerEnv()
    const workerProfiler = createWorkerProfiler({}, target)
    const channel = new MessageChannel()
    const collector = collectPortMessages(channel.port1)

    workerProfiler.connect(channel.port2)
    await collector.waitForMessage('hello')

    // Approve eager profiling
    channel.port1.postMessage({
      type: 'start',
      config: { sampleIntervalMs: 10, collectIntervalMs: 60_000 },
    } satisfies MainToWorkerMessage)

    // Trigger samplebufferfull on the adopted eager instance
    await new Promise((r) => setTimeout(r, 10))
    expect(instances.length).toBe(1)
    instances[0].triggerBufferFull()

    const traceMsg = await collector.waitForMessage('trace')
    expect(traceMsg.data.reason).toBe('buffer_full')
    expect(instances.length).toBe(2)

    await workerProfiler.stop()
    channel.port1.close()
  })

  it('buffers traces completed before start arrives and flushes them on start', async () => {
    const { target, instances } = createFakeWorkerEnv()
    const workerProfiler = createWorkerProfiler({}, target)

    // Complete a rollover BEFORE connecting or receiving start
    instances[0].triggerBufferFull()
    await Promise.resolve()
    expect(instances.length).toBe(2)

    const channel = new MessageChannel()
    const collector = collectPortMessages(channel.port1)
    workerProfiler.connect(channel.port2)
    await collector.waitForMessage('hello')

    channel.port1.postMessage({
      type: 'start',
      config: { sampleIntervalMs: 10, collectIntervalMs: 60_000 },
    } satisfies MainToWorkerMessage)

    const traceMsg = await collector.waitForMessage('trace')
    expect(traceMsg.data.reason).toBe('buffer_full')

    await workerProfiler.stop()
    channel.port1.close()
  })

  it('stops and discards the eager Profiler if orphanTimeoutMs expires with no connection', () => {
    const clock = mockClock()
    const { target, instances } = createFakeWorkerEnv()
    createWorkerProfiler({ orphanTimeoutMs: 5000 }, target)

    expect(instances.length).toBe(1)
    expect(instances[0].stopped).toBeFalse()

    clock.tick(5000)

    expect(instances[0].stopped).toBeTrue()
  })

  it('keeps orphanTimeoutMs armed after connect(port) if main thread never sends start/stop', () => {
    const clock = mockClock()
    const { target, instances } = createFakeWorkerEnv()
    const workerProfiler = createWorkerProfiler({ orphanTimeoutMs: 5000 }, target)
    const channel = new MessageChannel()

    workerProfiler.connect(channel.port2)
    clock.tick(4999)
    expect(instances[0].stopped).toBeFalse()

    clock.tick(1)
    expect(instances[0].stopped).toBeTrue()
    channel.port1.close()
  })

  it('reports the actual browser-clamped profiler.sampleInterval in trace messages', async () => {
    const { target, instances } = createFakeWorkerEnv(undefined, { sampleInterval: 16 })
    const workerProfiler = createWorkerProfiler({}, target)
    const channel = new MessageChannel()
    const collector = collectPortMessages(channel.port1)

    workerProfiler.connect(channel.port2)
    await collector.waitForMessage('hello')
    channel.port1.postMessage({
      type: 'start',
      config: { sampleIntervalMs: 10, collectIntervalMs: 60_000 },
    } satisfies MainToWorkerMessage)
    await new Promise((r) => setTimeout(r, 10))

    instances[0].triggerBufferFull()
    const traceMsg = await collector.waitForMessage('trace')
    expect(traceMsg.data.sampleInterval).toBe(16)

    await workerProfiler.stop()
    channel.port1.close()
  })

  it('makes duplicate profileWorker(sameSubWorker) idempotent without sending a second handshake', async () => {
    const { target } = createFakeWorkerEnv()
    const parentProfiler = createWorkerProfiler({}, target)
    const subWorkerPostMessage = jasmine.createSpy('subWorker.postMessage')
    const fakeSubWorker = {
      postMessage: subWorkerPostMessage,
      terminate: jasmine.createSpy('subWorker.terminate'),
    } as unknown as Worker

    const firstHandle = parentProfiler.profileWorker(fakeSubWorker, { name: 'sub' })
    const secondHandle = parentProfiler.profileWorker(fakeSubWorker, { name: 'sub' })

    expect(secondHandle).toBe(firstHandle)
    expect(subWorkerPostMessage).toHaveBeenCalledTimes(1)

    await parentProfiler.stop()
  })

  it('flushes final trace and calls self.close() on workerProfiler.close()', async () => {
    // Safari 14 (the BrowserStack unit matrix) empties the peer port's message queue when a
    // MessagePort closes: the final 'trace' and 'closed' messages posted by close() right before
    // closePort() are dropped, so this test times out. Modern Chromium, Firefox and WebKit deliver
    // queued messages even after the sender closes. Pending follow-up: decide whether to keep the
    // port open for one macrotask before closing to preserve the final trace on Safari 14.
    if (isSafari() && (detectVersion() ?? 0) < 15) {
      pending()
    }
    const { target, closeSpy } = createFakeWorkerEnv()
    const workerProfiler = createWorkerProfiler({}, target)
    const channel = new MessageChannel()
    const collector = collectPortMessages(channel.port1)

    workerProfiler.connect(channel.port2)
    await collector.waitForMessage('hello')

    channel.port1.postMessage({
      type: 'start',
      config: { sampleIntervalMs: 10, collectIntervalMs: 60_000 },
    } satisfies MainToWorkerMessage)
    await new Promise((r) => setTimeout(r, 10))

    await workerProfiler.close()

    const traceMsg = await collector.waitForMessage('trace')
    expect(traceMsg.data.reason).toBe('close')
    await collector.waitForMessage('closed')
    expect(closeSpy).toHaveBeenCalledTimes(1)

    channel.port1.close()
  })

  it('flushes trace on SESSION_EXPIRED (stop discard:false) and restarts on SESSION_RENEWED (start)', async () => {
    const { target, instances } = createFakeWorkerEnv()
    const workerProfiler = createWorkerProfiler({}, target)
    const channel = new MessageChannel()
    const collector = collectPortMessages(channel.port1)

    workerProfiler.connect(channel.port2)
    await collector.waitForMessage('hello')

    channel.port1.postMessage({
      type: 'start',
      config: { sampleIntervalMs: 10, collectIntervalMs: 60_000 },
    } satisfies MainToWorkerMessage)
    await new Promise((r) => setTimeout(r, 10))

    // Simulate SESSION_EXPIRED
    channel.port1.postMessage({ type: 'stop', discard: false } satisfies MainToWorkerMessage)
    const traceMsg = await collector.waitForMessage('trace')
    expect(traceMsg.data.reason).toBe('stop')
    expect(instances[0].stopped).toBeTrue()

    // Simulate SESSION_RENEWED: port is still open so a new Profiler instance starts
    channel.port1.postMessage({
      type: 'start',
      config: { sampleIntervalMs: 10, collectIntervalMs: 60_000 },
    } satisfies MainToWorkerMessage)
    await new Promise((r) => setTimeout(r, 10))
    expect(instances.length).toBe(2)
    expect(instances[1].stopped).toBeFalse()

    await workerProfiler.stop()
    channel.port1.close()
  })

  it('reports missing-document-policy-header in hello when Profiler throws Document Policy error', async () => {
    const { target } = createFakeWorkerEnv(undefined, {
      profilerError: new Error('Profiler is disabled by Document Policy'),
    })
    const workerProfiler = createWorkerProfiler({}, target)
    const channel = new MessageChannel()
    const collector = collectPortMessages(channel.port1)

    workerProfiler.connect(channel.port2)
    const hello = await collector.waitForMessage('hello')

    expect(hello.data.status).toBe('error')
    expect(hello.data.errorReason).toBe('missing-document-policy-header')

    await workerProfiler.stop()
    channel.port1.close()
  })

  it('forwards DD_SOURCE_CODE_CONTEXT from worker scope with traces', async () => {
    const { target, instances } = createFakeWorkerEnv()
    target.DD_SOURCE_CODE_CONTEXT = {
      'Error: ctx\n    at fn (https://example.com/workers/compute.js:1:1)': { ddDebugId: 'debug-abc' },
    }
    const workerProfiler = createWorkerProfiler({}, target)
    const channel = new MessageChannel()
    const collector = collectPortMessages(channel.port1)

    workerProfiler.connect(channel.port2)
    await collector.waitForMessage('hello')
    channel.port1.postMessage({
      type: 'start',
      config: { sampleIntervalMs: 10, collectIntervalMs: 60_000 },
    } satisfies MainToWorkerMessage)
    await new Promise((r) => setTimeout(r, 10))

    instances[0].triggerBufferFull()
    const traceMsg = await collector.waitForMessage('trace')
    expect(traceMsg.data.sourceCodeContext).toEqual(target.DD_SOURCE_CODE_CONTEXT)

    await workerProfiler.stop()
    channel.port1.close()
  })

  it('queues nested workers created before parent connects and transfers their port on connect', async () => {
    const { target } = createFakeWorkerEnv()
    const parentProfiler = createWorkerProfiler({}, target)

    const subWorkerPostMessage = jasmine.createSpy('subWorker.postMessage')
    const subWorkerTerminate = jasmine.createSpy('subWorker.terminate')
    const fakeSubWorker = { postMessage: subWorkerPostMessage, terminate: subWorkerTerminate } as unknown as Worker

    // Spawn nested worker BEFORE parent connects to main thread
    const subHandle = parentProfiler.profileWorker(fakeSubWorker, { name: 'nested-child' })
    expect(subWorkerPostMessage).toHaveBeenCalledTimes(1)

    const channel = new MessageChannel()
    const collector = collectPortMessages(channel.port1)
    parentProfiler.connect(channel.port2)

    await collector.waitForMessage('hello')
    const regMsg = await collector.waitForMessage('register_worker')
    expect(regMsg.data.name).toBe('nested-child')
    expect(regMsg.ports[0]).toBeInstanceOf(MessagePort)

    // Terminating nested worker sends stop_worker to main thread and terminates once acked
    const terminatePromise = subHandle.terminate(500)
    const stopReq = await collector.waitForMessage('stop_worker')
    expect(stopReq.data.workerId).toBe(regMsg.data.workerId)
    channel.port1.postMessage({
      type: 'worker_stopped',
      requestId: stopReq.data.requestId,
    } satisfies MainToWorkerMessage)

    await terminatePromise
    expect(subWorkerTerminate).toHaveBeenCalledTimes(1)

    regMsg.ports[0].close()
    await parentProfiler.stop()
    channel.port1.close()
  })

  it('returns the same singleton instance when startWorkerProfiling() is called twice', () => {
    const first = startWorkerProfiling()
    const second = startWorkerProfiling()
    expect(second).toBe(first)
    void first.stop()
  })
})
