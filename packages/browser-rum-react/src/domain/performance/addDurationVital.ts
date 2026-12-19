import type { RumPublicApi } from '@datadog/browser-rum-core'
import { addReactInitItemWhenReady } from '../reactPlugin'

export const addDurationVital: RumPublicApi['addDurationVital'] = (name, options) => {
  addReactInitItemWhenReady({ type: 'durationVital', args: [name, options] })
}
