import { describe, expect, it, vi } from 'vitest'
import { createFakeAssembleEvent } from '../../test/mockRumApi'
import { SHOPIFY_INIT_DATA } from '../../test/mockShopifyGlobal'
import { startShopifyContext } from './shopifyContext'

function setup(attachedContext?: string[]) {
  const { registerAssembleEventHook, assembleEvent } = createFakeAssembleEvent()
  const shopifyContext = startShopifyContext(registerAssembleEventHook, SHOPIFY_INIT_DATA, attachedContext)
  return { shopifyContext, assembleEvent }
}

describe('startShopifyContext', () => {
  it('does not register an assemble hook when attachedContext is omitted or empty', () => {
    const registerAssembleEventHook = vi.fn()

    expect(startShopifyContext(registerAssembleEventHook, SHOPIFY_INIT_DATA)).toBeUndefined()
    expect(startShopifyContext(registerAssembleEventHook, SHOPIFY_INIT_DATA, [])).toBeUndefined()
    expect(registerAssembleEventHook).not.toHaveBeenCalled()
  })

  it('attaches the configured paths immediately to assembled events', () => {
    const { assembleEvent } = setup(['shop.countryCode', 'shop.name'])

    expect(assembleEvent('view')).toEqual({
      type: 'view',
      context: {
        shopify: {
          shop: { countryCode: 'ES', name: 'Shop' },
        },
      },
    })
  })

  it('updates the assembled checkout context when updateCheckout is called', () => {
    const { shopifyContext, assembleEvent } = setup([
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
    } as any)

    expect(assembleEvent('action')).toEqual({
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
    const { assembleEvent } = setup(['customer.email', 'shop.missing.value'])

    expect(assembleEvent('view')).toBeUndefined()
  })
})
