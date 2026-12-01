import type { ElementDescription } from '@datadog/browser-rum-core'
import { getComponentPath } from './componentPath'

// Wire format of a target's component path: `c` component IDs root first, `h` host suffix,
// `x` set when the path was truncated. The backend resolves IDs against the build's catalogue.
export interface ReactTargetDescription {
  c: string[]
  h?: string
  x?: true
}

export function describeReactElement(element: Element): ElementDescription | undefined {
  const path = getComponentPath(element)
  if (!path) {
    return
  }
  const description: ReactTargetDescription = { c: path.ids }
  if (path.host) {
    description.h = path.host
  }
  if (path.truncated) {
    description.x = true
  }
  return { react: description }
}

export function getReactTargetDescription(description: ElementDescription | undefined) {
  return description?.react as ReactTargetDescription | undefined
}
