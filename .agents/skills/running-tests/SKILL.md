---
name: running-tests
description: Use when running tests or checks in browser-sdk, including unit (Vitest Browser Mode), E2E (Playwright), script tests, TypeScript/SSR compatibility, performance benchmarks, or BrowserStack. Use when choosing a yarn test command, reproducing a flaky seed, or targeting a spec, a browser, or a pinned old browser.
---

# Running Tests in browser-sdk

## Stale packages

Unit tests and the E2E `bundle` setup compile the SDK from source. E2E tests that use `npmSetup` or a built test app (`withApp`, extensions, Next.js, Vue, Nuxt) and the performance tests **don't see a source change until you run `yarn build:apps`**. When unsure, run it. `yarn build:apps --app vanilla` only rebuilds one app, but still packs every package.

The compat checks pack everything themselves, so they need no rebuild.

## Commands

| Need                                                                      | Command                                                                             |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Unit, watch mode (`--browser.headless=false` opens the browser)           | `yarn test`                                                                         |
| Unit, single run (all, or paths and filename filters)                     | `yarn test:unit [packages/browser-rum-core/src/domain/view/]`                       |
| Unit, in the order of a CI run (`Running tests with seed "41027"`)        | `yarn test:unit --sequence.seed=41027`                                              |
| Unit on BrowserStack (`BS_USERNAME` and `BS_ACCESS_KEY` in env or `.env`) | `yarn test:unit:bs`                                                                 |
| Script tests                                                              | `yarn test:script`                                                                  |
| One script spec (`yarn test:script <file>` still runs all of them)        | `node --test --experimental-test-module-mocks scripts/lib/foo.spec.ts`              |
| E2E setup, once                                                           | `yarn test:e2e:setup`, and `yarn test:e2e:setup:pinned` for `*-pinned`              |
| E2E (`-g` matches file names and test titles, `--ui` is interactive)      | `yarn test:e2e -g "unhandled rejections"`                                           |
| E2E on other browsers                                                     | `--project=firefox`, `webkit`, `chromium-pinned`, `firefox-pinned`, `webkit-pinned` |
| TypeScript compatibility (3.8.2 and later)                                | `yarn test:compat:tsc`                                                              |
| SSR compatibility (catches top-level `window` access)                     | `yarn test:compat:ssr`                                                              |
| Performance benchmarks                                                    | `yarn test:performance` (or `:debug`, `:ui`)                                        |

## Local and CI runs differ

- **Browsers**: locally, E2E runs only chromium unless you pass `--project`.
- **Setups**: locally, E2E runs only `bundle`. CI also runs `async` and `npm`, on built packages. To reproduce a CI failure such as `<test> > npm`, run `yarn build:apps`, then `CI=1 yarn test:e2e --project=<browser> -g "<test>"`. The browser is in the job name: `e2e: [firefox]`.
- **Focused tests**: a leftover `it.only`, `describe.only` or `test.only` passes locally and fails CI.
