import type { Duration, RelativeTime } from '@datadog/js-core/time'
import type { TelemetryEvent } from '@datadog/browser-core'
import { createHook } from '@datadog/js-core/assembly'
import type { Hook } from '@datadog/js-core/assembly'
import { Observable } from '@datadog/js-core/util'
import type { RecursivePartial } from '@datadog/js-core/util'
import type { RumEvent } from '../rumEvent.types'
import type { RawRumEvent } from '../rawRumEvent.types'
import type { RumEventDomainContext } from '../domainContext.types'

// Define a partial RUM event type.
// Ensuring the `type` field is always present improves type checking, especially in conditional logic in hooks (e.g., `if (eventType === 'view')`).
export type DefaultRumEventAttributes = RecursivePartial<RumEvent> & { type: RumEvent['type'] }
export type DefaultTelemetryEventAttributes = RecursivePartial<TelemetryEvent>

type DeepReadonly<T> = {
  readonly [K in keyof T]: DeepReadonly<T[K]>
}

// Use readonly and DeepReadonly to prevents assemble hook callbacks from mutating the inputs.
// DeepReadonly is only applied to objects rather than the entire AssembleHookParams to avoid casts for primitives.
export interface AssembleHookParams {
  readonly eventType: RumEvent['type']
  rawRumEvent: DeepReadonly<RawRumEvent>
  domainContext: DeepReadonly<RumEventDomainContext<RawRumEvent['type']>>
  readonly startTime: RelativeTime
  readonly duration?: Duration | undefined
}

export type AssembleHook = Hook<AssembleHookParams, DefaultRumEventAttributes>
export type AssembleTelemetryHook = Hook<{ startTime: RelativeTime }, DefaultTelemetryEventAttributes>

// Unlike AssembleHookParams, the domain context isn't DeepReadonly: checking that it fits recurses
// through the DOM types it holds, which the declaration build rejects as excessively deep.
export interface EventCollectedHookParams {
  readonly eventType: RumEvent['type']
  /**
   * The assembled event, as it is about to be sent.
   */
  readonly event: Readonly<RumEvent>
  readonly domainContext: RumEventDomainContext<RawRumEvent['type']>
}

// Unlike the assemble hooks, callbacks can't discard the event, which is about to be sent, so every
// callback is called, whatever the others return.
export interface EventCollectedHook {
  register(this: void, callback: (params: EventCollectedHookParams) => void): { unregister: () => void }
  trigger(this: void, params: EventCollectedHookParams): void
}

export interface Hooks {
  assembleEventDefaults: AssembleHook
  assembleTelemetry: AssembleTelemetryHook
  assembleEvent: AssembleHook
  eventCollected: EventCollectedHook
}

export function createHooks(): Hooks {
  return {
    assembleEventDefaults: createHook(),
    assembleTelemetry: createHook(),
    assembleEvent: createHook(),
    eventCollected: createEventCollectedHook(),
  }
}

function createEventCollectedHook(): EventCollectedHook {
  const observable = new Observable<EventCollectedHookParams>()
  return {
    register(callback) {
      const { unsubscribe } = observable.subscribe(callback)
      return { unregister: unsubscribe }
    },
    trigger(params) {
      observable.notify(params)
    },
  }
}
