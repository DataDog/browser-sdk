import { callMonitored } from '@datadog/js-core/monitor'

/**
 * Describes an element for a plugin, for example as the path of the framework components that
 * rendered it. Called synchronously wherever the SDK computes a target selector (clicks, LCP, CLS,
 * INP), while the element is still attached. The result goes to the event's domain context, keyed
 * by the plugin, and the plugin decides what to add to the event.
 *
 * @experimental
 */
export type ElementDescriber = (element: Element) => ElementDescription | undefined

/**
 * Descriptions from every describer, merged. Each describer returns its own top-level key.
 *
 * @experimental
 */
export type ElementDescription = Record<string, unknown>

const describers: ElementDescriber[] = []

export function registerElementDescriber(describer: ElementDescriber) {
  describers.push(describer)
  return {
    unregister: () => {
      const index = describers.indexOf(describer)
      if (index !== -1) {
        describers.splice(index, 1)
      }
    },
  }
}

export function describeElement(element: Element): ElementDescription | undefined {
  let description: ElementDescription | undefined
  for (const describer of describers) {
    const result = callMonitored(() => describer(element))
    if (result) {
      description = { ...description, ...result }
    }
  }
  return description
}

export function resetElementDescribers() {
  describers.length = 0
}
