/* eslint-disable @typescript-eslint/no-unsafe-call, camelcase */
import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createTest, html, microfrontendSetup } from '../lib/framework'

const DEBUGGER_POLL_INTERVAL = 1_000
const PROBE_WAIT_TIMEOUT = 30_000
const DEBUG_ID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const DEBUG_ID_URL_PATH_PATTERN = /^\/microfrontend\/(?:chunks\/)?[^/]+\.m?js$/
// Must be a UUID: the intake proxy forwards these snapshots to Datadog, whose
// backend only accepts UUID probe IDs.
const TEST_PROBE_ID = '691a8396-9575-41e8-8821-1d16f3c1afcf'
// Function IDs of EXCEPTION_REPLAY_BODY, opaque hashes like the build plugin's
const THROWING_FUNCTION_ID = 'm1pJX-uI2AIf'
const CALLING_FUNCTION_ID = 'Qc4vT9_wLs0e'

function makeProbe({
  id = TEST_PROBE_ID,
  version = 1,
  typeName = 'TestModule',
  methodName = 'testFunction',
  functionId = `${typeName};${methodName}`,
  template = 'Probe hit',
  captureSnapshot = true,
  evaluateAt = 'EXIT' as const,
  condition,
  segments,
  captureExpressions,
}: {
  id?: string
  version?: number
  typeName?: string
  methodName?: string
  functionId?: string
  template?: string
  captureSnapshot?: boolean
  evaluateAt?: 'ENTRY' | 'EXIT'
  condition?: { dsl: string; json: unknown }
  segments?: Array<{ str?: string; dsl?: string; json?: unknown }>
  captureExpressions?: Array<{ name: string; expr: { dsl: string; json: unknown } }>
} = {}) {
  return {
    id,
    version,
    type: 'LOG_PROBE',
    where: { functionId, typeName, methodName },
    template,
    segments: segments ?? [{ str: template }],
    captureSnapshot,
    capture: {},
    captureExpressions,
    sampling: { snapshotsPerSecond: 5000 },
    evaluateAt,
    when: condition,
  }
}

/**
 * Wait until the SDK has registered at least one probe for the given function ID.
 * `DD_DEBUGGER.init()` fetches probes asynchronously via the Delivery API, so we need to
 * poll until that initial fetch has applied to the probe registry before invoking the
 * instrumented function — otherwise the call would silently bypass the probe hooks.
 */
async function waitForProbe(page: Page, functionId: string) {
  await expect
    .poll(() => hasActiveProbe(page, functionId), {
      timeout: PROBE_WAIT_TIMEOUT,
    })
    .toBe(true)
}

async function waitForNoProbe(page: Page, functionId: string) {
  await expect
    .poll(() => hasActiveProbe(page, functionId), {
      timeout: PROBE_WAIT_TIMEOUT,
    })
    .toBe(false)
}

function hasActiveProbe(page: Page, functionId: string) {
  // Do not use page.waitForFunction() here: pinned Chromium evaluates its predicate through an eval-like path,
  // which is blocked by the test page CSP because it intentionally omits 'unsafe-eval'.
  return page.evaluate((id) => {
    const $dd_probes = (globalThis as any).$dd_probes as ((id: string) => unknown[] | undefined) | undefined
    return $dd_probes?.(id) !== undefined
  }, functionId)
}

/**
 * Injects an instrumented function into the page that calls the debugger hooks, and waits
 * for the SDK to register the corresponding probe before returning.
 * The function is named `testFunction` and registered under the `TestModule;testFunction` function ID.
 */
async function injectInstrumentedFunction(page: Page) {
  await injectInstrumentedFunctionWithoutWaiting(page)
  await waitForProbe(page, 'TestModule;testFunction')
}

/**
 * Injects the same instrumented function as `injectInstrumentedFunction`, but does not
 * wait for a probe. This lets polling tests observe the uninstrumented state first.
 */
async function injectInstrumentedFunctionWithoutWaiting(page: Page) {
  await page.evaluate(() => {
    ;(window as any).testFunction = function testFunction(a: unknown, b: unknown) {
      // $dd_entry returns a handle for this invocation, stored back into the same binding.
      let probes = (window as any).$dd_probes('TestModule;testFunction')
      if (probes) {
        probes = (window as any).$dd_entry(probes, this, { a, b })
      }
      const result = String(a) + String(b)
      const returnValue = result
      if (probes) {
        const val = (window as any).$dd_return(probes, returnValue, { result }) as unknown
        return val
      }
      return returnValue
    }
  })
}

/**
 * Injects an async instrumented function whose calls settle only when their own name is released,
 * so a test can finish two in-flight calls in either order.
 */
async function injectOverlappingAsyncFunction(page: Page) {
  await page.evaluate(() => {
    const releases: Record<string, () => void> = {}
    ;(window as any).releaseAsyncCall = (name: string) => releases[name]()
    ;(window as any).asyncFunction = async function asyncFunction(name: string) {
      let probes = (window as any).$dd_probes('TestModule;asyncFunction')
      if (probes) {
        probes = (window as any).$dd_entry(probes, this, { name })
      }
      await new Promise<void>((resolve) => {
        releases[name] = resolve
      })
      const result = `result-${name}`
      if (probes) {
        return (window as any).$dd_return(probes, result, { result }) as unknown
      }
      return result
    }
  })
  await waitForProbe(page, 'TestModule;asyncFunction')
}

/**
 * Injects an instrumented function that throws, triggering `$dd_throw`, and waits for the
 * SDK to register the corresponding probe before returning.
 */
async function injectThrowingFunction(page: Page) {
  await page.evaluate(() => {
    // Define the function through a page script so thrown errors get normal page-script stack frames.
    // Firefox/WebKit can expose empty or unparseable stacks for functions defined directly by page.evaluate().
    const script = document.createElement('script')
    script.textContent = `
      window.throwingFunction = function throwingFunction(msg) {
        let probes = window.$dd_probes('TestModule;throwingFunction')
        if (probes) {
          probes = window.$dd_entry(probes, this, { msg })
        }
        try {
          throw new Error(msg)
        } catch (e) {
          if (probes) {
            window.$dd_throw(probes, e)
          }
          throw e
        }
      }
    `
    document.head.appendChild(script)
    script.remove()
  })
  await waitForProbe(page, 'TestModule;throwingFunction')
}

// Instrumented code is loaded from a script, so its stack frames have a URL. Code evaluated by
// Playwright has none, so Exception Replay can't locate its frames.
const EXCEPTION_REPLAY_BODY = html`
  <script>
    // Hand-written equivalent of what the build plugin generates with \`exceptionReplay: true\`
    function throwingFunction(token, count) {
      let $dd_p0 = globalThis.$dd_probes && $dd_probes('${THROWING_FUNCTION_ID}')
      try {
        if ($dd_p0) $dd_p0 = $dd_entry($dd_p0, this, { token, count })
        throw new Error('boom ' + count)
      } catch ($dd_e) {
        if (globalThis.$dd_catch) $dd_catch('${THROWING_FUNCTION_ID}', $dd_e, this, { token, count }, $dd_p0)
        throw $dd_e
      }
    }
    function callingFunction(count) {
      let $dd_p1 = globalThis.$dd_probes && $dd_probes('${CALLING_FUNCTION_ID}')
      try {
        let $dd_rv1
        if ($dd_p1) $dd_p1 = $dd_entry($dd_p1, this, { count })
        return (($dd_rv1 = throwingFunction('secret-token', count + 1)), $dd_p1 ? $dd_return($dd_p1, $dd_rv1) : $dd_rv1)
      } catch ($dd_e) {
        if (globalThis.$dd_catch) $dd_catch('${CALLING_FUNCTION_ID}', $dd_e, this, { count }, $dd_p1)
        throw $dd_e
      }
    }
  </script>
`

test.describe('debugger', () => {
  createTest('send debugger snapshot when instrumented function is called')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe()
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      await page.evaluate(() => {
        ;(window as any).testFunction('hello', ' world')
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)

      const event = intakeRegistry.debuggerEvents[0]
      expect(event.message).toBe('Probe hit')
      expect(event.service).toBe('browser-sdk-e2e-test')

      const snapshot = (event.debugger as any).snapshot
      expect(snapshot.probe.id).toBe(TEST_PROBE_ID)
      expect(snapshot.language).toBe('javascript')
      expect(snapshot.duration).toBeGreaterThanOrEqual(0)
      expect(snapshot.captures.entry.arguments.this).toBeUndefined()
      expect(snapshot.captures.return.arguments.this).toBeUndefined()
    })

  createTest('capture function arguments and return value')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({ captureSnapshot: true })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      await page.evaluate(() => {
        ;(window as any).testFunction('foo', 'bar')
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)

      const snapshot = (intakeRegistry.debuggerEvents[0].debugger as any).snapshot
      expect(snapshot.captures).toBeDefined()
      expect(snapshot.captures.return).toBeDefined()

      const returnCapture = snapshot.captures.return
      expect(returnCapture.locals['@return']).toBeDefined()
      expect(returnCapture.locals['@return'].value).toBe('foobar')
    })

  createTest('pair overlapping async invocations with their own entry state')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({ methodName: 'asyncFunction' })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectOverlappingAsyncFunction(page)

      // Both calls are in flight before either settles, and settle in the order they were made.
      await page.evaluate(async () => {
        const first = (window as any).asyncFunction('first')
        // Space the entries apart: the probe sampler rate-limits on `performance.now()`, which
        // Firefox clamps to 1ms. Called back to back, both entries read the same millisecond, the
        // sampler treats the second one as a burst and drops it, and only one snapshot is sent.
        // `first` stays in flight in the meantime, so the calls still overlap.
        await new Promise((resolve) => setTimeout(resolve, 10))
        const second = (window as any).asyncFunction('second')
        ;(window as any).releaseAsyncCall('first')
        await first
        ;(window as any).releaseAsyncCall('second')
        await second
      })

      await flushEvents()

      const captures = intakeRegistry.debuggerEvents.map(
        (event) => (event.debugger as any).snapshot.captures as Record<string, any>
      )
      expect(captures.length).toBe(2)
      expect(
        captures.map(({ entry, return: exit }) => [
          String(entry.arguments.name.value),
          String(exit.arguments.name.value),
          String(exit.locals['@return'].value),
        ])
      ).toEqual([
        ['first', 'first', 'result-first'],
        ['second', 'second', 'result-second'],
      ])
    })

  createTest('capture exception in snapshot on throw')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({
        typeName: 'TestModule',
        methodName: 'throwingFunction',
      })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectThrowingFunction(page)

      await page.evaluate(() => {
        try {
          ;(window as any).throwingFunction('test error')
        } catch {
          // expected
        }
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)

      const snapshot = (intakeRegistry.debuggerEvents[0].debugger as any).snapshot
      expect(snapshot.captures.return.throwable).toBeDefined()
      expect(snapshot.captures.return.throwable.message).toBe('test error')

      const stacktrace = snapshot.captures.return.throwable.stacktrace
      expect(stacktrace).toBeDefined()
      expect(stacktrace.length).toBeGreaterThan(0)

      const firstFrame = stacktrace[0]
      expect(firstFrame.function).toEqual(expect.any(String))
      expect(firstFrame.fileName).toEqual(expect.any(String))
      expect(firstFrame.lineNumber).toEqual(expect.any(Number))
    })

  createTest('send exact source code context debug IDs in a debugger snapshot')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({
        typeName: 'TestModule',
        methodName: 'throwingFunction',
      })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectThrowingFunction(page)

      const firstUrl = 'https://debugger.example.com/first.js'
      const secondUrl = 'https://debugger.example.com/second.js'
      await page.evaluate(
        ({ firstUrl, secondUrl }) => {
          ;(window as any).DD_SOURCE_CODE_CONTEXT = {
            [`Error: context\n    at first (${firstUrl}:1:1)`]: { ddDebugId: 'first-debug-id' },
            [`Error: context\n    at second (${secondUrl}:1:1)`]: { ddDebugId: 'second-debug-id' },
          }

          const probes = (window as any).$dd_probes('TestModule;throwingFunction')
          const invocation = (window as any).$dd_entry(probes, window, { msg: 'debug IDs' })
          const error = new Error('debug IDs')
          error.stack = `Error: debug IDs\n    at first (${firstUrl}:10:2)\n    at second (${secondUrl}:20:3)`
          ;(window as any).$dd_throw(invocation, error)
        },
        { firstUrl, secondUrl }
      )

      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)
      expect((intakeRegistry.debuggerEvents[0] as any)._dd.debug_ids).toEqual([
        { url: firstUrl, id: 'first-debug-id' },
        { url: secondUrl, id: 'second-debug-id' },
      ])
    })

  createTest('send well-formed build-plugin debug IDs in a debugger snapshot')
    .withDebugger()
    .withSetup(microfrontendSetup)
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page, baseUrl }) => {
      const probe = makeProbe({
        typeName: 'TestModule',
        methodName: 'throwingFunction',
      })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await waitForProbe(page, 'TestModule;throwingFunction')
      await page.locator('#app1-runtime-error').waitFor()

      await page.evaluate(() => {
        window.addEventListener(
          'error',
          (event) => {
            event.preventDefault()
            const probes = (window as any).$dd_probes('TestModule;throwingFunction')
            if (probes && event.error) {
              const invocation = (window as any).$dd_entry(probes, window, {})
              ;(window as any).$dd_throw(invocation, event.error)
            }
          },
          { once: true }
        )
      })

      await page.click('#app1-runtime-error')
      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)
      const debugIds = (intakeRegistry.debuggerEvents[0] as any)._dd?.debug_ids as Array<{
        url: string
        id: string
      }>
      expect(debugIds).toEqual(expect.any(Array))
      expect(debugIds.length).toBeGreaterThan(0)

      for (const debugId of debugIds) {
        expect(debugId).toEqual({
          url: expect.any(String),
          id: expect.any(String),
        })

        const url = new URL(debugId.url)
        expect(url.origin).toBe(new URL(baseUrl).origin)
        expect(url.pathname).toMatch(DEBUG_ID_URL_PATH_PATTERN)
        expect(debugId.id).toMatch(DEBUG_ID_PATTERN)
      }
    })

  createTest('fetch probes from the Delivery API after initial load')
    .withDebugger({ pollInterval: DEBUGGER_POLL_INTERVAL })
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      datadogHttpApiControl.debugger.setDebuggerProbes([])

      await page.reload()
      await injectInstrumentedFunctionWithoutWaiting(page)
      await waitForNoProbe(page, 'TestModule;testFunction')

      datadogHttpApiControl.debugger.setDebuggerProbes([makeProbe()])
      await waitForProbe(page, 'TestModule;testFunction')

      await page.evaluate(() => {
        ;(window as any).testFunction('after', ' poll')
      })
      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)
      expect(intakeRegistry.debuggerEvents[0].message).toBe('Probe hit')
    })

  createTest('stop sending snapshots after probe deletion is delivered')
    .withDebugger({ pollInterval: DEBUGGER_POLL_INTERVAL })
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe()
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      datadogHttpApiControl.debugger.setDebuggerProbeResponse({ deletions: [probe.id] })
      await waitForNoProbe(page, 'TestModule;testFunction')

      await page.evaluate(() => {
        ;(window as any).testFunction('after', ' deletion')
      })
      await flushEvents()

      expect(intakeRegistry.debuggerEvents).toHaveLength(0)
    })

  createTest('safely capture browser-native objects')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe()
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      await page.evaluate(() => {
        ;(window as any).testFunction(document.body, new MouseEvent('click'))
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)
      expect(intakeRegistry.debuggerEvents[0].message).toBe('Probe hit')
    })

  createTest('evaluate probe message template with expression segments')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({
        template: '',
        segments: [
          { str: 'Result is: ' },
          { dsl: 'a', json: { ref: 'a' } },
          { str: ' and ' },
          { dsl: 'b', json: { ref: 'b' } },
        ],
      })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      await page.evaluate(() => {
        ;(window as any).testFunction('X', 'Y')
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)
      expect(intakeRegistry.debuggerEvents[0].message).toBe('Result is: X and Y')
    })

  createTest('do not send snapshot when probe condition is not met')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({
        evaluateAt: 'EXIT',
        condition: {
          dsl: '$dd_return == "match"',
          json: { eq: [{ ref: '$dd_return' }, 'match'] },
        },
      })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      await page.evaluate(() => {
        ;(window as any).testFunction('no', 'match')
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents).toHaveLength(0)
    })

  createTest('send snapshot when probe condition is met')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({
        evaluateAt: 'EXIT',
        condition: {
          dsl: '$dd_return == "foobar"',
          json: { eq: [{ ref: '$dd_return' }, 'foobar'] },
        },
      })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      await page.evaluate(() => {
        ;(window as any).testFunction('foo', 'bar')
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)
      expect(intakeRegistry.debuggerEvents[0].message).toBe('Probe hit')
    })

  createTest('evaluate probe expressions on a page whose CSP does not allow unsafe-eval')
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({
        captureSnapshot: false,
        condition: { dsl: 'a == "foo"', json: { eq: [{ ref: 'a' }, 'foo'] } },
        template: 'Result is: {@return}',
        segments: [{ str: 'Result is: ' }, { dsl: '@return', json: { ref: '@return' } }],
        captureExpressions: [{ name: 'b', expr: { dsl: 'b', json: { ref: 'b' } } }],
      })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      // Call the function from a page task: Chromium doesn't enforce the page CSP on code that page.evaluate() runs
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(() => {
              ;(window as any).testFunction('foo', 'bar')
              resolve()
            })
          })
      )

      await flushEvents()

      expect(intakeRegistry.debuggerEvents).toHaveLength(1)
      const event = intakeRegistry.debuggerEvents[0]
      const snapshot = (event.debugger as any).snapshot
      expect(event.message).toBe('Result is: foobar')
      expect(snapshot.evaluationErrors).toBeUndefined()
      expect(snapshot.captures.return.captureExpressions.b.value).toBe('bar')
    })

  createTest('omit trace correlation data when no active span is available')
    .withRum()
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe()
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      await page.evaluate(() => {
        ;(window as any).testFunction('hello', ' world')
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents.length).toBeGreaterThanOrEqual(1)

      const event = intakeRegistry.debuggerEvents[0]
      expect(event.dd).toBeUndefined()
    })

  createTest('start a RUM action on the first hit of an ENTRY probe')
    .withRum()
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({ evaluateAt: 'ENTRY' })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      await page.evaluate(() => {
        ;(window as any).testFunction('hello', ' world')
        ;(window as any).testFunction('hello', ' again')
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents).toHaveLength(2)

      const probeActions = intakeRegistry.rumActionEvents.filter((event) => event.action.type === 'custom')
      expect(probeActions).toHaveLength(1)
      expect(probeActions[0].action.target!.name).toBe('probe: testFunction (TestModule)')
      expect(probeActions[0].context!.debugger).toEqual({
        probe: { id: TEST_PROBE_ID, version: 1, location: { method: 'testFunction', type: 'TestModule' } },
        snapshot: { id: (intakeRegistry.debuggerEvents[0].debugger as any).snapshot.id },
        outcome: 'return',
      })
    })

  createTest('add a point-in-time RUM action on the first hit of an EXIT probe')
    .withRum()
    .withDebugger()
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      const probe = makeProbe({ evaluateAt: 'EXIT' })
      datadogHttpApiControl.debugger.setDebuggerProbes([probe])

      await page.reload()
      await injectInstrumentedFunction(page)

      await page.evaluate(() => {
        ;(window as any).testFunction('hello', ' world')
        ;(window as any).testFunction('hello', ' again')
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents).toHaveLength(2)

      const probeActions = intakeRegistry.rumActionEvents.filter((event) => event.action.type === 'custom')
      expect(probeActions).toHaveLength(1)
      expect(probeActions[0].action.target!.name).toBe('probe: testFunction (TestModule)')
      expect(probeActions[0].action.loading_time).toBeUndefined()
      expect(probeActions[0].context!.debugger).toEqual({
        probe: { id: TEST_PROBE_ID, version: 1, location: { method: 'testFunction', type: 'TestModule' } },
        snapshot: { id: (intakeRegistry.debuggerEvents[0].debugger as any).snapshot.id },
        outcome: 'return',
      })
    })

  // Builds with Exception Replay report exceptions to probes through `$dd_catch`, which the SDK
  // defines even without RUM
  createTest('capture exception in snapshot on throw from a build with Exception Replay')
    .withDebugger()
    .withBody(EXCEPTION_REPLAY_BODY)
    .run(async ({ intakeRegistry, datadogHttpApiControl, flushEvents, page }) => {
      datadogHttpApiControl.debugger.setDebuggerProbes([
        makeProbe({ functionId: THROWING_FUNCTION_ID, methodName: 'throwingFunction' }),
      ])

      await page.reload()
      await waitForProbe(page, THROWING_FUNCTION_ID)

      await page.evaluate(() => {
        try {
          ;(window as any).callingFunction(1)
        } catch {
          // expected
        }
      })

      await flushEvents()

      expect(intakeRegistry.debuggerEvents).toHaveLength(1)
      const snapshot = (intakeRegistry.debuggerEvents[0].debugger as any).snapshot
      expect(snapshot.probe.id).toBe(TEST_PROBE_ID)
      expect(snapshot.captures.return.arguments.count).toEqual({ type: 'number', value: '2' })
      expect(snapshot.captures.return.throwable.message).toBe('boom 2')
    })

  createTest('link Exception Replay snapshots to the RUM error event')
    .withRum()
    .withDebugger()
    .withBody(EXCEPTION_REPLAY_BODY)
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        try {
          ;(window as any).callingFunction(1)
        } catch (error) {
          window.DD_RUM!.addError(error)
        }
      })

      await flushEvents()

      expect(intakeRegistry.rumErrorEvents).toHaveLength(1)
      const errorEvent = intakeRegistry.rumErrorEvents[0]
      expect((errorEvent.error as any).debug_info_captured).toBe('true')
      const exceptionReplay = (errorEvent._dd as any).exception_replay
      const stackFrames = errorEvent.error.stack!.split('\n').slice(1)
      expect(
        exceptionReplay.frames.map(({ index }: { index: number }) => stackFrames[index].trim().split(' ')[1])
      ).toEqual(['throwingFunction', 'callingFunction'])

      const snapshots = intakeRegistry.debuggerEvents.map(
        (event) =>
          (event.debugger as any).snapshot as {
            id: string
            exceptionId: string
            probe: { location: unknown }
            captures: { return: { arguments: Record<string, unknown> } }
          }
      )
      expect(snapshots.map(({ id }) => id)).toEqual(
        exceptionReplay.frames.map(({ snapshot_id }: { snapshot_id: string }) => snapshot_id)
      )
      expect(snapshots.map(({ exceptionId }) => exceptionId)).toEqual([
        exceptionReplay.exception_id,
        exceptionReplay.exception_id,
      ])
      expect(snapshots.map(({ probe }) => probe.location)).toEqual([
        { functionId: THROWING_FUNCTION_ID },
        { functionId: CALLING_FUNCTION_ID },
      ])
      expect(snapshots[0].captures.return.arguments.count).toEqual({ type: 'number', value: '2' })
      expect(snapshots[0].captures.return.arguments.token).toEqual({
        type: 'string',
        notCapturedReason: 'redactedIdent',
      })
      expect(snapshots[1].captures.return.arguments.count).toEqual({ type: 'number', value: '1' })
    })

  createTest('do not send Exception Replay snapshots for errors dismissed by beforeSend')
    .withRum()
    .withRumInit((configuration) => {
      window.DD_RUM!.init({ ...configuration, beforeSend: (event) => event.type !== 'error' })
    })
    .withDebugger()
    .withBody(EXCEPTION_REPLAY_BODY)
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.evaluate(() => {
        try {
          ;(window as any).callingFunction(1)
        } catch (error) {
          window.DD_RUM!.addError(error)
        }
      })

      await flushEvents()

      expect(intakeRegistry.rumErrorEvents).toHaveLength(0)
      expect(intakeRegistry.debuggerEvents).toHaveLength(0)
    })
})
