import type { StartRumResult } from '@datadog/browser-rum-core'
import type { ComponentInternalInstance, ComponentPublicInstance } from 'vue'
import { clocksNow } from '@datadog/js-core/time'
import { callMonitored } from '@datadog/js-core/monitor'
import { createHandlingStack } from '@datadog/browser-core'

let rumAddError: StartRumResult['addError'] | undefined
const pendingErrors: Array<Parameters<typeof addNuxtError>> = []

/**
 * Add a Nuxt error to the RUM session.
 *
 * @category Error
 * @example
 * ```vue
 * <script setup lang="ts">
 * import { onErrorCaptured } from 'vue'
 * import { addNuxtError } from '@datadog/browser-rum-nuxt'
 *
 * onErrorCaptured((error, instance, info) => {
 *   addNuxtError(error, instance, info)
 * })
 * </script>
 * ```
 */
export function addNuxtError(error: unknown, instance: ComponentPublicInstance | null, info: string) {
  if (!rumAddError) {
    pendingErrors.push([error, instance, info])
    return
  }

  const addError = rumAddError
  const handlingStack = createHandlingStack('nuxt error')
  const startClocks = clocksNow()

  callMonitored(() => {
    addError({
      error,
      handlingStack,
      componentStack: buildComponentStack(instance, info),
      startClocks,
      context: {
        ...(typeof error === 'object' && error !== null ? (error as { dd_context?: object }).dd_context : undefined),
        framework: 'nuxt',
      },
    })
  })
}

export function startNuxtErrorCollection(addError: StartRumResult['addError'] | undefined) {
  rumAddError = addError
  if (addError) {
    for (const args of pendingErrors.splice(0)) {
      addNuxtError(...args)
    }
  }
}

export function resetNuxtErrorCollection() {
  rumAddError = undefined
  pendingErrors.length = 0
}

function buildComponentStack(instance: ComponentPublicInstance | null, info: string): string | undefined {
  const parts: string[] = []

  if (info) {
    parts.push(info)
  }

  let current: ComponentInternalInstance | null = instance?.$ ?? null
  while (current) {
    const name =
      current.type &&
      ('name' in current.type
        ? current.type.name
        : '__name' in current.type
          ? (current.type as { __name?: string }).__name
          : undefined)
    if (name) {
      parts.push(`at <${name}>`)
    }
    current = current.parent
  }

  return parts.length > 0 ? parts.join('\n') : undefined
}
