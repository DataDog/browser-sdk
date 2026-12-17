import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  getChunkCopiesWithSizeDifference,
  getPackageName,
  getRedundantBundleNameBaseName,
  isReportedBundleName,
} from './computeBundleSize.ts'

describe('getPackageName', () => {
  const cases: Array<[file: string, expected: string]> = [
    ['datadog-rum.js', 'rum'],
    ['datadog-logs.js', 'logs'],
    ['datadog-rum-slim.js', 'rum_slim'],
    ['worker.js', 'worker'],
    ['datadog-rum-salesforce.js', 'rum_salesforce'],
    ['chunks/datadogProfiler-3cbd6ffef10ac40eb2cd-datadog-rum.js', 'rum_profiler'],
    ['chunks/datadogRecorder-531f1c41bdc9a22e4845-datadog-rum.js', 'rum_recorder'],
    ['chunks/datadogProfiler-3cbd6ffef10ac40eb2cd-datadog-rum-salesforce.js', 'rum_salesforce_profiler'],
    ['chunks/datadogRecorder-4ace47c1ea1f698b8e26-datadog-rum-shopify.js', 'rum_shopify_recorder'],
  ]

  for (const [file, expected] of cases) {
    it(`should return ${expected} for ${file}`, () => {
      assert.equal(getPackageName(file), expected)
    })
  }
})

describe('isReportedBundleName', () => {
  it('should report the main bundles and the RUM Profiler and Recorder chunks only', () => {
    const expectations: Array<[name: string, reported: boolean]> = [
      ['rum', true],
      ['rum_salesforce', true],
      ['rum_shopify', true],
      ['rum_profiler', true],
      ['rum_recorder', true],
      ['logs', true],
      ['worker', true],
      ['rum_salesforce_profiler', false],
      ['rum_salesforce_recorder', false],
      ['rum_shopify_profiler', false],
      ['rum_shopify_recorder', false],
    ]
    for (const [name, reported] of expectations) {
      assert.equal(isReportedBundleName(name), reported, `${name} should ${reported ? '' : 'not '}be reported`)
    }
  })
})

describe('getRedundantBundleNameBaseName', () => {
  it('should return the RUM chunk of each chunk copy, and no base name for other bundles', () => {
    const expectations: Array<[name: string, baseName: string | undefined]> = [
      ['rum_salesforce_profiler', 'rum_profiler'],
      ['rum_salesforce_recorder', 'rum_recorder'],
      ['rum_shopify_profiler', 'rum_profiler'],
      ['rum_shopify_recorder', 'rum_recorder'],
      ['rum', undefined],
      ['rum_profiler', undefined],
      ['logs', undefined],
    ]
    for (const [name, baseName] of expectations) {
      assert.equal(getRedundantBundleNameBaseName(name), baseName)
    }
  })
})

describe('getChunkCopiesWithSizeDifference', () => {
  it('should not return chunk copies with the same size as the RUM chunk', () => {
    const bundleSizes = [
      { name: 'rum_profiler', value: 8002 },
      { name: 'rum_recorder', value: 33592 },
      { name: 'rum_salesforce_profiler', value: 8002 },
      { name: 'rum_salesforce_recorder', value: 33592 },
      // 1 byte of build metadata is still a copy.
      { name: 'rum_shopify_profiler', value: 8001 },
      { name: 'rum_shopify_recorder', value: 33592 },
    ]

    assert.deepEqual(getChunkCopiesWithSizeDifference(bundleSizes), [])
  })

  it('should return chunk copies with a size that differs by more than 1% from the RUM chunk', () => {
    const bundleSizes = [
      { name: 'rum_profiler', value: 8002 },
      { name: 'rum_recorder', value: 33592 },
      { name: 'rum_shopify_profiler', value: 8001 },
      { name: 'rum_shopify_recorder', value: 4968 },
    ]

    assert.deepEqual(getChunkCopiesWithSizeDifference(bundleSizes), [
      { chunkCopy: { name: 'rum_shopify_recorder', value: 4968 }, rumChunk: { name: 'rum_recorder', value: 33592 } },
    ])
  })
})
