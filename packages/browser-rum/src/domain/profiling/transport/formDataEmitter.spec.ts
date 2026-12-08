import { relativeNow, timeStampNow } from '@datadog/js-core/time'
import { createIdentityEncoder, isSafari } from '@datadog/browser-core'
import { interceptRequests, DEFAULT_FETCH_MOCK, readFormDataRequest } from '@datadog/browser-core/test'
import { LifeCycle } from '@datadog/browser-rum-core'
import { mockRumConfiguration } from '@datadog/browser-rum-core/test'
import { MockWorker } from '../../../../test'
import { createDeflateEncoder } from '../../deflate'
import { mockedTrace } from '../test-utils/mockedTrace'
import { createFormDataEmitter } from './formDataEmitter'

// Safari does not support the JS Self-Profiling API: skip these suites there.
const describeUnlessSafari = isSafari() ? xdescribe : describe
describeUnlessSafari('createFormDataEmitter', () => {
  let interceptor: ReturnType<typeof interceptRequests>

  beforeEach(() => {
    interceptor = interceptRequests()
    interceptor.withFetch(DEFAULT_FETCH_MOCK)
  })

  it('sends a FormData request with event and wall-time.json parts', async () => {
    const lifeCycle = new LifeCycle()
    const emit = createFormDataEmitter(mockRumConfiguration(), lifeCycle, createIdentityEncoder)

    emit({
      profile: {
        application: { id: 'app-id' },
        attachments: ['wall-time.json'],
        start: '2024-01-01T00:00:00.000Z',
        end: '2024-01-01T00:01:00.000Z',
        family: 'chrome',
        runtime: 'chrome',
        format: 'json',
        version: 4,
        tags_profiler: 'sdk_version:1.0.0',
        _dd: { clock_drift: 0 },
      },
      trace: {
        ...mockedTrace,
        startClocks: { relative: relativeNow(), timeStamp: timeStampNow() },
        endClocks: { relative: relativeNow(), timeStamp: timeStampNow() },
        clocksOrigin: { relative: 0, timeStamp: 0 },
        sampleInterval: 10,
        longTasks: [],
        views: [],
        actions: [],
        vitals: [],
      },
    })
    await Promise.resolve() // wait for encode() to complete
    expect(interceptor.requests.length).toBe(1)
    const formData = await readFormDataRequest<{ event: any; 'wall-time.json': any }>(interceptor.requests[0])
    expect(formData.event).toBeDefined()
    expect(formData['wall-time.json']).toBeDefined()
  })

  it('serializes concurrent main-thread and worker profile emissions cleanly through DeflateEncoder', async () => {
    interceptor.withFetch(DEFAULT_FETCH_MOCK, DEFAULT_FETCH_MOCK)
    const lifeCycle = new LifeCycle()
    const worker = new MockWorker()
    const emit = createFormDataEmitter(mockRumConfiguration(), lifeCycle, (streamId) =>
      createDeflateEncoder(worker, streamId)
    )

    const baseTrace = {
      ...mockedTrace,
      startClocks: { relative: relativeNow(), timeStamp: timeStampNow() },
      endClocks: { relative: relativeNow(), timeStamp: timeStampNow() },
      clocksOrigin: { relative: 0, timeStamp: 0 },
      sampleInterval: 10,
      longTasks: [],
      views: [],
      actions: [],
      vitals: [],
    }

    // Emit main-thread and worker profiles back-to-back before the deflate worker responds
    emit({
      profile: {
        application: { id: 'app-id' },
        attachments: ['wall-time.json'],
        start: '2024-01-01T00:00:00.000Z',
        end: '2024-01-01T00:01:00.000Z',
        family: 'chrome',
        runtime: 'chrome',
        format: 'json',
        version: 4,
        tags_profiler: 'thread_type:main',
        _dd: { clock_drift: 0 },
      },
      trace: { ...baseTrace, resources: ['https://example.com/main.js'] },
    })

    emit({
      profile: {
        application: { id: 'app-id' },
        attachments: ['wall-time.json'],
        start: '2024-01-01T00:00:00.000Z',
        end: '2024-01-01T00:00:10.000Z',
        family: 'chrome',
        runtime: 'chrome',
        format: 'json',
        version: 4,
        tags_profiler: 'thread_type:worker',
        _dd: { clock_drift: 0 },
      },
      trace: { ...baseTrace, resources: ['https://example.com/worker.js'] },
    })

    // Process deflate messages for the first (main-thread) payload, then let the queued
    // second (worker) payload start and process its deflate messages.
    worker.processAllMessages()
    await new Promise((r) => setTimeout(r, 10))
    worker.processAllMessages()
    await new Promise((r) => setTimeout(r, 10))

    expect(interceptor.requests.length).toBe(2)
    const mainForm = await readFormDataRequest<{
      event: { tags_profiler: string }
      'wall-time.json': { resources: string[] }
    }>(interceptor.requests[0])
    const workerForm = await readFormDataRequest<{
      event: { tags_profiler: string }
      'wall-time.json': { resources: string[] }
    }>(interceptor.requests[1])

    expect(mainForm.event.tags_profiler).toBe('thread_type:main')
    expect(workerForm.event.tags_profiler).toBe('thread_type:worker')
    expect(mainForm['wall-time.json'].resources).toEqual(['https://example.com/main.js'])
    expect(workerForm['wall-time.json'].resources).toEqual(['https://example.com/worker.js'])
  })
})
