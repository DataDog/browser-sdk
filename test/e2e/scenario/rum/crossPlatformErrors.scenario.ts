import { expect } from '@playwright/test'
import { createTest } from '../../lib/framework'

createTest('send cross-platform error details without JavaScript stack parsing')
  .withRum()
  .withRumSlim()
  .withRumInit((configuration) => {
    window.DD_RUM!.addErrorWithStacktrace('Load failed', {
      type: 'System.InvalidOperationException',
      stack: 'Game.Client.Load () (at Assets/Client.cs:42)',
      source: 'source',
      fingerprint: 'load-failure',
      context: { level: 'forest' },
    })
    window.DD_RUM!.init(configuration)
  })
  .run(async ({ intakeRegistry, flushEvents }) => {
    await flushEvents()
    expect(intakeRegistry.rumErrorEvents).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents[0]).toMatchObject({
      error: {
        message: 'Load failed',
        type: 'System.InvalidOperationException',
        stack: 'Game.Client.Load () (at Assets/Client.cs:42)',
        source: 'source',
        source_type: 'browser',
        fingerprint: 'load-failure',
        handling: 'handled',
      },
      context: { level: 'forest' },
    })
  })

createTest('apply beforeSend to cross-platform errors and preserve Wasm metadata')
  .withRum()
  .withRumSlim()
  .withRumInit((configuration) => {
    configuration.beforeSend = (event) => event.type !== 'error' || event.error.message !== 'discard me'
    window.DD_RUM!.init(configuration)
  })
  .run(async ({ page, intakeRegistry, flushEvents }) => {
    await page.evaluate(() => {
      window.DD_RUM!.addErrorWithStacktrace('discard me')
      window.DD_RUM!.addErrorWithStacktrace('Dart failure', {
        type: 'StateError',
        stack: '#0 load (package:game/main.dart:42)',
        sourceType: 'browser+wasm',
        wasmModules: [{ url: 'https://example.com/main.wasm', buildId: '123', debugInfoType: 'dwarf' }],
      })
    })
    await flushEvents()
    expect(intakeRegistry.rumErrorEvents).toHaveLength(1)
    expect(intakeRegistry.rumErrorEvents[0].error).toMatchObject({
      message: 'Dart failure',
      stack: '#0 load (package:game/main.dart:42)',
      source_type: 'browser+wasm',
      wasm_modules: [{ url: 'https://example.com/main.wasm', build_id: '123', debug_info_type: 'dwarf' }],
    })
  })
