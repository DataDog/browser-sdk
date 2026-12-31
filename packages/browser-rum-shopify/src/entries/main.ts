import { globalObject, isWorkerEnvironment } from '@datadog/js-core/util'
import { defineGlobal } from '@datadog/browser-core'
import type { RumPublicApi } from '@datadog/browser-rum-core'
import { makeRumPublicApi } from '@datadog/browser-rum-core'
import { makeRecorderApi, makeProfilerApi } from '@datadog/browser-rum/internal-boot'
import { shopifyPlugin } from '../domain/shopifyPlugin'
import { shopifyAppPixelPlugin } from '../domain/shopifyAppPixelPlugin'
import { createShopifyAppPixelSessionStore, trackShopifySessionActivity } from '../domain/session/shopifySessionStore'

type ShopifyRumPublicApi = RumPublicApi & {
  shopifyPlugin: typeof shopifyPlugin
  shopifyAppPixelPlugin: typeof shopifyAppPixelPlugin
}

interface BrowserWindow {
  DD_RUM?: ShopifyRumPublicApi
}

const global = globalObject as BrowserWindow

const datadogRum = makeRumPublicApi(makeRecorderApi(), makeProfilerApi(), {
  sdkName: 'rum-shopify',
  // Only the app Web Pixel runs in a worker. The theme.liquid script (page) and the Custom Pixel
  // (sandboxed iframe) aren't workers, so they keep the default cookie store and DOM activity tracking.
  createSessionStore: isWorkerEnvironment ? createShopifyAppPixelSessionStore : undefined,
  trackSessionActivity: isWorkerEnvironment ? trackShopifySessionActivity : undefined,
}) as ShopifyRumPublicApi

datadogRum.shopifyPlugin = shopifyPlugin
datadogRum.shopifyAppPixelPlugin = shopifyAppPixelPlugin

defineGlobal(global, 'DD_RUM', datadogRum)
