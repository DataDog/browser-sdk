import type { Hook } from '@datadog/js-core/assembly'
import type { Context } from '@datadog/js-core/util'
import { CustomerDataType } from '../context/contextConstants'
import { storeContextManager } from '../context/storeContextManager'
import { createContextManager } from '../context/contextManager'
import type { Configuration } from '../configuration'

export function startGlobalContext(
  assembleHook: Hook<any, any>,
  configuration: Configuration,
  productKey: string,
  useContextNamespace: boolean
) {
  const globalContextManager = buildGlobalContextManager()

  if (configuration.storeAttributesAcrossPages || configuration.storeContextsAcrossPages) {
    storeContextManager(globalContextManager, productKey, CustomerDataType.GlobalContext)
  }

  startGlobalContextHook(assembleHook, globalContextManager.getContext, useContextNamespace)

  return globalContextManager
}

export function startGlobalContextHook(
  assembleHook: Hook<any, any>,
  getGlobalContext: () => Context,
  useContextNamespace: boolean
) {
  assembleHook.register(() => {
    const context = getGlobalContext()
    return useContextNamespace ? { context } : context
  })
}

export function buildGlobalContextManager() {
  return createContextManager('global context')
}
