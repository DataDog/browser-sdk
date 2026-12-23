import type {
  Checkout,
  ExtensionApi,
  PixelEventsAlertDisplayedData,
  PixelEventsFormSubmittedData,
  PixelEventsInputFocusedData,
} from '@shopify/web-pixels-extension'
import { display } from '@datadog/browser-core'
import type { RumInitConfiguration, RumPlugin, RumPublicApi } from '@datadog/browser-rum-core'
import { CHECKOUT_PATH_PATTERN, initShopifyBindings } from './shopifyBindings'
import { getShopifyApi } from './shopifyApi'
import type { ShopifyAnalyticsApi, ShopifyPixelEvent } from './shopifyAnalytics'

// Checkout funnel events, collected as custom actions named after the event
const CHECKOUT_EVENTS = [
  'checkout_started',
  'checkout_contact_info_submitted',
  'checkout_address_info_submitted',
  'checkout_shipping_info_submitted',
  'payment_info_submitted',
  'checkout_completed',
]

// Collected as custom actions with the element identifiers, never the buyer input
const INPUT_EVENTS = ['input_focused', 'input_blurred', 'input_changed']

// Always collected: views start from `page_viewed`, and checkout UI extension crashes are errors
const ALWAYS_TRACKED_EVENTS = ['page_viewed', 'ui_extension_errored']

// Collected when the app hasn't saved `trackedEvents`: form and input events are opt-in, as they fire often
const DEFAULT_TRACKED_EVENTS = ['clicked'].concat(CHECKOUT_EVENTS, 'alert_displayed')

// Attached when the app hasn't saved the `attachedContext` pixel setting
const DEFAULT_ATTACHED_CONTEXT = [
  'shop.name',
  'shop.myshopifyDomain',
  'checkout.token',
  'checkout.order.id',
  'checkout.totalPrice.amount',
  'checkout.currencyCode',
]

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

        const trackedEvents = splitSetting(api.settings.trackedEvents) ?? DEFAULT_TRACKED_EVENTS
        const trackedAnalytics = filterTrackedEvents(api.analytics, trackedEvents)
        initShopifyContext(publicApi, api, trackedEvents)
        initShopifyBindings(publicApi, trackedAnalytics)
        initActionBindings(publicApi, trackedAnalytics)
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

function filterTrackedEvents(analytics: ShopifyAnalyticsApi, trackedEvents: string[]): ShopifyAnalyticsApi {
  return {
    subscribe: (eventName, callback) => {
      if (ALWAYS_TRACKED_EVENTS.includes(eventName) || trackedEvents.includes(eventName)) {
        analytics.subscribe(eventName, callback)
      }
    },
  }
}

// Sets the `attachedContext` paths of the Shopify data as `shopify` global context, ex: `shop.name`
function initShopifyContext(publicApi: RumPublicApi, api: ExtensionApi, trackedEvents: string[]) {
  const paths = splitSetting(api.settings.attachedContext) ?? DEFAULT_ATTACHED_CONTEXT
  const setContext = (checkout?: Checkout) =>
    publicApi.setGlobalContextProperty('shopify', buildShopifyContext(paths, { ...api.init.data, checkout }))
  setContext()

  const analytics: ShopifyAnalyticsApi = api.analytics
  for (const eventName of CHECKOUT_EVENTS) {
    // Subscribed even when the event isn't tracked, to keep the checkout context up to date
    analytics.subscribe(eventName, (event: ShopifyPixelEvent<{ checkout?: Checkout }>) => {
      // Before the action, so it gets the checkout of its event, ex: the order of `checkout_completed`
      setContext(event.data?.checkout)
      if (trackedEvents.includes(eventName)) {
        publicApi.addAction(eventName)
      }
    })
  }
}

function initActionBindings(publicApi: RumPublicApi, analytics: ShopifyAnalyticsApi) {
  analytics.subscribe('alert_displayed', (event: ShopifyPixelEvent<Partial<PixelEventsAlertDisplayedData>>) => {
    const alert = event.data?.alert
    publicApi.addAction('alert_displayed', {
      alert: { type: alert?.type, target: alert?.target, message: alert?.message },
    })
  })

  analytics.subscribe('form_submitted', (event: ShopifyPixelEvent<Partial<PixelEventsFormSubmittedData>>) => {
    const element = event.data?.element
    publicApi.addAction('form_submitted', { element: { id: element?.id, action: element?.action } })
  })

  for (const eventName of INPUT_EVENTS) {
    analytics.subscribe(eventName, (event: ShopifyPixelEvent<Partial<PixelEventsInputFocusedData>>) => {
      const element = event.data?.element
      publicApi.addAction(eventName, {
        element: { id: element?.id, name: element?.name, type: element?.type, tagName: element?.tagName },
      })
    })
  }
}

// Copies the value at each path of the Shopify data to the same path of the context, like the storefront embed
function buildShopifyContext(paths: string[], data: object) {
  const context = {}
  for (const path of paths) {
    const keys = path.split('.')
    const value = keys.reduce((object: any, key) => object?.[key] as unknown, data)
    if (value !== undefined && value !== null && value !== '') {
      const lastKey = keys.pop()!
      keys.reduce((object: any, key) => (object[key] ??= {}) as Record<string, unknown>, context)[lastKey] = value
    }
  }
  return context
}

// Pixel settings are strings: the app saves the selected values comma-separated, or `none`
function splitSetting(setting: string | undefined) {
  return setting ? setting.split(',') : undefined
}
