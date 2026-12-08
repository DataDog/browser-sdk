import type { DatadogLogs } from '@datadog/browser-logs'
import type { DatadogDebugger } from '@datadog/browser-debugger'
import type { DatadogRum } from '@datadog/browser-rum'

declare global {
  interface Window {
    DD_LOGS?: DatadogLogs
    DD_RUM?: DatadogRum
    DD_DEBUGGER?: DatadogDebugger
    DD_SOURCE_CODE_CONTEXT?: { [stack: string]: { service: string; version?: string } }
    myWorker?: Worker
    workerBusyDone?: Promise<void>
    workerAckDone?: Promise<void>
    DD_RUM_WORKER_PROFILING?: {
      profileWorker: (worker: Worker, options?: { name?: string }) => unknown
      createWorkerProfilingPort: (options?: { name?: string }) => { port: MessagePort; stop: () => Promise<void> }
      workerProfilingPlugin: () => unknown
    }
  }
}
