import type { InitConfiguration } from '../src/domain/configuration'
import type { RawTelemetryConfiguration } from '../src/domain/telemetry'
import type { CamelToSnakeCase, RemoveIndex } from './typeUtils'

// Defines a few constants and types related to the core package configuration, so it can be used in
// other packages tests.

/**
 * An object containing every single possible configuration initialization parameters, with
 * arbitrary values.
 */
export const EXHAUSTIVE_INIT_CONFIGURATION: Required<InitConfiguration> = {
  clientToken: 'yes',
  beforeSend: () => true,
  sessionSampleRate: 50,
  telemetrySampleRate: 60,
  silentMultipleInit: true,
  sessionPersistence: ['cookie'],
  allowUntrustedEvents: true,
  storeAttributesAcrossPages: true,
  storeContextsAcrossPages: true,
  trackingConsent: 'not-granted',
  proxy: 'proxy',
  site: 'datadoghq.com',
  service: 'service',
  env: 'env',
  version: 'version',
  usePartitionedCrossSiteSessionCookie: true,
  useSecureSessionCookie: true,
  trackAnonymousUser: true,
  trackSessionAcrossSubdomains: true,
  enableExperimentalFeatures: ['foo'],
  replica: {
    clientToken: 'yes',
  },
  datacenter: 'datacenter',
  telemetryConfigurationSampleRate: 70,
  telemetryUsageSampleRate: 80,
  allowedTrackingOrigins: ['chrome-extension://example'],
  source: 'browser',
  sdkVersion: '1.0.0',
  variant: 'variant',
}

export const SERIALIZED_EXHAUSTIVE_INIT_CONFIGURATION = {
  session_sample_rate: 50,
  telemetry_sample_rate: 60,
  telemetry_configuration_sample_rate: 70,
  telemetry_usage_sample_rate: 80,
  use_before_send: true,
  session_persistence: 'cookie' as const,
  use_partitioned_cross_site_session_cookie: true,
  use_secure_session_cookie: true,
  use_proxy: true,
  silent_multiple_init: true,
  track_session_across_subdomains: true,
  store_contexts_across_pages: true,
  allow_untrusted_events: true,
  tracking_consent: 'not-granted' as const,
  track_anonymous_user: true,
  use_allowed_tracking_origins: true,
  source: 'browser',
  sdk_version: '1.0.0',
  variant: 'variant',
}

/**
 * Maps the keys of InitConfiguration to their serialized version.
 */
export type MapInitConfigurationKey<Key extends string> =
  // Some keys cannot be serialized so we prefix them with `use_` to indicate that the option was set.
  Key extends 'proxy' | 'beforeSend' | 'allowedTrackingOrigins'
    ? `use_${CamelToSnakeCase<Key>}`
    : // Those keys should not be serialized
      Key extends
          | 'site'
          | 'service'
          | 'clientToken'
          | 'env'
          | 'version'
          | 'datacenter'
          | 'replica'
          | 'enableExperimentalFeatures'
      ? never
      : // Reported under the deprecated option telemetry key
        Key extends 'storeAttributesAcrossPages'
        ? 'store_contexts_across_pages'
        : // Other keys are simply snake cased
          CamelToSnakeCase<Key>

/**
 * Extracts a sub-set of RawTelemetryConfiguration from the passed InitConfiguration keys, with all
 * properties required, to make sure they are all defined.
 *
 * This type is only used in tests because "template literal types" were introduced in (TS 4.1)[1] and we
 * still support TS 3.8.2.
 *
 * [1]: https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-1.html#template-literal-types
 *
 * @example
 * type SerializedInitConfiguration = ExtractTelemetryConfiguration<
 *   "session_sample_rate" | "track_user_interactions"
 * >
 * // equivalent to:
 * // type SerializedInitConfiguration = {
 * //   session_sample_rate: number | undefined;
 * //   track_user_interactions: boolean | undefined;
 * // }
 */
export type ExtractTelemetryConfiguration<Keys extends keyof RemoveIndex<RawTelemetryConfiguration>> = {
  [Key in Keys]: RawTelemetryConfiguration[Key]
}

type RawTelemetryInitContext = NonNullable<RawTelemetryConfiguration['init_context']>

/**
 * Maps the keys of InitContext to their serialized version.
 */
export type MapInitContextKey<Key extends string> = `has_${CamelToSnakeCase<Key>}`

/**
 * Same as ExtractTelemetryConfiguration, for the serialized init context.
 *
 * @example
 * type SerializedInitContext = ExtractTelemetryInitContext<'has_user'>
 * // equivalent to:
 * // type SerializedInitContext = {
 * //   has_user: boolean | undefined;
 * // }
 */
export type ExtractTelemetryInitContext<Keys extends keyof RemoveIndex<RawTelemetryInitContext>> = {
  [Key in Keys]: RawTelemetryInitContext[Key]
}
