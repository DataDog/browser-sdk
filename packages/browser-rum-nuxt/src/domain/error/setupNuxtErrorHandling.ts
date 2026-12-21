import type { ComponentPublicInstance, App } from 'vue'

/**
 * The subset of the Nuxt app instance (as returned by `useNuxtApp()`) used by the plugin, mainly to
 * report errors automatically.
 *
 * @category Main
 */
export interface NuxtApp {
  vueApp: App
  versions?: { nuxt?: string }
  hook(name: 'app:error', callback: (err: unknown) => void): void
  hook(name: 'app:suspense:resolve', callback: () => void): void
}

export type NuxtErrorReporter = (error: unknown, instance: ComponentPublicInstance | null, info: string) => void

export function setupNuxtErrorHandling(nuxtApp: NuxtApp, reportError: NuxtErrorReporter): void {
  const deduplicatedReportError = deduplicateByError(reportError)

  // Wrap existing errorHandler rather than replacing it, so Nuxt's own
  // handleVueError (which drives the error page) is still called.
  const original = nuxtApp.vueApp.config.errorHandler
  let shouldCallOriginal = true

  nuxtApp.hook('app:suspense:resolve', () => {
    if (isNuxtDefaultErrorHandler(original)) {
      shouldCallOriginal = false
    }
  })

  nuxtApp.vueApp.config.errorHandler = (error, instance, info) => {
    deduplicatedReportError(error, instance, info)
    if (shouldCallOriginal) {
      original?.(error, instance, info)
    }
  }

  nuxtApp.hook('app:error', (err) => {
    deduplicatedReportError(err, null, '')
  })
}

// https://github.com/nuxt/nuxt/blob/83aa474239388738b611e2b2fd9151936a041a93/packages/nuxt/src/app/entry.ts#L62-L74
// Follows what Nuxt does internally to determine if the error handler is the default one.
function isNuxtDefaultErrorHandler(errorHandler: App['config']['errorHandler']) {
  return !!errorHandler && '__nuxt_default' in errorHandler && errorHandler.__nuxt_default === true
}

function deduplicateByError(func: NuxtErrorReporter) {
  const seen = new WeakSet<object>()
  return (error: unknown, instance: ComponentPublicInstance | null, info: string) => {
    if (error !== null && typeof error === 'object') {
      if (seen.has(error)) {
        return
      }
      seen.add(error)
    }
    func(error, instance, info)
  }
}
