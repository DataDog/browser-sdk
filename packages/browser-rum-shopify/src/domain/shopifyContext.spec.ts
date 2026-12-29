import { describe, expect, it, vi } from 'vitest'
import type { Checkout, ExtensionApi } from '@shopify/web-pixels-extension'
import { createHooks } from '@datadog/browser-rum-core'
import type { RumPluginOnInitOptions } from '@datadog/browser-rum-core'
import { startShopifyContext } from './shopifyContext'

type AssembleHookParams = Parameters<Parameters<RumPluginOnInitOptions['registerAssembleEventHook']>[0]>[0]

const INIT_DATA = {
  shop: { name: 'Shop', myshopifyDomain: 'shop.myshopify.com', countryCode: 'ES' },
  customer: null,
} as unknown as ExtensionApi['init']['data']

describe('startShopifyContext', () => {
  it('does not register an assemble hook when attachedContext is omitted or empty', () => {
    const registerAssembleEventHook = vi.fn()

    expect(startShopifyContext(registerAssembleEventHook, INIT_DATA)).toBeUndefined()
    expect(startShopifyContext(registerAssembleEventHook, INIT_DATA, [])).toBeUndefined()
    expect(registerAssembleEventHook).not.toHaveBeenCalled()
  })

  it('attaches the configured paths immediately to assembled events', () => {
    const hooks = createHooks()
    startShopifyContext(hooks.assembleEvent.register, INIT_DATA, ['shop.countryCode', 'shop.name'])

    expect(hooks.assembleEvent.trigger({ eventType: 'view' } as AssembleHookParams)).toEqual({
      type: 'view',
      context: {
        shopify: {
          shop: { countryCode: 'ES', name: 'Shop' },
        },
      },
    })
  })

  it('updates the assembled checkout context when updateCheckout is called', () => {
    const hooks = createHooks()
    const shopifyContext = startShopifyContext(hooks.assembleEvent.register, INIT_DATA, [
      'shop.name',
      'checkout.token',
      'checkout.order.id',
      'checkout.totalPrice.amount',
      'checkout.currencyCode',
    ])

    shopifyContext!.updateCheckout({
      token: 'checkout-token',
      order: { id: 'order-id' },
      totalPrice: { amount: 10 },
      currencyCode: 'EUR',
    } as Checkout)

    expect(hooks.assembleEvent.trigger({ eventType: 'action' } as AssembleHookParams)).toEqual({
      type: 'action',
      context: {
        shopify: {
          shop: { name: 'Shop' },
          checkout: {
            token: 'checkout-token',
            order: { id: 'order-id' },
            totalPrice: { amount: 10 },
            currencyCode: 'EUR',
          },
        },
      },
    })
  })

  it('skips attaching shopify context when all configured paths are missing or empty', () => {
    const hooks = createHooks()
    startShopifyContext(hooks.assembleEvent.register, INIT_DATA, ['customer.email', 'shop.missing.value'])

    expect(hooks.assembleEvent.trigger({ eventType: 'view' } as AssembleHookParams)).toBeUndefined()
  })
})
