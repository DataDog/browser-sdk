# Datadog Browser SDK

Browser SDK for collecting Real User Monitoring (RUM) and logging data from web applications. This repository is public: never add org IDs, customer details or other internal data to code, commits or PRs.

## Commands

This is a Yarn workspaces monorepo. Never use `npm` or `npx`.

```bash
yarn dev             # dev server and sandbox, http://localhost:8080 (next free port if busy)
yarn build           # build all packages
yarn build:apps      # build the test apps, for E2E and performance tests
yarn test:unit       # all unit tests, or: yarn test:unit <path or filename filter>
yarn test:e2e        # E2E tests, or: yarn test:e2e -g "<pattern>" (once before: yarn test:e2e:setup)
yarn typecheck
yarn lint
yarn format
```

Before running E2E or performance tests, or when a test passes locally but fails in CI, read the `running-tests` skill.

## Structure

- `packages/`: the SDK packages. `browser-core` has the shared utilities, `browser-rum-core` the RUM features, `js-core` the runtime-agnostic code shared with other Datadog JS SDKs. The framework integrations are `browser-rum-<framework>`. `browser-core` and `js-core` have their own `AGENTS.md`.
- `developer-extension/`: Chrome DevTools extension
- `remote-configuration/`: remote configuration schema (mirrors an internal repo)
- `sandbox/`: page served by `yarn dev`
- `test/`: test apps, E2E scenarios, performance benchmarks, unit test configuration
- `scripts/`: build, deploy and release automation

## Documentation

- `docs/ARCHITECTURE.md`: package dependencies, data pipeline
- `docs/CONVENTIONS.md`: coding style, file organization, size control, public APIs
- `docs/DEVELOPMENT.md`: commit types and scopes, dependency management, schema generation, TypeScript compatibility
- `docs/TESTING.md`: local testing strategies
- `docs/REVIEW.md`: what to look for, and what to skip, when reviewing a PR
- `scripts/AGENTS.md`: writing scripts
- `test/e2e/AGENTS.md`: writing E2E tests

## Skills

Task-specific instructions live in `.agents/skills/<name>/SKILL.md` (`.claude/skills` is a symlink to that directory, for Claude Code). If your agent does not load them automatically, list that directory at the start of a task, and read each skill whose `description` matches the task.

## Critical Patterns

### Validation criteria

Before you change behavior, define how to validate the change end to end: an e2e test (preferred), or manual steps with the expected result. Check your work against these criteria before you say it is done, and put them in the "Test instructions" section of the PR (see the `writing-commits-and-prs` skill).

### Naming

Use **camelCase** for all internal variables and properties, even if the final event format uses snake_case. The conversion happens at the serialization boundary, just before sending events.

### TypeScript

- Prefer type narrowing over runtime checks: don't write `typeof x === 'object'` when a return type can express the shape.
- Use discriminated unions and return types to make invalid states unrepresentable.

### Telemetry usage

- `addTelemetryUsage` tracks **which public API the customer calls and with which options**. Don't add runtime state to it, such as whether a view was active or a value was overwritten.
- In the telemetry configuration, the `use_` prefix is reserved for booleans that track the usage of an option that might contain customer data (e.g. `use_allowed_tracing_urls`).

### Generated files

**Never edit a file that has a `DO NOT MODIFY IT BY HAND` comment.** For example, `telemetryEvent.types.ts` comes from the `rum-events-format` repository: open a PR there first, then regenerate (see `docs/DEVELOPMENT.md`).

## Git Workflow

- Branch from `main`, unless decided otherwise: `<username>/<JIRA-KEY>-<feature>`, or `<username>/<feature>` without a ticket.
- Commit messages and PR titles follow Conventional Commits with a mandatory scope, e.g. `feat(rum): Add view name API`. Never put a Jira key in the title: add a `Refs: RUM-123` line to the PR description.
- Before committing or opening a PR, read the `writing-commits-and-prs` skill.
- Start every GitHub comment or review reply that you post for a user with this label, so that readers know an AI wrote it: `🤖 **<agent name>, on behalf of <user's first name>:** `, e.g. `🤖 **Claude, on behalf of Alex:** `.
