# Scripts and Automation

TypeScript scripts for CI automation and developer tools. Node.js runs them directly, without a build step, on the version in `volta.node` of the root `package.json`.

- Prefer recent Node.js APIs over dependencies: `globSync` from `node:fs` instead of `glob`, `parseArgs` from `node:util` instead of `minimist`.
- Import Node.js modules with the `node:` prefix, and local files with the `.ts` extension.
- Wrap the script in `runMain()`, which handles errors and the exit code. Use `printLog()` for output and the `command` template literal for shell commands:

  ```typescript
  import { printLog, runMain } from './lib/executionUtils.ts'
  import { command } from './lib/command.ts'

  runMain(() => {
    printLog('Starting task...')
    command`yarn build`.run()
  })
  ```

- Before you write a helper, look in `scripts/lib/` (git, files, fetch, secrets, datacenters, CI environment) and in the `lib/` folder of the subdirectory.
- `executionUtils.ts` must only import Node.js built-in modules.
- Test with `node:test` and `node:assert`, in a `<script>.spec.ts` file next to the script. See the `running-tests` skill to run one spec.
