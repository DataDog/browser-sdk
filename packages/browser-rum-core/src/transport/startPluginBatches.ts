import type { Encoder } from '@datadog/browser-core'
import type { Observable, Context } from '@datadog/js-core/util'
import { noop } from '@datadog/js-core/util'
import { canUseEventBridge, createBatch, DeflateEncoderStreamId, getEventBridge } from '@datadog/browser-core'
import { createEndpointBuilder, createReplicaEndpointBuilder } from '@datadog/js-core/transport'
import type { RumConfiguration } from '../domain/configuration'

// replaced at build time
declare const __BUILD_ENV__SDK_VERSION__: string

export type PluginTrackType = 'logs'

export interface PluginBatch {
  add: (event: Context) => void
}

const TRACKS = {
  logs: { streamId: DeflateEncoderStreamId.LOGS, bridgeEventType: 'log' },
}

export function startPluginBatches(
  configuration: RumConfiguration,
  reportError: (message: string) => void,
  sessionExpireObservable: Observable<void>,
  createEncoder: (streamId: DeflateEncoderStreamId) => Encoder
) {
  const batches = new Map<PluginTrackType, { batch: PluginBatch; stop: () => void }>()

  function createPluginBatch(trackType: PluginTrackType) {
    const { streamId, bridgeEventType } = TRACKS[trackType]

    if (canUseEventBridge()) {
      const bridge = getEventBridge<string, Context>()!
      return { batch: { add: (event: Context) => bridge.send(bridgeEventType, event) }, stop: noop }
    }

    const endpoints = [createEndpointBuilder(configuration, trackType, __BUILD_ENV__SDK_VERSION__)]
    const replicaEndpoint = createReplicaEndpointBuilder(configuration, trackType, __BUILD_ENV__SDK_VERSION__)
    if (replicaEndpoint) {
      endpoints.push(replicaEndpoint)
    }

    const batch = createBatch({ encoder: createEncoder(streamId), endpoints, reportError })
    const { unsubscribe } = sessionExpireObservable.subscribe(() => batch.forceFlush('session_expire'))

    return {
      batch: { add: batch.add },
      stop: () => {
        unsubscribe()
        batch.stop()
      },
    }
  }

  return {
    startBatch: (trackType: PluginTrackType): PluginBatch => {
      let entry = batches.get(trackType)
      if (!entry) {
        entry = createPluginBatch(trackType)
        batches.set(trackType, entry)
      }
      return entry.batch
    },
    stop: () => {
      batches.forEach(({ stop }) => stop())
    },
  }
}
