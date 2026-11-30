import { globalObject } from '@datadog/js-core/util'

/**
 * Build metadata published by the Datadog build plugins' React instrumentation (`rum.react`): the
 * snippet at the top of every chunk registers the build there.
 */
interface ReactBuildGlobalV1 {
  version: 1
  buildId: string | undefined
  builds: string[]
}

export function getReactBuildId(): string | undefined {
  const build = (globalObject as { __DD_REACT__?: ReactBuildGlobalV1 }).__DD_REACT__
  return build?.version === 1 ? build.buildId : undefined
}
