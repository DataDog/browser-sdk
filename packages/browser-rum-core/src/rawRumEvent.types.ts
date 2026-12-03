import type { Duration, ServerDuration, TimeStamp } from '@datadog/js-core/time'
import type {
  ErrorSource,
  ErrorHandling,
  ResourceType,
  RawErrorCause,
  DefaultPrivacyLevel,
  Csp,
  DebugIdEntry,
} from '@datadog/browser-core'
import type { Context } from '@datadog/js-core/util'
import type { GraphQlMetadata } from './domain/resource/graphql'
import type { PageState } from './domain/contexts/pageStateHistory'
import type {
  RumActionEvent,
  RumErrorEvent,
  RumLongTaskEvent,
  RumResourceEvent,
  RumViewEvent,
  RumVitalEvent,
} from './rumEvent.types'

export const RumEventType = {
  ACTION: 'action',
  ERROR: 'error',
  LONG_TASK: 'long_task',
  VIEW: 'view',
  VIEW_UPDATE: 'view_update',
  RESOURCE: 'resource',
  VITAL: 'vital',
} as const

export type RumEventType = (typeof RumEventType)[keyof typeof RumEventType]

export type AssembledRumEvent = (
  RumViewEvent | RumActionEvent | RumResourceEvent | RumErrorEvent | RumVitalEvent | RumLongTaskEvent
) &
  Context

export const RumLongTaskEntryType = {
  LONG_TASK: 'long-task',
  LONG_ANIMATION_FRAME: 'long-animation-frame',
} as const

export type RumLongTaskEntryType = (typeof RumLongTaskEntryType)[keyof typeof RumLongTaskEntryType]

export interface RawRumResourceEvent {
  date: TimeStamp
  type: typeof RumEventType.RESOURCE
  resource: {
    type: ResourceType
    id: string
    duration?: ServerDuration
    url: string
    method?: string
    status_code?: number
    size?: number
    encoded_body_size?: number
    decoded_body_size?: number
    transfer_size?: number
    render_blocking_status?: string
    redirect?: ResourceEntryDetailsElement
    dns?: ResourceEntryDetailsElement
    connect?: ResourceEntryDetailsElement
    ssl?: ResourceEntryDetailsElement
    worker?: ResourceEntryDetailsElement
    first_byte?: ResourceEntryDetailsElement
    download?: ResourceEntryDetailsElement
    protocol?: string
    delivery_type?: DeliveryType
    graphql?: GraphQlMetadata
    request?: ResourceRequest
    response?: ResourceResponse
  }
  _dd: {
    trace_id?: string
    span_id?: string // not available for initial document tracing
    rule_psr?: number
    discarded?: boolean
    page_states?: PageStateServerEntry[]
  }
  context?: Context
}

export type NetworkHeaders = Record<string, string>

export interface ResourceRequest {
  headers?: NetworkHeaders
}

export interface ResourceResponse {
  headers?: NetworkHeaders
}

export interface ResourceEntryDetailsElement {
  duration: ServerDuration
  start: ServerDuration
}

export interface RawRumErrorEvent {
  date: TimeStamp
  type: typeof RumEventType.ERROR
  error: {
    id: string
    type?: string
    stack?: string
    handling_stack?: string
    component_stack?: string
    fingerprint?: string
    source: ErrorSource
    message: string
    handling?: ErrorHandling
    causes?: RawErrorCause[]
    source_type: 'browser'
    csp?: Csp
  }
  _dd?: {
    debug_ids?: DebugIdEntry[]
  }
  view?: {
    in_foreground: boolean
  }
  context?: Context
}

export interface RawRumViewEvent {
  date: TimeStamp
  type: typeof RumEventType.VIEW
  view: {
    loading_type: ViewLoadingType
    first_byte?: ServerDuration
    first_contentful_paint?: ServerDuration
    interaction_to_next_paint?: ServerDuration
    interaction_to_next_paint_time?: ServerDuration
    interaction_to_next_paint_target_selector?: string
    cumulative_layout_shift?: number
    cumulative_layout_shift_time?: ServerDuration
    cumulative_layout_shift_target_selector?: string
    custom_timings?: {
      [key: string]: ServerDuration
    }
    largest_contentful_paint?: ServerDuration
    largest_contentful_paint_target_selector?: string
    dom_interactive?: ServerDuration
    dom_content_loaded?: ServerDuration
    dom_complete?: ServerDuration
    load_event?: ServerDuration
    loading_time?: ServerDuration
    time_spent: ServerDuration
    is_active: boolean
    name?: string
    error: Count
    action: Count
    long_task: Count
    resource: Count
    frustration: Count
    performance?: ViewPerformanceData
  }
  display?: ViewDisplay
  privacy?: {
    replay_level: DefaultPrivacyLevel
  }
  _dd: {
    document_version: number
    replay_stats?: ReplayStats
    page_states?: PageStateServerEntry[]
    cls?: {
      device_pixel_ratio: number
    }
    configuration: {
      start_session_replay_recording_manually: boolean
      remote_configuration_id?: string
    }
  }
  device?: {
    locale?: string
    locales?: readonly string[]
    time_zone?: string
  }
}

export interface ActionAgentSignalsServer {
  keydown_count: number
  input_count: number
  input_without_keydown_count: number
  paste_count: number
  autofill_count: number
  submit_without_gesture_count: number
  // Supplementary interaction context, not standalone automation evidence (programmatic and
  // browser-restored scrolls are normal in human sessions).
  scroll_max_step_px: number
  scroll_without_gesture_count: number
  // Supplementary interaction context for SPA route changes, not standalone automation evidence
  // (full-page navigations are not route changes and are not automation evidence).
  route_change_without_gesture_count: number
  route_change_time_since_gesture_ms?: number
  // Untrusted device and input events ignored by the SDK. Absent when untrusted events are allowed.
  untrusted_event_count?: number
  // Key timing statistics are only reported with enough samples
  key_interval_ms?: {
    count: number
    mean: number
    cv: number
  }
  key_hold_ms?: {
    count: number
    mean: number
  }
}

export interface RawRumViewUpdateEvent {
  date: TimeStamp
  type: typeof RumEventType.VIEW_UPDATE
  view: Partial<RawRumViewEvent['view']>
  _dd: Partial<RawRumViewEvent['_dd']> & {
    document_version: number
  }
  display?: Partial<ViewDisplay>
  privacy?: RawRumViewEvent['privacy']
  device?: RawRumViewEvent['device']
  feature_flags?: Context
}

interface ViewDisplay {
  scroll: {
    max_depth?: number
    max_depth_scroll_top?: number
    max_scroll_height?: number
    max_scroll_height_time?: ServerDuration
  }
}

export interface ViewPerformanceData {
  cls?: {
    score: number
    timestamp?: ServerDuration
    target_selector?: string
    previous_rect?: RumRect
    current_rect?: RumRect
  }
  fcp?: {
    timestamp: number
  }
  inp?: {
    duration: ServerDuration
    timestamp?: ServerDuration
    target_selector?: string
    sub_parts?: {
      input_delay: ServerDuration
      processing_duration: ServerDuration
      presentation_delay: ServerDuration
    }
  }
  lcp?: {
    timestamp: ServerDuration
    target_selector?: string
    resource_url?: string
    sub_parts?: {
      load_delay: ServerDuration
      load_time: ServerDuration
      render_delay: ServerDuration
    }
  }
}

export interface RumRect {
  x: number
  y: number
  width: number
  height: number
}

export interface PageStateServerEntry {
  state: PageState
  start: ServerDuration
  [k: string]: unknown
}

export const ViewLoadingType = {
  INITIAL_LOAD: 'initial_load',
  ROUTE_CHANGE: 'route_change',
  SESSION_RENEWAL: 'session_renewal',
  BF_CACHE: 'bf_cache',
} as const

export type ViewLoadingType = (typeof ViewLoadingType)[keyof typeof ViewLoadingType]

export interface ViewCustomTimings {
  [key: string]: Duration
}

export interface ReplayStats {
  records_count: number
  resources_count: number
  segments_count: number
  segments_total_raw_size: number
}

interface Count {
  count: number
}

export interface RawRumLongTaskEvent {
  date: TimeStamp
  type: typeof RumEventType.LONG_TASK
  long_task: {
    id: string
    entry_type: typeof RumLongTaskEntryType.LONG_TASK
    duration: ServerDuration
  }
  _dd: {
    discarded: boolean
  }
}

export type DeliveryType = 'cache' | 'navigational-prefetch' | 'other'

export type InvokerType =
  'user-callback' | 'event-listener' | 'resolve-promise' | 'reject-promise' | 'classic-script' | 'module-script'

export interface RawRumLongAnimationFrameEvent {
  date: TimeStamp
  type: typeof RumEventType.LONG_TASK // LoAF are ingested as Long Task
  long_task: {
    id: string
    entry_type: typeof RumLongTaskEntryType.LONG_ANIMATION_FRAME
    duration: ServerDuration
    blocking_duration: ServerDuration
    first_ui_event_timestamp: ServerDuration
    render_start: ServerDuration
    style_and_layout_start: ServerDuration
    start_time: ServerDuration
    scripts: Array<{
      duration: ServerDuration
      pause_duration: ServerDuration
      forced_style_and_layout_duration: ServerDuration
      start_time: ServerDuration
      execution_start: ServerDuration
      source_url: string
      source_function_name: string
      source_char_position: number
      invoker: string
      invoker_type: InvokerType
      window_attribution: string
    }>
  }
  _dd: {
    discarded: boolean
    debug_ids?: DebugIdEntry[]
  }
}

export interface RawRumActionEvent {
  date: TimeStamp
  type: typeof RumEventType.ACTION
  action: {
    id: string
    type: ActionType
    loading_time?: ServerDuration
    frustration?: {
      type: FrustrationType[]
    }
    error?: Count
    long_task?: Count
    resource?: Count
    target: {
      name: string
    }
  }
  view?: {
    in_foreground: boolean
  }
  _dd?: {
    action?: {
      target?: {
        selector?: string
        width?: number
        height?: number
        composed_path_selector?: string
      }
      name_source?: string
      position?: {
        x: number
        y: number
      }
      pointer_up_delay?: Duration
      pointer?: ActionPointerSignalsServer
      signals?: ActionAgentSignalsServer
    }
  }
  context?: Context
}

// `_dd.action.pointer` is only emitted on mouse pointer clicks (non-mouse pointers and
// keyboard-activated clicks omit it).
export interface ActionPointerSignalsServer {
  pointer_type: string
  // Moves sampled with a 50 ms leading-edge throttle since the previous primary mouse pointerdown
  move_sample_count?: number
  time_since_last_move_ms?: number
  // Largest coalesced events batch of the sampled moves, clamped to 2
  coalesced_max_count?: number
  down_jump_px?: number
}

export const ActionType = {
  CLICK: 'click',
  CUSTOM: 'custom',
  TAP: 'tap',
  SCROLL: 'scroll',
  SWIPE: 'swipe',
  APPLICATION_START: 'application_start',
  BACK: 'back',
} as const

export type ActionType = (typeof ActionType)[keyof typeof ActionType]

export const FrustrationType = {
  RAGE_CLICK: 'rage_click',
  ERROR_CLICK: 'error_click',
  DEAD_CLICK: 'dead_click',
} as const

export type FrustrationType = (typeof FrustrationType)[keyof typeof FrustrationType]

export interface RawRumVitalEvent {
  date: TimeStamp
  type: typeof RumEventType.VITAL
  vital: {
    id: string
    name: string
    type: typeof VitalType.DURATION | typeof VitalType.OPERATION_STEP
    step_type?: string
    operation_key?: string
    failure_reason?: string
    description?: string
    duration?: number
  }
  _dd?: {
    vital: {
      computed_value: true
    }
  }
  context?: Context
}

export const VitalType = {
  DURATION: 'duration',
  OPERATION_STEP: 'operation_step',
  WEBSOCKET: 'websocket',
} as const

export type VitalType = (typeof VitalType)[keyof typeof VitalType]

/**
 * One WebSocket connection reports a stream of vitals over its lifetime, one per phase it goes
 * through, all sharing the connection id. The name is what tells a consumer which phase it holds.
 * The shipped schema tells the four payloads apart by the date only each one requires
 * (`connecting_date`, `open_date`, `closing_date`, `closed_date`), not by this name, so nothing but
 * this type checks that the two agree. `url` is required on both the connecting and the closed
 * payloads.
 */
export const WebSocketVitalName = {
  CONNECTING: 'websocket_connecting',
  OPEN: 'websocket_open',
  CLOSING: 'websocket_closing',
  CLOSED: 'websocket_closed',
} as const

export type WebSocketVitalName = (typeof WebSocketVitalName)[keyof typeof WebSocketVitalName]

/**
 * Why the SDK stopped tracking a connection. `heartbeat_timeout` is deliberately absent: it exists
 * on the connection-level event derived from these vitals, for the connections that ended without
 * the SDK being able to report anything at all.
 */
export const WebSocketTrackingEndReason = {
  CLOSE_EVENT: 'close_event',
  SESSION_END: 'session_end',
  PAGE_TERMINATED: 'page_terminated',
} as const

export type WebSocketTrackingEndReason = (typeof WebSocketTrackingEndReason)[keyof typeof WebSocketTrackingEndReason]

/** What one phase reports, which is everything a WebSocket vital does not share with the others. */
interface RawRumWebSocketVitalPayloadOf<Name extends WebSocketVitalName, Properties> {
  name: Name
  /** Everything the phase reports about the connection, namespaced under the connection id. */
  websocket: { id: string } & Properties
}

/**
 * A vital reporting one phase of one WebSocket connection. The phase is in the name and in which
 * properties ride, so a consumer narrows on the name to reach them.
 */
export interface RawRumWebSocketVitalEvent {
  date: TimeStamp
  type: typeof RumEventType.VITAL
  vital: {
    id: string
    type: typeof VitalType.WEBSOCKET
  } & RawRumWebSocketVitalPayload
}

/** Identity, reported on the connecting vital. The closed vital repeats the url; no other phase repeats any of it. */
export interface RawRumWebSocketConnectingVitalProperties {
  url: string
  requested_protocols?: string[]
  connecting_date: TimeStamp
}

export interface RawRumWebSocketOpenVitalProperties {
  connecting_duration: ServerDuration
  open_date: TimeStamp
  selected_protocol?: string
  selected_extensions?: string
  snapshot_version: number
  snapshot: RawRumWebSocketVitalSnapshot
}

export interface RawRumWebSocketClosingVitalProperties {
  closing_date: TimeStamp
  /** Always `client`: a close the SDK observes from the application is initiated by it. */
  close_initiator: 'client'
}

export interface RawRumWebSocketClosedVitalProperties {
  /** The url the connecting vital reported, the same string. */
  url: string
  closed_date: TimeStamp
  duration: ServerDuration
  tracking_end_reason: WebSocketTrackingEndReason
  close_code?: number
  close_reason?: string
  was_clean?: boolean
  snapshot_version: number
  /** Omitted when the connection never opened, rather than reported zero-filled. */
  snapshot?: RawRumWebSocketVitalSnapshot
}

/** Exactly the values that change from one vital of a connection to the next. */
export interface RawRumWebSocketVitalSnapshot {
  inbound: RawRumWebSocketVitalMessageDirection
  outbound: RawRumWebSocketVitalMessageDirection & {
    buffered_amount_max: number
    /** Reported by the closed vital only. */
    buffered_amount_at_close?: number
  }
}

export interface RawRumWebSocketVitalMessageDirection {
  message_count: number
  message_size_total: number
  message_size_max: number
  longest_silence: ServerDuration
  time_to_first_message?: ServerDuration
  /** Reported by the closed vital only, and only once a message has been observed. */
  silence_before_close?: ServerDuration
}

/** What a phase reports, which is what the serializer builds and the envelope then carries. */
export type RawRumWebSocketVitalPayload =
  | RawRumWebSocketVitalPayloadOf<typeof WebSocketVitalName.CONNECTING, RawRumWebSocketConnectingVitalProperties>
  | RawRumWebSocketVitalPayloadOf<typeof WebSocketVitalName.OPEN, RawRumWebSocketOpenVitalProperties>
  | RawRumWebSocketVitalPayloadOf<typeof WebSocketVitalName.CLOSING, RawRumWebSocketClosingVitalProperties>
  | RawRumWebSocketVitalPayloadOf<typeof WebSocketVitalName.CLOSED, RawRumWebSocketClosedVitalProperties>

export type RawRumEvent =
  | RawRumErrorEvent
  | RawRumResourceEvent
  | RawRumViewEvent
  | RawRumViewUpdateEvent
  | RawRumLongTaskEvent
  | RawRumLongAnimationFrameEvent
  | RawRumActionEvent
  | RawRumVitalEvent
  | RawRumWebSocketVitalEvent
