import type { Checkout, ExtensionApi } from '@shopify/web-pixels-extension'
import { isEmptyObject } from '@datadog/browser-core'
import { SKIPPED } from '@datadog/js-core/assembly'
import type { Context } from '@datadog/js-core/util'
import type { RumPluginOnInitOptions } from '@datadog/browser-rum-core'

/**
 * Attaches the configured `attachedContext` paths of Shopify's init and checkout data as
 * `context.shopify` through the event assembly hook so the first checkout view receives it before
 * RUM starts. Does nothing when `attachedContext` is omitted or empty.
 */
export function startShopifyContext(
  registerAssembleEventHook: RumPluginOnInitOptions['registerAssembleEventHook'],
  initData: ExtensionApi['init']['data'],
  attachedContext?: string[]
) {
  if (!attachedContext?.length) {
    return
  }

  let shopifyContext = buildShopifyContext(attachedContext, initData)

  registerAssembleEventHook(({ eventType }) =>
    isEmptyObject(shopifyContext) ? SKIPPED : { type: eventType, context: { shopify: shopifyContext } }
  )

  return {
    updateCheckout: (checkout?: Checkout) => {
      shopifyContext = buildShopifyContext(attachedContext, { ...initData, checkout })
    },
  }
}

// Copies the value at each path of the Shopify data to the same path of the context, like the storefront embed
export function buildShopifyContext(paths: string[], data: object): Context {
  const context: Context = {}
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
