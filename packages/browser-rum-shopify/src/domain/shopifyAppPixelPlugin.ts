import { display } from '@datadog/browser-core'
import type { RumInitConfiguration, RumPlugin } from '@datadog/browser-rum-core'
import { CHECKOUT_PATH_PATTERN, initShopifyBindings } from './shopifyBindings'
import { getShopifyApi } from './shopifyApi'

export function shopifyAppPixelPlugin(): RumPlugin {
  return {
    name: 'shopify-app-pixel',
    onInit({ initConfiguration, publicApi }) {
      return getShopifyApi().then((api) => {
        // The pixel also runs on storefront pages, where the storefront SDK collects the data and
        // owns the session cookie
        if (!CHECKOUT_PATH_PATTERN.test(api.init.context.document.location.href)) {
          return false
        }

        const rumConfig = parseRumConfig(api.settings.rumConfig)
        if (!rumConfig) {
          return false
        }
        // Plugins can't be serialized to JSON, so keep the ones passed to init()
        Object.assign(initConfiguration, rumConfig, { plugins: initConfiguration.plugins })
        forceShopifyAppPixelConfiguration(initConfiguration)

        initShopifyBindings(publicApi, api.analytics)
      })
    },
  }
}

function parseRumConfig(value: unknown): Partial<RumInitConfiguration> | undefined {
  let rumConfig: unknown
  try {
    rumConfig = JSON.parse(value as string)
  } catch {
    // Reported below
  }
  if (!rumConfig || typeof rumConfig !== 'object' || Array.isArray(rumConfig)) {
    display.error('Shopify settings.rumConfig must contain a JSON object')
    return
  }
  return rumConfig
}

function forceShopifyAppPixelConfiguration(initConfiguration: RumInitConfiguration) {
  initConfiguration.trackViewsManually = true // Views are started from Shopify `page_viewed` events
  initConfiguration.trackUserInteractions = false // The worker has no DOM to interact with
  initConfiguration.trackResources = false // The worker only sees its own requests
  initConfiguration.trackLongTasks = false // The worker does not run on the checkout main thread
  initConfiguration.trackViewMetricsManually = true // The worker has no page to measure
  initConfiguration.sessionReplaySampleRate = 0 // Session Replay needs a DOM
  initConfiguration.profilingSampleRate = 0 // Profiling does not see the checkout main thread
}
