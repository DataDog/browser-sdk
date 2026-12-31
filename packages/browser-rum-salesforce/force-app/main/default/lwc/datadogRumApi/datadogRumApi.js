// Public API of the Datadog RUM package. Lightning Web Security isolates each namespace, so code
// outside the package namespace cannot read `window.DD_RUM`: it imports this module instead.
import { datadogRumReady, setCustomerBeforeSend } from 'c/datadogRumState'

/**
 * Resolves with the Datadog RUM SDK (`DD_RUM`) once the Datadog RUM component has initialized it.
 * It never resolves if the Datadog RUM component is not on the page.
 */
export function whenDatadogRumReady() {
  return datadogRumReady
}

/**
 * Sets the `beforeSend` callback used by the SDK. It can be called before or after SDK
 * initialization. RUM applies the callback when it processes events after registration.
 * To filter the first events with `trackingConsent` set to `not-granted`, register the callback
 * before granting consent. Only one callback is active at a time: calling this again replaces the
 * previous callback.
 */
export function setBeforeSend(callback) {
  setCustomerBeforeSend(callback)
}
