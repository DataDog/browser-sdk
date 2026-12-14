import { vi } from 'vitest'
import type { ExtensionApi } from '@shopify/web-pixels-extension'

type ShopifyCookie = ExtensionApi['browser']['cookie']

export function createFakeShopifyCookie() {
  const cookies = new Map<string, string>()
  const cookieStore = {
    get: vi.fn<ShopifyCookie['get']>((name) => Promise.resolve(cookies.get(name!) ?? '')),
    set: vi.fn<ShopifyCookie['set']>((cookieString) => {
      const nameValue = cookieString.split(';')[0]
      const separatorIndex = nameValue.indexOf('=')
      const name = nameValue.slice(0, separatorIndex)
      const value = nameValue.slice(separatorIndex + 1)
      if (value) {
        cookies.set(name, value)
      } else {
        cookies.delete(name)
      }
      return Promise.resolve(cookieString)
    }),
  }
  return { cookies, cookieStore }
}
