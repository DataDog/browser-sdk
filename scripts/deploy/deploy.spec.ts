import assert from 'node:assert/strict'
import { beforeEach, before, describe, it, mock } from 'node:test'
import path from 'node:path'
import type { CommandDetail } from './lib/testHelpers.ts'
import {
  mockModule,
  mockCommandImplementation,
  normalizeCommands,
  FAKE_AWS_ENV_CREDENTIALS,
  FAKE_CHUNK_HASH,
} from './lib/testHelpers.ts'

interface PullRequest {
  ['number']: number
}

describe('deploy', () => {
  const commandMock = mock.fn()
  const fetchPRMock = mock.fn<() => Promise<PullRequest>>()
  let deploy: (env: string, version: string, uploadPathTypes: string[]) => Promise<void>
  const env = FAKE_AWS_ENV_CREDENTIALS

  let commands: CommandDetail[]

  function getS3Commands(): CommandDetail[] {
    return normalizeCommands(commands.filter(({ command }) => command.includes('aws s3 cp')))
  }

  function getCloudfrontCommands(): CommandDetail[] {
    return normalizeCommands(commands.filter(({ command }) => command.includes('aws cloudfront create-invalidation')))
  }

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/command.ts'), { command: commandMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/gitUtils.ts'), { fetchPR: fetchPRMock })

    // This MUST be a dynamic import because that is the only way to ensure the
    // import starts after the mock has been set up.
    ;({ main: deploy } = await import('./deploy.ts'))
  })

  beforeEach(() => {
    commands = mockCommandImplementation(commandMock)
  })

  it('should deploy root packages', async () => {
    await deploy('prod', 'v6', ['root'])

    assert.deepEqual(getS3Commands(), [
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-debugger/bundle/datadog-debugger.js s3://browser-agent-artifacts-prod/datadog-debugger-v6.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-early-collection/bundle/datadog-early-collection.js s3://browser-agent-artifacts-prod/datadog-early-collection-v6.js',
        env,
      },
      {
        // Logs bundle
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-logs/bundle/datadog-logs.js s3://browser-agent-artifacts-prod/datadog-logs-v6.js',
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-prod/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-prod/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum-shopify/bundle/datadog-rum-shopify.js s3://browser-agent-artifacts-prod/datadog-rum-shopify-v6.js',
        env,
      },
      // RUM slim bundle
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum-slim/bundle/datadog-rum-slim.js s3://browser-agent-artifacts-prod/datadog-rum-slim-v6.js',
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        // Profiler chunk
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-prod/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        // RUM chunks: We don't suffix chunk names as they are referenced by the main bundle. Renaming them would require updates via Webpack, adding unnecessary complexity for minimal value.
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-prod/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      // RUM bundle
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/datadog-rum-salesforce-v6.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js s3://browser-agent-artifacts-prod/datadog-rum-worker-profiling-worker-v6.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling.js s3://browser-agent-artifacts-prod/datadog-rum-worker-profiling-v6.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/datadog-rum.js s3://browser-agent-artifacts-prod/datadog-rum-v6.js',
        env,
      },
    ])

    assert.deepEqual(getCloudfrontCommands(), [
      {
        command: `aws cloudfront create-invalidation --distribution-id EGB08BYCT1DD9 --paths /chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js,/datadog-debugger-v6.js,/datadog-early-collection-v6.js,/datadog-logs-v6.js,/datadog-rum-salesforce-v6.js,/datadog-rum-shopify-v6.js,/datadog-rum-slim-v6.js,/datadog-rum-v6.js,/datadog-rum-worker-profiling-v6.js,/datadog-rum-worker-profiling-worker-v6.js`,
        env,
      },
    ])
  })

  it('should deploy datacenter packages', async () => {
    await deploy('prod', 'v6', ['us1'])

    assert.deepEqual(getS3Commands(), [
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-debugger/bundle/datadog-debugger.js s3://browser-agent-artifacts-prod/us1/v6/datadog-debugger.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-early-collection/bundle/datadog-early-collection.js s3://browser-agent-artifacts-prod/us1/v6/datadog-early-collection.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-logs/bundle/datadog-logs.js s3://browser-agent-artifacts-prod/us1/v6/datadog-logs.js',
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-prod/us1/v6/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-prod/us1/v6/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum-shopify/bundle/datadog-rum-shopify.js s3://browser-agent-artifacts-prod/us1/v6/datadog-rum-shopify.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum-slim/bundle/datadog-rum-slim.js s3://browser-agent-artifacts-prod/us1/v6/datadog-rum-slim.js',
        env,
      },
      // RUM Profiler Chunk
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/us1/v6/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-prod/us1/v6/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/us1/v6/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-prod/us1/v6/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/us1/v6/datadog-rum-salesforce.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js s3://browser-agent-artifacts-prod/us1/v6/datadog-rum-worker-profiling-worker.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling.js s3://browser-agent-artifacts-prod/us1/v6/datadog-rum-worker-profiling.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=14400, s-maxage=60 packages/browser-rum/bundle/datadog-rum.js s3://browser-agent-artifacts-prod/us1/v6/datadog-rum.js',
        env,
      },
    ])
    assert.deepEqual(getCloudfrontCommands(), [
      {
        command: `aws cloudfront create-invalidation --distribution-id EGB08BYCT1DD9 --paths /us1/v6/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/us1/v6/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/us1/v6/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js,/us1/v6/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/us1/v6/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/us1/v6/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js,/us1/v6/datadog-debugger.js,/us1/v6/datadog-early-collection.js,/us1/v6/datadog-logs.js,/us1/v6/datadog-rum-salesforce.js,/us1/v6/datadog-rum-shopify.js,/us1/v6/datadog-rum-slim.js,/us1/v6/datadog-rum-worker-profiling-worker.js,/us1/v6/datadog-rum-worker-profiling.js,/us1/v6/datadog-rum.js`,
        env,
      },
    ])
  })

  it('should deploy staging packages', async () => {
    await deploy('staging', 'staging', ['root'])

    assert.deepEqual(getS3Commands(), [
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-debugger/bundle/datadog-debugger.js s3://browser-agent-artifacts-staging/datadog-debugger-staging.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-early-collection/bundle/datadog-early-collection.js s3://browser-agent-artifacts-staging/datadog-early-collection-staging.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-logs/bundle/datadog-logs.js s3://browser-agent-artifacts-staging/datadog-logs-staging.js',
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-staging/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-staging/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/datadog-rum-shopify.js s3://browser-agent-artifacts-staging/datadog-rum-shopify-staging.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-slim/bundle/datadog-rum-slim.js s3://browser-agent-artifacts-staging/datadog-rum-slim-staging.js',
        env,
      },
      // RUM Profiler Chunk
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-staging/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-staging/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-staging/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-staging/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-salesforce.js s3://browser-agent-artifacts-staging/datadog-rum-salesforce-staging.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js s3://browser-agent-artifacts-staging/datadog-rum-worker-profiling-worker-staging.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling.js s3://browser-agent-artifacts-staging/datadog-rum-worker-profiling-staging.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum.js s3://browser-agent-artifacts-staging/datadog-rum-staging.js',
        env,
      },
    ])

    assert.deepEqual(getCloudfrontCommands(), [
      {
        command: `aws cloudfront create-invalidation --distribution-id E2FP11ZSCFD3EU --paths /chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js,/datadog-debugger-staging.js,/datadog-early-collection-staging.js,/datadog-logs-staging.js,/datadog-rum-salesforce-staging.js,/datadog-rum-shopify-staging.js,/datadog-rum-slim-staging.js,/datadog-rum-staging.js,/datadog-rum-worker-profiling-staging.js,/datadog-rum-worker-profiling-worker-staging.js`,
        env,
      },
    ])
  })

  it('should deploy canary packages', async () => {
    await deploy('prod', 'canary', ['root'])

    assert.deepEqual(getS3Commands(), [
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-debugger/bundle/datadog-debugger.js s3://browser-agent-artifacts-prod/datadog-debugger-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-early-collection/bundle/datadog-early-collection.js s3://browser-agent-artifacts-prod/datadog-early-collection-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-logs/bundle/datadog-logs.js s3://browser-agent-artifacts-prod/datadog-logs-canary.js',
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-prod/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-prod/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/datadog-rum-shopify.js s3://browser-agent-artifacts-prod/datadog-rum-shopify-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-slim/bundle/datadog-rum-slim.js s3://browser-agent-artifacts-prod/datadog-rum-slim-canary.js',
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-prod/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-prod/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/datadog-rum-salesforce-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js s3://browser-agent-artifacts-prod/datadog-rum-worker-profiling-worker-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling.js s3://browser-agent-artifacts-prod/datadog-rum-worker-profiling-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum.js s3://browser-agent-artifacts-prod/datadog-rum-canary.js',
        env,
      },
    ])

    assert.deepEqual(getCloudfrontCommands(), [
      {
        command: `aws cloudfront create-invalidation --distribution-id EGB08BYCT1DD9 --paths /chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js,/datadog-debugger-canary.js,/datadog-early-collection-canary.js,/datadog-logs-canary.js,/datadog-rum-canary.js,/datadog-rum-salesforce-canary.js,/datadog-rum-shopify-canary.js,/datadog-rum-slim-canary.js,/datadog-rum-worker-profiling-canary.js,/datadog-rum-worker-profiling-worker-canary.js`,
        env,
      },
    ])
  })

  it('should deploy next major canary packages', async () => {
    await deploy('prod', 'v7-canary', ['root'])

    assert.deepEqual(getS3Commands(), [
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-debugger/bundle/datadog-debugger.js s3://browser-agent-artifacts-prod/datadog-debugger-v7-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-early-collection/bundle/datadog-early-collection.js s3://browser-agent-artifacts-prod/datadog-early-collection-v7-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-logs/bundle/datadog-logs.js s3://browser-agent-artifacts-prod/datadog-logs-v7-canary.js',
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-prod/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-prod/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/datadog-rum-shopify.js s3://browser-agent-artifacts-prod/datadog-rum-shopify-v7-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-slim/bundle/datadog-rum-slim.js s3://browser-agent-artifacts-prod/datadog-rum-slim-v7-canary.js',
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-prod/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-prod/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-salesforce.js s3://browser-agent-artifacts-prod/datadog-rum-salesforce-v7-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js s3://browser-agent-artifacts-prod/datadog-rum-worker-profiling-worker-v7-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling.js s3://browser-agent-artifacts-prod/datadog-rum-worker-profiling-v7-canary.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum.js s3://browser-agent-artifacts-prod/datadog-rum-v7-canary.js',
        env,
      },
    ])

    assert.deepEqual(getCloudfrontCommands(), [
      {
        command: `aws cloudfront create-invalidation --distribution-id EGB08BYCT1DD9 --paths /chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js,/datadog-debugger-v7-canary.js,/datadog-early-collection-v7-canary.js,/datadog-logs-v7-canary.js,/datadog-rum-salesforce-v7-canary.js,/datadog-rum-shopify-v7-canary.js,/datadog-rum-slim-v7-canary.js,/datadog-rum-v7-canary.js,/datadog-rum-worker-profiling-v7-canary.js,/datadog-rum-worker-profiling-worker-v7-canary.js`,
        env,
      },
    ])
  })

  it('should deploy PR packages', async () => {
    // mock the PR number fetch
    fetchPRMock.mock.mockImplementation(() => Promise.resolve({ ['number']: 123 }))

    await deploy('staging', 'pull-request', ['pull-request'])

    assert.deepEqual(getS3Commands(), [
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-debugger/bundle/datadog-debugger.js s3://browser-agent-artifacts-staging/pull-request/123/datadog-debugger.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-early-collection/bundle/datadog-early-collection.js s3://browser-agent-artifacts-staging/pull-request/123/datadog-early-collection.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-logs/bundle/datadog-logs.js s3://browser-agent-artifacts-staging/pull-request/123/datadog-logs.js',
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-staging/pull-request/123/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js s3://browser-agent-artifacts-staging/pull-request/123/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-shopify/bundle/datadog-rum-shopify.js s3://browser-agent-artifacts-staging/pull-request/123/datadog-rum-shopify.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum-slim/bundle/datadog-rum-slim.js s3://browser-agent-artifacts-staging/pull-request/123/datadog-rum-slim.js',
        env,
      },
      // RUM Profiler Chunk
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-staging/pull-request/123/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-staging/pull-request/123/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js s3://browser-agent-artifacts-staging/pull-request/123/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js`,
        env,
      },
      {
        command: `aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js s3://browser-agent-artifacts-staging/pull-request/123/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js`,
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-salesforce.js s3://browser-agent-artifacts-staging/pull-request/123/datadog-rum-salesforce.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js s3://browser-agent-artifacts-staging/pull-request/123/datadog-rum-worker-profiling-worker.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum-worker-profiling.js s3://browser-agent-artifacts-staging/pull-request/123/datadog-rum-worker-profiling.js',
        env,
      },
      {
        command:
          'aws s3 cp --cache-control max-age=900, s-maxage=60 packages/browser-rum/bundle/datadog-rum.js s3://browser-agent-artifacts-staging/pull-request/123/datadog-rum.js',
        env,
      },
    ])

    assert.deepEqual(getCloudfrontCommands(), [
      {
        command: `aws cloudfront create-invalidation --distribution-id E2FP11ZSCFD3EU --paths /pull-request/123/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/pull-request/123/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/pull-request/123/chunks/datadogProfiler-${FAKE_CHUNK_HASH}-datadog-rum.js,/pull-request/123/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-salesforce.js,/pull-request/123/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum-shopify.js,/pull-request/123/chunks/datadogRecorder-${FAKE_CHUNK_HASH}-datadog-rum.js,/pull-request/123/datadog-debugger.js,/pull-request/123/datadog-early-collection.js,/pull-request/123/datadog-logs.js,/pull-request/123/datadog-rum-salesforce.js,/pull-request/123/datadog-rum-shopify.js,/pull-request/123/datadog-rum-slim.js,/pull-request/123/datadog-rum-worker-profiling-worker.js,/pull-request/123/datadog-rum-worker-profiling.js,/pull-request/123/datadog-rum.js`,
        env,
      },
    ])
  })
})
