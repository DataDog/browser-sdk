# Failed resources from cross-platform SDKs

Use `stopResourceWithError` for a failed manually tracked request. It closes the matching resource
and emits a network error through the regular error pipeline. The supplied message and stack
are preserved without JavaScript error parsing.

```typescript
datadogRum.startResource('/api/save', { method: 'POST', resourceKey: 'save-42', context: { level: 'forest' } })
datadogRum.stopResourceWithError('/api/save', 'Connection refused', {
  resourceKey: 'save-42',
  type: 'IOException',
  stack: 'Game.Client.Save () (at Assets/Client.cs:42)',
  statusCode: 0,
  fingerprint: 'save-failure',
  context: { attempt: 2 },
})
```

`type` here is the **error type**; the resource type comes from `startResource`.
Context from the start and failure calls is merged onto both events. The source is always `network`.
`statusCode` defaults to 0 when no response was received. The error includes the original request
URL and HTTP method; request details on the error are omitted when the start call supplied no
supported HTTP method. Missing keys and duplicate stops produce no events.

`startTime` is an optional failure timestamp in milliseconds since the Unix epoch. By default the
SDK captures the time of the failure API call, including calls made before initialization.
Nonfinite timestamps are ignored with a warning. The resource retains its request start time
and duration through the failure. If the reported failure predates the observed JS start,
the resource duration is zero while the error retains its supplied occurrence time.

The default stack source type is `browser`. For Flutter WebAssembly errors, pass
`sourceType: 'browser+wasm'` and `wasmModules`, whose entries accept `url`, `buildId`, and optional
`debugInfoType` (`dwarf`, `sourcemap`, or `unknown`). These public options use camelCase;
the SDK converts them to intake fields.

Both events go through normal session/view association, rate limits, and `beforeSend`.
A wrapper can replace its `stopResource` plus raw network-error `addEvent` pair with this one call.
The raw plugin API remains available while existing integrations migrate.
Both `@datadog/browser-rum` and `@datadog/browser-rum-slim` expose the method and its option types.
