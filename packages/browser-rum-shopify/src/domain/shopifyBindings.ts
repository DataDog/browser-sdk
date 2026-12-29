import type {
  Checkout,
  PixelEventsAlertDisplayedData,
  PixelEventsFormSubmittedData,
  PixelEventsInputFocusedData,
} from '@shopify/web-pixels-extension'
import { buildUrl, isValidUrl } from '@datadog/js-core/util'
import type { RumPublicApi } from '@datadog/browser-rum-core'
import type { ShopifyAnalyticsApi, ShopifyPixelEvent } from './shopifyAnalytics'
import { getPageUrl } from './shopifyAnalytics'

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

export interface ElementData {
  id?: string
}

export interface ErrorData {
  message?: string
  trace?: string
  extensionName?: string
  extensionTarget?: string
  type?: string
  appId?: string
  appName?: string
  appVersion?: string
}

// Matches /checkouts/*, /checkout, including locale-prefixed and shop-id-prefixed paths.
const CHECKOUT_PATH_PATTERN = /^\/(([a-z]{2}(-[a-z0-9]+)?)\/)?(\d+\/)?(checkouts?)(\/|$)/i

export function isCheckoutUrl(url: string | undefined): boolean {
  // Test the pathname only: the query can contain a checkout path, e.g. `?return_to=/checkout`
  return !!(url && isValidUrl(url) && CHECKOUT_PATH_PATTERN.test(buildUrl(url).pathname))
}

export function isCheckoutPage(event: ShopifyPixelEvent): boolean {
  return isCheckoutUrl(getPageUrl(event))
}

/**
 * Wires Shopify Web Pixel standard events to the RUM public API. `analytics` is the sandbox's
 * `analytics` global (or `undefined` outside the sandbox, in which case bindings are skipped).
 */
export function initShopifyBindings(rumPublicApi: RumPublicApi, analytics: ShopifyAnalyticsApi | undefined) {
  if (!analytics) {
    return
  }

  analytics.subscribe('page_viewed', (event) => {
    if (!isCheckoutPage(event)) {
      return
    }

    rumPublicApi.startView({
      url: getPageUrl(event),
    })
  })

  analytics.subscribe('clicked', (event: ShopifyPixelEvent<{ element?: ElementData }>) => {
    if (!isCheckoutPage(event)) {
      return
    }

    const element = event.data?.element
    const name = element?.id ?? 'element-without-id'
    rumPublicApi.startAction(name, { type: 'click' })
    rumPublicApi.stopAction(name, { type: 'click' })
  })

  // Fires when a Shopify checkout UI extension crashes.
  analytics.subscribe('ui_extension_errored', (event: ShopifyPixelEvent<{ error?: ErrorData }>) => {
    if (!isCheckoutPage(event)) {
      return
    }

    const error = event.data?.error
    const err = new Error(error?.message)
    err.stack = error?.trace
    rumPublicApi.addError(err, {
      extensionName: error?.extensionName,
      extensionTarget: error?.extensionTarget,
      extensionErrorType: error?.type,
      appId: error?.appId,
      appName: error?.appName,
      appVersion: error?.appVersion,
    })
  })
}

export interface AppPixelBindingsOptions {
  trackedEvents?: string[]
  onCheckout?: (checkout?: Checkout) => void
}

/**
 * Wires Shopify App Web Pixel events to the RUM public API, filtering subscriptions to the
 * configured `trackedEvents` (while still subscribing to checkout events to keep checkout context
 * up to date).
 */
export function initAppPixelBindings(
  rumPublicApi: RumPublicApi,
  analytics: ShopifyAnalyticsApi,
  options: AppPixelBindingsOptions = {}
) {
  const trackedEvents = options.trackedEvents ?? []
  const trackedAnalytics = filterTrackedEvents(analytics, trackedEvents)

  initShopifyBindings(rumPublicApi, trackedAnalytics)

  for (const eventName of CHECKOUT_EVENTS) {
    const isTracked = trackedEvents.includes(eventName)
    if (!isTracked && !options.onCheckout) {
      continue
    }
    // Subscribed even when untracked if context needs checkout updates
    analytics.subscribe(eventName, (event: ShopifyPixelEvent<{ checkout?: Checkout }>) => {
      // Before the action, so it gets the checkout of its event, ex: the order of `checkout_completed`
      options.onCheckout?.(event.data?.checkout)
      if (isTracked) {
        rumPublicApi.addAction(eventName)
      }
    })
  }

  trackedAnalytics.subscribe('alert_displayed', (event: ShopifyPixelEvent<Partial<PixelEventsAlertDisplayedData>>) => {
    const alert = event.data?.alert
    rumPublicApi.addAction('alert_displayed', {
      alert: { type: alert?.type, target: alert?.target, message: alert?.message },
    })
  })

  trackedAnalytics.subscribe('form_submitted', (event: ShopifyPixelEvent<Partial<PixelEventsFormSubmittedData>>) => {
    const element = event.data?.element
    rumPublicApi.addAction('form_submitted', { element: { id: element?.id, action: element?.action } })
  })

  for (const eventName of INPUT_EVENTS) {
    trackedAnalytics.subscribe(eventName, (event: ShopifyPixelEvent<Partial<PixelEventsInputFocusedData>>) => {
      const element = event.data?.element
      rumPublicApi.addAction(eventName, {
        element: { id: element?.id, name: element?.name, type: element?.type, tagName: element?.tagName },
      })
    })
  }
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
