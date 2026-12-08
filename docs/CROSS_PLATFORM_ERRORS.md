# Errors captured by cross-platform SDKs

Use `addError(error, context, options)` to report errors captured by Flutter Web or another runtime
that supplies JavaScript-compatible error stacks. Construct a JavaScript `Error` with the original
message, set its `name` to the error type, and assign the stack before calling `addError`.
The SDK parses and formats the stack using its normal JavaScript error pipeline.

```typescript
const error = new Error('Load failed')
error.name = 'StateError'
error.stack = 'StateError: Load failed\n  at load (https://example.com/main.dart.wasm:wasm-function[42]:0x10)'

datadogRum.addError(
  error,
  { screen: 'checkout' },
  {
    source: 'source',
    sourceType: 'browser+wasm',
    wasmModules: [{ url: 'https://example.com/main.dart.wasm', buildId: '', debugInfoType: 'sourcemap' }],
  }
)
```

The optional third argument accepts `source`, `sourceType`, and `wasmModules`. The default error
source is `custom`, and the default stack source type is `browser`. WebAssembly module entries
accept `url`, `buildId`, and optional `debugInfoType` (`dwarf`, `sourcemap`, or `unknown`). These
options use camelCase; the SDK converts them to intake fields.

Context remains the second argument. Set `dd_fingerprint` on the JavaScript `Error` to supply a
custom fingerprint. The SDK captures the API call time, including calls made before initialization,
and applies normal session/view association, error rate limits, and `beforeSend`.

Both `@datadog/browser-rum` and `@datadog/browser-rum-slim` expose the option types. Cross-platform
wrappers can use this method for errors with JavaScript-compatible stacks. Raw plugin `addEvent`
remains available for payloads such as network errors with resource details.
