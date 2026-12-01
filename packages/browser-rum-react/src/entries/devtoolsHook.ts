import { installReactDevtoolsHook } from '../domain/componentTree'

// eslint-disable-next-line local-rules/disallow-side-effects -- dedicated side-effect entry imported before react-dom
installReactDevtoolsHook()

export { installReactDevtoolsHook }
export type { ReactDevToolsHook } from '../domain/componentTree'
