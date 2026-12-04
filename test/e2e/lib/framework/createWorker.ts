import type { RumInitConfiguration } from '@datadog/browser-rum-core'
import type { LogsInitConfiguration } from '@datadog/browser-logs'
import { DEFAULT_LOGS_CONFIGURATION, DEFAULT_RUM_CONFIGURATION } from '../helpers/configuration'

interface WorkerOptions {
  importScripts?: boolean
  // Run as a dedicated Web Worker (`new Worker()`) instead of a Service Worker
  dedicated?: boolean
  // Load the `@datadog/browser-rum/worker-profiling/worker` bundle and call `startWorkerProfiling()`
  // at the top of the generated worker script. Only supported for dedicated Web Workers.
  profiling?: boolean | { documentPolicy?: boolean }
}

export function createWorker(options: WorkerOptions = {}) {
  return new Worker(options)
}

export class Worker {
  public importScripts: boolean
  public dedicated: boolean
  public profiling: boolean
  public profilingDocumentPolicy: boolean
  public rumSdk: string | undefined
  public rumConfiguration: RumInitConfiguration | undefined
  public logsConfiguration: LogsInitConfiguration | undefined

  constructor({ importScripts = false, dedicated = false, profiling = false }: WorkerOptions = {}) {
    this.importScripts = importScripts
    this.dedicated = dedicated
    this.profiling = Boolean(profiling)
    this.profilingDocumentPolicy = typeof profiling === 'object' ? (profiling.documentPolicy ?? true) : true
  }

  public rumInit: (initConfiguration: RumInitConfiguration) => void = (configuration) => {
    self.DD_RUM!.init(configuration)
  }

  // `sdk` selects the bundle loaded in the worker: `/datadog-<sdk>.js`
  withRum(rumInitConfiguration: Partial<RumInitConfiguration> = {}, { sdk }: { sdk?: string } = {}) {
    this.rumSdk = sdk
    this.rumConfiguration = { ...DEFAULT_RUM_CONFIGURATION, ...rumInitConfiguration }
    return this
  }

  // Like `createTest().withRumInit()`: the function is inlined in the worker and calls `DD_RUM.init()` itself
  withRumInit(rumInit: (initConfiguration: RumInitConfiguration) => void) {
    this.rumInit = rumInit
    return this
  }

  withLogs(logsInitConfiguration: Partial<LogsInitConfiguration> = {}) {
    this.logsConfiguration = { ...DEFAULT_LOGS_CONFIGURATION, ...logsInitConfiguration }
    return this
  }
}
