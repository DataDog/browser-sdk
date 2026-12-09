import type { ResourceStopResult } from '../resource/trackManualResources'

/** Options for associating a manually reported error with a resource. */
export interface AddErrorOptions {
  /** Request details returned by stopResource. */
  resource?: ResourceStopResult
}
