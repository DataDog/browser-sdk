// Internal state shared by the datadogRum component and the datadogRumApi module. Both run in the
// package namespace, so they see the same module instance.

let resolveDatadogRum
let customerBeforeSend

export const datadogRumReady = new Promise((resolve) => {
  resolveDatadogRum = resolve
})

export function setDatadogRum(datadogRum) {
  resolveDatadogRum(datadogRum)
}

export function setCustomerBeforeSend(callback) {
  if (customerBeforeSend) {
    console.warn('Datadog RUM: beforeSend callback replaced.')
  }
  customerBeforeSend = callback
}

// Passed as `beforeSend` at init time, so customers can register their callback at any time. Events
// collected before the registration are not filtered.
//
// Errors thrown by the callback are not caught here: the SDK catches and logs them. Logging them with
// `console.error` would create a RUM error event, which would call the callback again.
export function runCustomerBeforeSend(event, context) {
  return customerBeforeSend ? customerBeforeSend(event, context) : true
}
