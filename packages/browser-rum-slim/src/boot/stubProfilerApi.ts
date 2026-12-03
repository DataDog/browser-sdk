import { noop } from '@datadog/js-core/util'
import type { ProfilerApi } from '@datadog/browser-rum-core'

export function makeProfilerApiStub(): ProfilerApi {
  return {
    onRumStart: noop,
    stop: noop,
    profileWorker: (worker) => ({
      stop: () => Promise.resolve(),
      terminate: () => {
        worker.terminate()
        return Promise.resolve()
      },
    }),
    createWorkerProfilingPort: () => {
      const channel = new MessageChannel()
      channel.port1.close()
      return {
        port: channel.port2,
        stop: () => Promise.resolve(),
      }
    },
  }
}
