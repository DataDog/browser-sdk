# Passing stopped resource details to addError

Flutter stops the resource, then passes the returned details to `addError`:

```typescript
datadogRum.startResource('/api/save', {
  method: 'POST',
  resourceKey: 'save-42',
  context: { level: 'forest' },
})
const resource = datadogRum.stopResource('/api/save', {
  resourceKey: 'save-42',
  statusCode: 503,
  context: { region: 'eu' },
})
datadogRum.addError(new Error('Connection refused'), { attempt: 2 }, { resource })
```

The public API also offers the equivalent convenience call:

```typescript
datadogRum.stopResourceWithError('/api/save', {
  resourceKey: 'save-42',
  statusCode: 503,
  error: new Error('Connection refused'),
  errorContext: { attempt: 2 },
})
```

This wrapper makes two strategy calls: `stopResource`, then `addError` with the returned resource.
Its `context` option configures resource context; `errorContext` configures error context. It has
the same missing-resource and startup behavior as the separate calls described below.

`stopResource` synchronously returns a `ResourceStopResult` containing the original request URL,
method and final status code. An absent status defaults to 0 in the result. The SDK keeps no
completed-resource cache; the caller owns the returned value.

The third argument of `addError` is `AddErrorOptions`. The second argument remains the error's
customer context; a `resource` property there is ordinary context data. Supplying `options.resource`
reports a network error. The error module validates its method and serializes its request metadata.
Missing or unsupported HTTP methods cause the error's request metadata to be omitted.

Unknown and repeated stops return `undefined`. Before RUM has started, `stopResource` is buffered
and also returns `undefined`; the resource event is still emitted when the buffer is replayed.
Passing `undefined` as `options.resource` reports a custom error without request metadata. For
synchronous resource association, call this flow after RUM startup.

`addError` does not stop or emit a resource. Repeated `addError` calls each report an error.
Repeated `stopResource` calls still emit the resource once.

Resource context and error context remain separate. Error processing includes the usual stack,
causes, `dd_fingerprint`, and `dd_context` merging. Both events go through normal session/view
association and `beforeSend`; the error is subject to the normal error rate limit.

Both `@datadog/browser-rum` and `@datadog/browser-rum-slim` expose `ResourceStopResult`, `AddErrorOptions`, and `ResourceErrorOptions`.
