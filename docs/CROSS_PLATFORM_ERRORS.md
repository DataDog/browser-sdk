# Errors captured by cross-platform SDKs

Use `addErrorWithStacktrace` to report an error captured by Dart, C#, or another runtime.
The SDK preserves the supplied message and stack without parsing them as a JavaScript `Error`.
Use `addError(error, context)` for JavaScript errors as before.

```typescript
datadogRum.addErrorWithStacktrace('Load failed', {
  type: 'System.InvalidOperationException',
  stack: 'Game.Client.Load () (at Assets/Client.cs:42)',
  source: 'source',
  fingerprint: 'load-failure',
  context: { level: 'forest' },
  startTime: Date.now(),
})
```

`startTime` is an optional Unix timestamp in milliseconds. By default the SDK captures the time
of the API call, including calls made before initialization. Nonfinite timestamps are ignored
with a warning. The event goes through normal session/view association, error rate limits,
and `beforeSend`.

The default error source is `custom`, and the default stack source type is `browser`.
For Flutter WebAssembly errors, pass `sourceType: 'browser+wasm'` and `wasmModules`, whose
entries accept `url`, `buildId`, and optional `debugInfoType` (`dwarf`, `sourcemap`, or `unknown`).
These public options use camelCase; the SDK converts them to intake fields.

Cross-platform wrappers can replace raw plugin `addEvent` error injection with this method.
The raw plugin API remains available while existing integrations migrate.
Both `@datadog/browser-rum` and `@datadog/browser-rum-slim` expose the method and its option types.
