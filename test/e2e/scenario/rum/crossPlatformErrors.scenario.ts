import { expect } from '@playwright/test'
import { createTest } from '../../lib/framework'

createTest('buffer errors with source and Wasm metadata before initialization')
  .withRum()
  .withRumSlim()
  .withRumInit((configuration) => {
    const error = Object.assign(new Error('Load failed'), {
      name: 'StateError',
      stack: 'StateError: Load failed\n  at load (https://example.com/main.dart.wasm:wasm-function[42]:0x10)',
      dd_fingerprint: 'load-failure',
    })
    window.DD_RUM!.addError(
      error,
      { screen: 'checkout' },
      {
        source: 'source',
        sourceType: 'browser+wasm',
        wasmModules: [{ url: 'https://example.com/main.dart.wasm', buildId: '', debugInfoType: 'sourcemap' }],
      }
    )
    window.DD_RUM!.init(configuration)
  })
  .run(async ({ intakeRegistry, flushEvents }) => {
    await flushEvents()
    expect(intakeRegistry.rumErrorEvents).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents[0]).toMatchObject({
      error: {
        message: 'Load failed',
        type: 'StateError',
        stack: 'StateError: Load failed\n  at load @ https://example.com/main.dart.wasm:wasm-function[42]:0x10',
        source: 'source',
        source_type: 'browser+wasm',
        wasm_modules: [{ url: 'https://example.com/main.dart.wasm', build_id: '', debug_info_type: 'sourcemap' }],
        fingerprint: 'load-failure',
        handling: 'handled',
      },
      context: { screen: 'checkout' },
    })
  })

createTest('apply beforeSend to errors with source options')
  .withRum()
  .withRumSlim()
  .withRumInit((configuration) => {
    configuration.beforeSend = (event) => event.type !== 'error' || event.error.message !== 'discard me'
    window.DD_RUM!.init(configuration)
  })
  .run(async ({ page, intakeRegistry, flushEvents }) => {
    await page.evaluate(() => {
      window.DD_RUM!.addError(new Error('discard me'), undefined, { source: 'source' })
      window.DD_RUM!.addError(new Error('Dart failure'), undefined, { source: 'source' })
    })
    await flushEvents()
    expect(intakeRegistry.rumErrorEvents).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents[0].error).toMatchObject({
      message: 'Dart failure',
      source: 'source',
      source_type: 'browser',
    })
  })
