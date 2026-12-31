# End-to-End Testing

E2E tests use Playwright. To run them, and to know when to run `yarn build:apps`, see the `running-tests` skill.

Scenarios are in `test/e2e/scenario/` and must have the `.scenario.ts` suffix. They use the `createTest()` builder instead of raw Playwright tests:

```typescript
import { test, expect } from '@playwright/test'
import { createTest } from '../lib/framework'

test.describe('feature name', () => {
  createTest('should track user interactions')
    .withRum({ trackUserInteractions: true })
    .withBody('<button>Click me</button>')
    .run(async ({ intakeRegistry, flushEvents, page }) => {
      await page.click('button')

      // Wait for the SDK to send its events
      await flushEvents()

      expect(intakeRegistry.rumActionEvents).toHaveLength(1)
    })
})
```

The builder methods and the test context are in `lib/framework/createTest.ts`, and the event getters are in `lib/framework/intakeRegistry.ts`. Read them instead of guessing a name.

## Setups

In CI, each test runs with three setups: `async` and `bundle` (CDN snippets), and `npm`. Locally, it only runs with `bundle`. Restrict a test with `.withSetup()` only if the feature depends on the setup.

`.withApp('<name>')` and the framework methods (`.withNextjsApp()`, `.withVueApp()`, `.withNuxtApp()`) replace these setups with an app of `test/apps/`. Some apps are generated from others: see `scripts/build/build-test-apps.ts`.

## Rules

- Call `await flushEvents()` before you read `intakeRegistry`. Never use `page.waitForRequest()`.
- Test observable behavior (the events sent), not SDK internals.
- `.withRumInit(fn)` and `.withLogsInit(fn)` replace the `init` call. The callback gets the configuration of `.withRum()` or `.withLogs()`, and must call `init` itself.
- When a test passes, the teardown also checks that there are no telemetry errors, no console errors and no invalid RUM events. If you expect a console error, assert it with `withBrowserLogs()`, which also clears the logs.
- Skip a browser inside `run()`: `test.skip(browserName !== 'chromium', '<reason>')`.
- Write `expect(events).toHaveLength(3)`, not `expect(events.length).toBe(3)`: it shows the content on failure.

## Workers

```typescript
import { createTest, createWorker } from '../lib/framework'

createTest('worker with logs')
  .withWorker(createWorker().withLogs({ forwardConsoleLogs: 'all' }))
  .run(async ({ browserName, evaluateInWorker, flushEvents, intakeRegistry }) => {
    test.skip(browserName !== 'chromium', 'Non-Chromium browsers do not support ES modules in Service Workers')

    await evaluateInWorker(() => {
      DD_LOGS!.logger.log('hello from worker')
    })
    await flushEvents()

    expect(intakeRegistry.logsEvents[0].message).toBe('hello from worker')
  })
```

`createWorker()` makes an ES module Service Worker. Its options are `importScripts: true` (classic worker) and `dedicated: true` (Web Worker instead of Service Worker).
