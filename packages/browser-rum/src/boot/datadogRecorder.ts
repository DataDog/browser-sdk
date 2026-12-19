import type { HttpRequest, DeflateEncoder, Telemetry, SessionManager } from '@datadog/browser-core'
import { noop } from '@datadog/js-core/util'
import {
  createHttpRequest,
  addTelemetryDebug,
  canUseEventBridge,
  ErrorSource,
  PageExitReason,
  RetryPolicy,
} from '@datadog/browser-core'
import { clocksNow } from '@datadog/js-core/time'
import { createEndpointBuilder } from '@datadog/js-core/transport'
import type { LifeCycle, ViewHistory, RumConfiguration } from '@datadog/browser-rum-core'
import { LifeCycleEventType } from '@datadog/browser-rum-core'

import type { EmitResourceCallback, SerializationStats } from '../domain/record'
import { record } from '../domain/record'
import type { ReplayPayload, ResourcePayload } from '../domain/segmentCollection'
import {
  startSegmentCollection,
  SEGMENT_BYTES_LIMIT,
  startSegmentTelemetry,
  startReplayResourceCollection,
} from '../domain/segmentCollection'
import type { BrowserRecord } from '../types'
import { startRecordBridge } from '../domain/startRecordBridge'

// replaced at build time
declare const __BUILD_ENV__SDK_VERSION__: string

export function startRecording(
  lifeCycle: LifeCycle,
  configuration: RumConfiguration,
  sessionManager: SessionManager,
  viewHistory: ViewHistory,
  encoder: DeflateEncoder,
  telemetry: Telemetry,
  segmentHttpRequest?: HttpRequest<ReplayPayload>,
  resourceHttpRequest?: HttpRequest<ResourcePayload>
) {
  const cleanupTasks: Array<() => void> = []

  const reportError = (message: string) => {
    lifeCycle.notify(LifeCycleEventType.RAW_ERROR_COLLECTED, {
      error: { message, source: ErrorSource.AGENT, startClocks: clocksNow() },
    })
    // monitor-until: forever, to keep an eye on the errors reported to customers
    addTelemetryDebug('Error reported to customer', { 'error.message': message })
  }

  // Create the session replay HTTP clients. We enable the MINIMIZE_DATA_LOSS policy to bias
  // both clients toward successful delivery; losing segments or resources can corrupt the
  // replay, but duplicates are tolerated by the backend and do little harm.
  const replayRequest =
    segmentHttpRequest ||
    createHttpRequest(
      [createEndpointBuilder(configuration, 'replay', __BUILD_ENV__SDK_VERSION__)],
      reportError,
      SEGMENT_BYTES_LIMIT,
      RetryPolicy.MINIMIZE_DATA_LOSS
    )
  const resourceRequest =
    resourceHttpRequest ||
    createHttpRequest<ResourcePayload>(
      [createEndpointBuilder(configuration, 'replay', __BUILD_ENV__SDK_VERSION__)],
      reportError,
      0,
      RetryPolicy.MINIMIZE_DATA_LOSS
    )

  let addRecord: (record: BrowserRecord) => void
  let addStats: (stats: SerializationStats) => void
  let emitResource: EmitResourceCallback = noop
  let flushMutations = noop

  // This must be registered before the segment and resource collectors so an urgent exit includes queued canvas changes.
  const { unsubscribe: unsubscribeMutationFlush } = lifeCycle.subscribe(
    LifeCycleEventType.PREPARE_URGENT_FLUSH,
    (reason) => {
      if (reason !== PageExitReason.PAGE_TERMINATED) {
        flushMutations()
      }
    }
  )
  cleanupTasks.push(unsubscribeMutationFlush)

  if (!canUseEventBridge()) {
    const segmentCollection = startSegmentCollection(
      lifeCycle,
      configuration,
      sessionManager,
      viewHistory,
      replayRequest,
      encoder
    )
    addRecord = segmentCollection.addRecord
    addStats = segmentCollection.addStats
    cleanupTasks.push(segmentCollection.stop)

    const segmentTelemetry = startSegmentTelemetry(telemetry, replayRequest.observable)
    cleanupTasks.push(segmentTelemetry.stop)

    const replayResourceCollection = startReplayResourceCollection(
      configuration.applicationId,
      lifeCycle,
      resourceRequest
    )
    emitResource = replayResourceCollection.emitResource
    cleanupTasks.push(replayResourceCollection.stop)
  } else {
    ;({ addRecord } = startRecordBridge(viewHistory))
    addStats = noop
  }

  const recording = record({
    emitRecord: addRecord,
    emitResource,
    emitStats: addStats,
    configuration,
    lifeCycle,
    viewHistory,
  })
  flushMutations = recording.flushMutations

  return {
    stop: () => {
      recording.flushMutations()
      recording.stop()
      cleanupTasks.forEach((task) => task())
    },
  }
}
