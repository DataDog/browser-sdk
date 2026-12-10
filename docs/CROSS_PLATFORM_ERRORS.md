# Reporting manual resource errors

Pass `error` and `errorContext` to `stopResource` to stop a resource and report its error:

```typescript
datadogRum.startResource('/api/save', {
  method: 'POST',
  resourceKey: 'save-42',
  context: { level: 'forest' },
})
datadogRum.stopResource('/api/save', {
  resourceKey: 'save-42',
  statusCode: 503,
  context: { region: 'eu' },
  error: new Error('Connection refused'),
  errorContext: { attempt: 2 },
})
```

The public API calls the resource strategy, then reports the error with the returned resource
metadata. `context` configures resource context; `errorContext` configures error context.
A falsy `error` value only stops the resource.

Unknown and repeated stops return `undefined`. Before RUM starts, the stop is buffered and
returns `undefined`. In these cases the error is reported as a custom error without resource
metadata. The buffered resource event is still emitted at startup if a resource matched.

Error processing includes the usual stack, causes, `dd_fingerprint`, and `dd_context` merging.
Both events go through normal session/view association and `beforeSend`; the error is subject
to the normal error rate limit.
