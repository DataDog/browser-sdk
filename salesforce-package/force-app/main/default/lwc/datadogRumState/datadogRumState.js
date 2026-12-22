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
  customerBeforeSend = callback
}

// Passed as `beforeSend` at init time, so customers can register their callback at any time. Events
// collected before the registration are not filtered.
export function runCustomerBeforeSend(event, context) {
  if (!customerBeforeSend) {
    return true
  }
  try {
    return customerBeforeSend(event, context)
  } catch (error) {
    console.error('Datadog RUM: the beforeSend callback threw an error.', error)
    return true
  }
}
