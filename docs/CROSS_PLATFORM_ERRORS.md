# Errors captured by cross-platform SDKs

Use `addError(error, context, options)` to report errors captured by Flutter Web or another runtime
that supplies JavaScript-compatible error stacks. Construct a JavaScript `Error` with the original
message, set its `name` to the error type, and assign the stack before calling `addError`.
The SDK parses and formats the stack using its normal JavaScript error pipeline.

```typescript
const error = Object.assign(new Error('Load failed'), {
  name: 'StateError',
  stack: 'StateError: Load failed\n  at load (https://example.com/main.dart.wasm:wasm-function[42]:0x10)',
  dd_fingerprint: 'load-failure',
})

datadogRum.addError(error, { screen: 'checkout' }, { source: 'source' })
```

The optional third argument accepts `source`, which defaults to `custom`. Context remains the
second argument. Set `dd_fingerprint` on the JavaScript `Error` to supply a custom fingerprint.
The SDK captures the API call time, including calls made before initialization, and applies
normal session/view association, error rate limits, and `beforeSend`.

For WebAssembly errors in a CDN integration, load `datadog-rum-cross-platform.js` in place of
`datadog-rum-slim.js` before the application bootstrap. It includes RUM Slim and registers the
[Wasm plugin](../packages/browser-plugin-wasm/README.md) automatically. Module tracking starts when
the bundle loads, before Dart initializes Datadog. The plugin enriches errors containing Wasm
frames with `source_type: 'browser+wasm'` and `wasm_modules` during event assembly.

For npm integrations, create `wasmPlugin()` before loading application modules and register it
through the SDK's `plugins` initialization option. Both integrations use `addError` as shown above;
module metadata is collected by the plugin.

Both `@datadog/browser-rum` and `@datadog/browser-rum-slim` expose the error option type. Raw plugin
`addEvent` remains available for payloads such as network errors with resource details.
