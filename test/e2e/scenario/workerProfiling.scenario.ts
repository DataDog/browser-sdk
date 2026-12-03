import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createTest, createWorker, html } from '../lib/framework'
import type { ProfileIntakeRequest } from '../lib/framework'
import { generateLongTask } from '../lib/helpers/browser.ts'

const WORKER_PROFILING_MAIN_BUNDLE_URL = '/datadog-rum-worker-profiling.js'
const WORKER_PROFILING_WORKER_BUNDLE_URL = '/datadog-rum-worker-profiling-worker.js'

const BUSY_WORK_CODE = `
  let sum = 0;
  for (let i = 0; i < 2e8; i++) {
    sum += Math.sqrt(i);
  }
  self.postMessage({ __type: 'busy-done', sum });
`

// Worker source that handles `{ __type: 'busy' }` messages directly, for workers created from
// Blob URLs: the generic `new Function()` evaluate handler of `/sw.js` workers relies on `eval`,
// which the page CSP forbids in blob workers inheriting the page policy.
//
// Classic blob workers (importScripts) inherit the page `Document-Policy: js-profiling` on
// Chromium M154+; `importScripts` needs an absolute URL (blob workers have no script base URL).
const BLOB_WORKER_SOURCE = `
  importScripts(location.origin + '${WORKER_PROFILING_WORKER_BUNDLE_URL}');
  self.workerProfiler = self.DD_RUM_WORKER_PROFILING.startWorkerProfiling();
  self.addEventListener('message', (event) => {
    if (event.data && event.data.__type === 'busy') {
      let sum = 0;
      for (let i = 0; i < 2e8; i++) {
        sum += Math.sqrt(i);
      }
      self.postMessage({ __type: 'busy-done', sum });
    }
  });
`

test.describe('worker profiling', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== 'chromium', 'JS Profiling API is only available in Chromium')
  })

  createTest('send profile events for a network-loaded dedicated worker')
    .withRum({ profilingSampleRate: 100 })
    .withBasePath('/?js-profiling=true')
    .withHead(html`<script src="${WORKER_PROFILING_MAIN_BUNDLE_URL}"></script>`)
    .withWorker(createWorker({ dedicated: true, profiling: true }))
    .run(async ({ page, intakeRegistry, flushEvents }) => {
      await skipIfDedicatedWorkerProfilerIsNotSupported(page)

      await attachWorkerProfiling(page)
      await generateLongTask(page) // make sure the main-thread profile passes the min duration
      await busyWorkInSwWorker(page)
      await flushEvents()

      const { mainProfileEvents, workerProfileRequests } = partitionProfileEvents(intakeRegistry.profileRequests)

      expect(mainProfileEvents.length).toBeGreaterThanOrEqual(1)
      expect(workerProfileRequests.length).toBeGreaterThanOrEqual(1)

      const mainThreadId = findTagValue(mainProfileEvents[0].tags_profiler, /^thread_id:/)
      expect(findTag(mainProfileEvents[0].tags_profiler, /^thread_type:/)).toBe('thread_type:main')
      expect(findTag(mainProfileEvents[0].tags_profiler, /^main_thread_id:/)).toBe(`main_thread_id:${mainThreadId}`)

      const workerRequest = findProfileRequest(intakeRegistry.profileRequests, {
        mustInclude: ['thread_type:worker', `main_thread_id:${mainThreadId}`, `parent_thread_id:${mainThreadId}`],
        withSamples: true,
      })
      expect(findTag(workerRequest.event.tags_profiler, /^worker_name:/)).toBe('worker_name:sw.js')
      expect(workerRequest.trace.sampleInterval).toBeGreaterThan(0)
      // Clock alignment: worker timestamps are shifted onto the page clocksOrigin, so relative
      // clocks stay non-negative.
      expect(workerRequest.trace.startClocks.relative).toBeGreaterThanOrEqual(0)
      expect(workerRequest.trace.clocksOrigin).toBeDefined()
      // Worker traces do not correlate main-thread long tasks
      expect(workerRequest.trace.longTasks).toEqual([])
    })

  createTest('send profile events for a blob worker inheriting the page Document-Policy')
    .withRum({ profilingSampleRate: 100 })
    .withBasePath('/?js-profiling=true')
    .withHead(html`<script src="${WORKER_PROFILING_MAIN_BUNDLE_URL}"></script>`)
    .run(async ({ page, intakeRegistry, flushEvents }) => {
      await skipIfDedicatedWorkerProfilerIsNotSupported(page)

      await page.evaluate((workerSource: string) => {
        const blobUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
        window.myWorker = new Worker(blobUrl)
      }, BLOB_WORKER_SOURCE)

      await attachWorkerProfiling(page)
      await generateLongTask(page)
      await busyWorkInBlobWorker(page)
      await flushEvents()

      const { mainProfileEvents, workerProfileRequests } = partitionProfileEvents(intakeRegistry.profileRequests)

      expect(mainProfileEvents.length).toBeGreaterThanOrEqual(1)
      expect(workerProfileRequests.length).toBeGreaterThanOrEqual(1)

      const mainThreadId = findTagValue(mainProfileEvents[0].tags_profiler, /^thread_id:/)

      const workerRequest = findProfileRequest(intakeRegistry.profileRequests, {
        mustInclude: ['thread_type:worker', `main_thread_id:${mainThreadId}`, `parent_thread_id:${mainThreadId}`],
        withSamples: true,
      })

      // `blob:` workers have no meaningful script name: no `worker_name` tag
      expect(findTag(workerRequest.event.tags_profiler, /^worker_name:/)).toBeUndefined()
      expect(workerRequest.trace.samples.length).toBeGreaterThan(0)
    })

  createTest('send profile events for nested dedicated workers')
    .withRum({ profilingSampleRate: 100 })
    .withBasePath('/?js-profiling=true')
    .withHead(html`<script src="${WORKER_PROFILING_MAIN_BUNDLE_URL}"></script>`)
    .withWorker(createWorker({ dedicated: true, profiling: true }))
    .run(async ({ page, intakeRegistry, flushEvents }) => {
      await skipIfDedicatedWorkerProfilerIsNotSupported(page)

      await attachWorkerProfiling(page)
      await generateLongTask(page)

      // In the parent worker: create a Blob sub-worker and attach it via
      // `workerProfiler.profileWorker(subWorker)`, which transfers a direct MessagePort to the
      // main thread. Sub-worker messages are forwarded to the page for synchronization.
      await runInSwWorkerAndWaitForAck(
        page,
        `
          const subSource = ${JSON.stringify(BLOB_WORKER_SOURCE)};
          const subBlobUrl = URL.createObjectURL(new Blob([subSource], { type: 'text/javascript' }));
          const subWorker = new Worker(subBlobUrl);
          subWorker.addEventListener('message', (event) => {
            self.postMessage(event.data);
          });
          self.workerProfiler.profileWorker(subWorker);
          self.subWorker = subWorker;
          self.postMessage({ __type: 'sub-worker-created' });
        `,
        'sub-worker-created'
      )

      await busyWorkInNestedWorker(page)
      await flushEvents()

      const { mainProfileEvents, workerProfileRequests } = partitionProfileEvents(intakeRegistry.profileRequests)

      expect(mainProfileEvents.length).toBeGreaterThanOrEqual(1)
      expect(workerProfileRequests.length).toBeGreaterThanOrEqual(2)

      const mainThreadId = findTagValue(mainProfileEvents[0].tags_profiler, /^thread_id:/)

      // The parent worker is loaded from the network: it has a `worker_name` and the main thread
      // as parent.
      const parentRequest = findProfileRequest(intakeRegistry.profileRequests, {
        mustInclude: ['thread_type:worker', 'worker_name:sw.js', `parent_thread_id:${mainThreadId}`],
      })

      // The sub-worker is created from a Blob URL inside the parent worker: it has no
      // `worker_name` and the parent worker as parent.
      const parentThreadIdValue = findTagValue(parentRequest.event.tags_profiler, /^thread_id:/)
      const subRequest = findProfileRequest(intakeRegistry.profileRequests, {
        mustInclude: [`parent_thread_id:${parentThreadIdValue}`],
        mustNotInclude: 'worker_name:',
        withSamples: true,
      })
      expect(findTag(subRequest.event.tags_profiler, /^parent_thread_id:/)).toBe(
        `parent_thread_id:${parentThreadIdValue}`
      )
      expect(findTag(subRequest.event.tags_profiler, /^main_thread_id:/)).toBe(`main_thread_id:${mainThreadId}`)
      expect(findTag(subRequest.event.tags_profiler, /^worker_name:/)).toBeUndefined()
    })

  createTest('display a console warning when the worker script misses the Document-Policy header')
    .withRum({ profilingSampleRate: 100 })
    .withBasePath('/?js-profiling=true')
    .withHead(html`<script src="${WORKER_PROFILING_MAIN_BUNDLE_URL}"></script>`)
    .withWorker(createWorker({ dedicated: true, profiling: { documentPolicy: false } }))
    .run(async ({ page, intakeRegistry, flushEvents, withBrowserLogs }) => {
      await skipIfDedicatedWorkerProfilerIsNotSupported(page)

      await attachWorkerProfiling(page)
      await flushEvents()

      const workerProfileEvents = intakeRegistry.profileEvents.filter((event) =>
        event.tags_profiler.includes('thread_type:worker')
      )
      expect(workerProfileEvents).toHaveLength(0)

      withBrowserLogs((browserLogs) => {
        const profilingWarnings = browserLogs.filter((log) =>
          log.message.includes(
            '[DD_RUM] Web Worker profiler startup failed. Ensure your server includes the `Document-Policy: js-profiling` response header when serving the worker script.'
          )
        )
        expect(profilingWarnings.length).toBeGreaterThan(0)
      })
    })
})

/**
 * Skips the test when the current Chromium build does not expose the dedicated worker
 * `self.Profiler` API (e.g. the `chromium-pinned` Chrome 120 project, or a run without
 * `--enable-blink-features=DocumentPolicyInDedicatedWorker,ProfilerAPIForDedicatedWorker`).
 */
async function skipIfDedicatedWorkerProfilerIsNotSupported(page: Page) {
  const isSupported = await page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const blobUrl = URL.createObjectURL(
          new Blob(["self.postMessage(String(typeof self.Profiler !== 'undefined'))"], {
            type: 'text/javascript',
          })
        )
        const worker = new Worker(blobUrl)
        worker.onmessage = (event) => resolve(event.data === 'true')
        worker.onerror = () => resolve(false)
      })
  )
  test.skip(
    !isSupported,
    'requires the dedicated worker Profiler API (Chromium M154+ with --enable-blink-features=DocumentPolicyInDedicatedWorker,ProfilerAPIForDedicatedWorker)'
  )
}

// Load the worker-profiling main bundle (exposed as the `DD_RUM_WORKER_PROFILING` global) and
// attach the profiler to the test worker. The bundle registers the plugin with `DD_RUM` lazily
// when `profileWorker()` is called.
async function attachWorkerProfiling(page: Page) {
  await page.evaluate(() => {
    window.DD_RUM_WORKER_PROFILING!.profileWorker(window.myWorker!)
  })
}

async function listenForBusyDone(page: Page) {
  await page.evaluate(() => {
    window.workerBusyDone = new Promise<void>((resolve) => {
      window.myWorker!.addEventListener('message', (event: MessageEvent) => {
        if ((event.data as { __type?: string } | undefined)?.__type === 'busy-done') {
          resolve()
        }
      })
    })
  })
}

// Busy work in a `/sw.js` worker, executed through the generic evaluate handler of workerSetup.
async function busyWorkInSwWorker(page: Page) {
  await listenForBusyDone(page)
  await page.evaluate((busyWorkCode: string) => {
    window.myWorker!.postMessage({ __type: 'evaluate', code: busyWorkCode })
  }, BUSY_WORK_CODE)
  await page.evaluate(() => window.workerBusyDone)
}

// Busy work in a worker created from a Blob URL, which handles `{ __type: 'busy' }` directly.
async function busyWorkInBlobWorker(page: Page) {
  await listenForBusyDone(page)
  await page.evaluate(() => {
    window.myWorker!.postMessage({ __type: 'busy' })
  })
  await page.evaluate(() => window.workerBusyDone)
}

// Busy work in a sub-worker created inside the parent `/sw.js` worker: the busy-done message of
// the sub-worker is forwarded to the page by the parent worker.
async function busyWorkInNestedWorker(page: Page) {
  await listenForBusyDone(page)
  await page.evaluate(() => {
    window.myWorker!.postMessage({ __type: 'evaluate', code: 'self.subWorker.postMessage({ __type: "busy" })' })
  })
  await page.evaluate(() => window.workerBusyDone)
}

// Run code in the `/sw.js` worker via the generic evaluate handler, and wait for the worker to
// post a `{ __type: <ackType> }` message back to the page.
async function runInSwWorkerAndWaitForAck(page: Page, code: string, ackType: string) {
  await page.evaluate((ack: string) => {
    window.workerAckDone = new Promise<void>((resolve) => {
      window.myWorker!.addEventListener('message', function onAck(event: MessageEvent) {
        if ((event.data as { __type?: string } | undefined)?.__type === ack) {
          window.myWorker!.removeEventListener('message', onAck)
          resolve()
        }
      })
    })
  }, ackType)
  await page.evaluate((evaluateCode: string) => {
    window.myWorker!.postMessage({ __type: 'evaluate', code: evaluateCode })
  }, code)
  await page.evaluate(() => window.workerAckDone)
}

function partitionProfileEvents(profileRequests: ProfileIntakeRequest[]) {
  const mainProfileEvents = profileRequests
    .filter((request) => request.event.tags_profiler.includes('thread_type:main'))
    .map((request) => request.event)
  const workerProfileRequests = profileRequests.filter((request) =>
    request.event.tags_profiler.includes('thread_type:worker')
  )
  return { mainProfileEvents, workerProfileRequests }
}

function findTag(tagsProfiler: string, pattern: RegExp): string | undefined {
  return tagsProfiler.split(',').find((tag) => pattern.test(tag))
}

// Extract the value part of a tag (e.g. 'thread_id:<uuid>' -> '<uuid>')
function findTagValue(tagsProfiler: string, pattern: RegExp): string {
  const tag = findTag(tagsProfiler, pattern)
  if (!tag) {
    throw new Error(`Tag not found in '${tagsProfiler}'`)
  }
  return tag.split(':').slice(1).join(':')
}

// Several traces can be emitted for a single worker (e.g. the eager pre-`start` trace, then the
// flush trace): `findProfileRequest` lets callers pick one matching all required tags, optionally
// requiring it to actually contain samples.
function findProfileRequest(
  profileRequests: ProfileIntakeRequest[],
  {
    mustInclude,
    mustNotInclude,
    withSamples = false,
  }: { mustInclude: string[]; mustNotInclude?: string; withSamples?: boolean }
): ProfileIntakeRequest {
  const request = profileRequests.find(
    (candidate) =>
      mustInclude.every((tag) => candidate.event.tags_profiler.includes(tag)) &&
      (mustNotInclude === undefined || !candidate.event.tags_profiler.includes(mustNotInclude)) &&
      (!withSamples || candidate.trace.samples.length > 0)
  )
  if (!request) {
    throw new Error(
      `No profile request matching tags [${mustInclude.join(', ')}]${
        mustNotInclude ? ` excluding '${mustNotInclude}'` : ''
      }. Received tags: ${JSON.stringify(profileRequests.map((candidate) => candidate.event.tags_profiler))}`
    )
  }
  return request
}
