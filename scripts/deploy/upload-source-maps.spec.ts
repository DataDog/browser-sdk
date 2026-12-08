import assert from 'node:assert/strict'
import path from 'node:path'
import { beforeEach, before, describe, it, mock, afterEach } from 'node:test'
import { mockModule, mockCommandImplementation, replaceChunkHashes, mockFetchHandlingError } from './lib/testHelpers.ts'

const ORG2_API_KEY = 'ORG2_API_KEY'
const ENV_ORG2_PROD = {
  DATADOG_API_KEY: ORG2_API_KEY,
  DATADOG_SITE: 'datadoghq.com',
}

interface CommandDetail {
  command: string
  env?: Record<string, string>
}

describe('upload-source-maps', () => {
  const commandMock = mock.fn()
  const fetchHandlingErrorMock = mock.fn()
  let commands: CommandDetail[]

  let uploadSourceMaps: (version: string, uploadPathTypes: string[]) => Promise<void>

  function getSourceMapCommands(): CommandDetail[] {
    return commands.filter(({ command }) => command.includes('datadog-ci sourcemaps'))
  }

  function getOrg2SourceMapCommands(): CommandDetail[] {
    return commands.filter(
      ({ command, env }) => command.includes('datadog-ci sourcemaps') && env?.DATADOG_API_KEY === ORG2_API_KEY
    )
  }

  function getFileRenamingCommands(): CommandDetail[] {
    return commands.filter(({ command }) => command.includes('mv')).map(replaceChunkHashes)
  }

  before(async () => {
    mockFetchHandlingError(fetchHandlingErrorMock)
    await mockModule(path.resolve(import.meta.dirname, '../lib/command.ts'), { command: commandMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/executionUtils.ts'), {
      fetchHandlingError: fetchHandlingErrorMock,
    })
    await mockModule(path.resolve(import.meta.dirname, '../lib/secrets.ts'), {
      getOrg2ApiKey: () => ORG2_API_KEY,
    })

    // These MUST be dynamic imports because that is the only way to ensure the
    // import starts after the mock has been set up.
    const uploadModule = await import('./upload-source-maps.ts')
    uploadSourceMaps = uploadModule.main
  })

  beforeEach(() => {
    commands = mockCommandImplementation(commandMock)
  })

  afterEach(() => {
    mock.restoreAll()
  })

  it('should upload root packages source maps', async () => {
    await uploadSourceMaps('v6', ['root'])

    // rename the files with the version suffix
    assert.deepEqual(getFileRenamingCommands(), [
      {
        command: 'mv packages/browser-logs/bundle/datadog-logs.js packages/browser-logs/bundle/datadog-logs-v6.js',
      },
      {
        command:
          'mv packages/browser-logs/bundle/datadog-logs.js.map packages/browser-logs/bundle/datadog-logs-v6.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-salesforce.js packages/browser-rum/bundle/datadog-rum-salesforce-v6.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-salesforce.js.map packages/browser-rum/bundle/datadog-rum-salesforce-v6.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js packages/browser-rum/bundle/datadog-rum-worker-profiling-worker-v6.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js.map packages/browser-rum/bundle/datadog-rum-worker-profiling-worker-v6.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling.js packages/browser-rum/bundle/datadog-rum-worker-profiling-v6.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling.js.map packages/browser-rum/bundle/datadog-rum-worker-profiling-v6.js.map',
      },
      {
        command: 'mv packages/browser-rum/bundle/datadog-rum.js packages/browser-rum/bundle/datadog-rum-v6.js',
      },
      {
        command: 'mv packages/browser-rum/bundle/datadog-rum.js.map packages/browser-rum/bundle/datadog-rum-v6.js.map',
      },
      {
        command:
          'mv packages/browser-rum-slim/bundle/datadog-rum-slim.js packages/browser-rum-slim/bundle/datadog-rum-slim-v6.js',
      },
      {
        command:
          'mv packages/browser-rum-slim/bundle/datadog-rum-slim.js.map packages/browser-rum-slim/bundle/datadog-rum-slim-v6.js.map',
      },
      {
        command:
          'mv packages/browser-debugger/bundle/datadog-debugger.js packages/browser-debugger/bundle/datadog-debugger-v6.js',
      },
      {
        command:
          'mv packages/browser-debugger/bundle/datadog-debugger.js.map packages/browser-debugger/bundle/datadog-debugger-v6.js.map',
      },
      {
        command:
          'mv packages/browser-rum-shopify/bundle/datadog-rum-shopify.js packages/browser-rum-shopify/bundle/datadog-rum-shopify-v6.js',
      },
      {
        command:
          'mv packages/browser-rum-shopify/bundle/datadog-rum-shopify.js.map packages/browser-rum-shopify/bundle/datadog-rum-shopify-v6.js.map',
      },
      {
        command:
          'mv packages/browser-early-collection/bundle/datadog-early-collection.js packages/browser-early-collection/bundle/datadog-early-collection-v6.js',
      },
      {
        command:
          'mv packages/browser-early-collection/bundle/datadog-early-collection.js.map packages/browser-early-collection/bundle/datadog-early-collection-v6.js.map',
      },
    ])

    // upload the source maps only to org2
    assert.deepEqual(getSourceMapCommands(), getOrg2SourceMapCommands())
    assert.deepEqual(getOrg2SourceMapCommands(), [
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
    ])
  })

  it('should upload datacenter packages source maps', async () => {
    await uploadSourceMaps('v6', ['us1'])

    // upload the source maps only to org2
    assert.deepEqual(getSourceMapCommands(), getOrg2SourceMapCommands())
    assert.deepEqual(getOrg2SourceMapCommands(), [
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix /us1/v6 --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net/us1/v6 --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix /us1/v6 --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net/us1/v6 --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix /us1/v6 --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net/us1/v6 --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix /us1/v6 --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net/us1/v6 --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix /us1/v6 --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net/us1/v6 --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix /us1/v6 --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net/us1/v6 --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
    ])
  })

  it('should upload staging packages source maps', async () => {
    await uploadSourceMaps('staging', ['root'])

    // rename the files with the version suffix
    assert.deepEqual(getFileRenamingCommands(), [
      {
        command: 'mv packages/browser-logs/bundle/datadog-logs.js packages/browser-logs/bundle/datadog-logs-staging.js',
      },
      {
        command:
          'mv packages/browser-logs/bundle/datadog-logs.js.map packages/browser-logs/bundle/datadog-logs-staging.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-salesforce.js packages/browser-rum/bundle/datadog-rum-salesforce-staging.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-salesforce.js.map packages/browser-rum/bundle/datadog-rum-salesforce-staging.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js packages/browser-rum/bundle/datadog-rum-worker-profiling-worker-staging.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js.map packages/browser-rum/bundle/datadog-rum-worker-profiling-worker-staging.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling.js packages/browser-rum/bundle/datadog-rum-worker-profiling-staging.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling.js.map packages/browser-rum/bundle/datadog-rum-worker-profiling-staging.js.map',
      },
      {
        command: 'mv packages/browser-rum/bundle/datadog-rum.js packages/browser-rum/bundle/datadog-rum-staging.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum.js.map packages/browser-rum/bundle/datadog-rum-staging.js.map',
      },
      {
        command:
          'mv packages/browser-rum-slim/bundle/datadog-rum-slim.js packages/browser-rum-slim/bundle/datadog-rum-slim-staging.js',
      },
      {
        command:
          'mv packages/browser-rum-slim/bundle/datadog-rum-slim.js.map packages/browser-rum-slim/bundle/datadog-rum-slim-staging.js.map',
      },
      {
        command:
          'mv packages/browser-debugger/bundle/datadog-debugger.js packages/browser-debugger/bundle/datadog-debugger-staging.js',
      },
      {
        command:
          'mv packages/browser-debugger/bundle/datadog-debugger.js.map packages/browser-debugger/bundle/datadog-debugger-staging.js.map',
      },
      {
        command:
          'mv packages/browser-rum-shopify/bundle/datadog-rum-shopify.js packages/browser-rum-shopify/bundle/datadog-rum-shopify-staging.js',
      },
      {
        command:
          'mv packages/browser-rum-shopify/bundle/datadog-rum-shopify.js.map packages/browser-rum-shopify/bundle/datadog-rum-shopify-staging.js.map',
      },
      {
        command:
          'mv packages/browser-early-collection/bundle/datadog-early-collection.js packages/browser-early-collection/bundle/datadog-early-collection-staging.js',
      },
      {
        command:
          'mv packages/browser-early-collection/bundle/datadog-early-collection.js.map packages/browser-early-collection/bundle/datadog-early-collection-staging.js.map',
      },
    ])

    // upload the source maps only to org2
    assert.deepEqual(getSourceMapCommands(), getOrg2SourceMapCommands())
    assert.deepEqual(getOrg2SourceMapCommands(), [
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
    ])
  })

  it('should upload canary packages source maps', async () => {
    await uploadSourceMaps('canary', ['root'])

    // rename the files with the version suffix
    assert.deepEqual(getFileRenamingCommands(), [
      {
        command: 'mv packages/browser-logs/bundle/datadog-logs.js packages/browser-logs/bundle/datadog-logs-canary.js',
      },
      {
        command:
          'mv packages/browser-logs/bundle/datadog-logs.js.map packages/browser-logs/bundle/datadog-logs-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-salesforce.js packages/browser-rum/bundle/datadog-rum-salesforce-canary.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-salesforce.js.map packages/browser-rum/bundle/datadog-rum-salesforce-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js packages/browser-rum/bundle/datadog-rum-worker-profiling-worker-canary.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js.map packages/browser-rum/bundle/datadog-rum-worker-profiling-worker-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling.js packages/browser-rum/bundle/datadog-rum-worker-profiling-canary.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling.js.map packages/browser-rum/bundle/datadog-rum-worker-profiling-canary.js.map',
      },
      {
        command: 'mv packages/browser-rum/bundle/datadog-rum.js packages/browser-rum/bundle/datadog-rum-canary.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum.js.map packages/browser-rum/bundle/datadog-rum-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum-slim/bundle/datadog-rum-slim.js packages/browser-rum-slim/bundle/datadog-rum-slim-canary.js',
      },
      {
        command:
          'mv packages/browser-rum-slim/bundle/datadog-rum-slim.js.map packages/browser-rum-slim/bundle/datadog-rum-slim-canary.js.map',
      },
      {
        command:
          'mv packages/browser-debugger/bundle/datadog-debugger.js packages/browser-debugger/bundle/datadog-debugger-canary.js',
      },
      {
        command:
          'mv packages/browser-debugger/bundle/datadog-debugger.js.map packages/browser-debugger/bundle/datadog-debugger-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum-shopify/bundle/datadog-rum-shopify.js packages/browser-rum-shopify/bundle/datadog-rum-shopify-canary.js',
      },
      {
        command:
          'mv packages/browser-rum-shopify/bundle/datadog-rum-shopify.js.map packages/browser-rum-shopify/bundle/datadog-rum-shopify-canary.js.map',
      },
      {
        command:
          'mv packages/browser-early-collection/bundle/datadog-early-collection.js packages/browser-early-collection/bundle/datadog-early-collection-canary.js',
      },
      {
        command:
          'mv packages/browser-early-collection/bundle/datadog-early-collection.js.map packages/browser-early-collection/bundle/datadog-early-collection-canary.js.map',
      },
    ])

    // upload the source maps only to org2
    assert.deepEqual(getSourceMapCommands(), getOrg2SourceMapCommands())
    assert.deepEqual(getOrg2SourceMapCommands(), [
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
    ])
  })

  it('should upload versioned canary packages source maps (e.g. v7-canary)', async () => {
    await uploadSourceMaps('v7-canary', ['root'])

    // rename the files with the version suffix
    assert.deepEqual(getFileRenamingCommands(), [
      {
        command:
          'mv packages/browser-logs/bundle/datadog-logs.js packages/browser-logs/bundle/datadog-logs-v7-canary.js',
      },
      {
        command:
          'mv packages/browser-logs/bundle/datadog-logs.js.map packages/browser-logs/bundle/datadog-logs-v7-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-salesforce.js packages/browser-rum/bundle/datadog-rum-salesforce-v7-canary.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-salesforce.js.map packages/browser-rum/bundle/datadog-rum-salesforce-v7-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js packages/browser-rum/bundle/datadog-rum-worker-profiling-worker-v7-canary.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling-worker.js.map packages/browser-rum/bundle/datadog-rum-worker-profiling-worker-v7-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling.js packages/browser-rum/bundle/datadog-rum-worker-profiling-v7-canary.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum-worker-profiling.js.map packages/browser-rum/bundle/datadog-rum-worker-profiling-v7-canary.js.map',
      },
      {
        command: 'mv packages/browser-rum/bundle/datadog-rum.js packages/browser-rum/bundle/datadog-rum-v7-canary.js',
      },
      {
        command:
          'mv packages/browser-rum/bundle/datadog-rum.js.map packages/browser-rum/bundle/datadog-rum-v7-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum-slim/bundle/datadog-rum-slim.js packages/browser-rum-slim/bundle/datadog-rum-slim-v7-canary.js',
      },
      {
        command:
          'mv packages/browser-rum-slim/bundle/datadog-rum-slim.js.map packages/browser-rum-slim/bundle/datadog-rum-slim-v7-canary.js.map',
      },
      {
        command:
          'mv packages/browser-debugger/bundle/datadog-debugger.js packages/browser-debugger/bundle/datadog-debugger-v7-canary.js',
      },
      {
        command:
          'mv packages/browser-debugger/bundle/datadog-debugger.js.map packages/browser-debugger/bundle/datadog-debugger-v7-canary.js.map',
      },
      {
        command:
          'mv packages/browser-rum-shopify/bundle/datadog-rum-shopify.js packages/browser-rum-shopify/bundle/datadog-rum-shopify-v7-canary.js',
      },
      {
        command:
          'mv packages/browser-rum-shopify/bundle/datadog-rum-shopify.js.map packages/browser-rum-shopify/bundle/datadog-rum-shopify-v7-canary.js.map',
      },
      {
        command:
          'mv packages/browser-early-collection/bundle/datadog-early-collection.js packages/browser-early-collection/bundle/datadog-early-collection-v7-canary.js',
      },
      {
        command:
          'mv packages/browser-early-collection/bundle/datadog-early-collection.js.map packages/browser-early-collection/bundle/datadog-early-collection-v7-canary.js.map',
      },
    ])

    // upload the source maps only to org2
    assert.deepEqual(getSourceMapCommands(), getOrg2SourceMapCommands())
    assert.deepEqual(getOrg2SourceMapCommands(), [
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-logs/bundle --service browser-logs-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-logs/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-slim/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum-slim/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-debugger/bundle --service browser-debugger-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-debugger/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-rum-shopify/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-rum-shopify/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix / --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
      {
        command:
          'datadog-ci sourcemaps upload packages/browser-early-collection/bundle --service browser-rum-sdk --release-version dev --minified-path-prefix https://d20xtzwzcl0ceb.cloudfront.net --project-path @datadog/browser-early-collection/ --repository-url https://www.github.com/datadog/browser-sdk',
        env: ENV_ORG2_PROD,
      },
    ])
  })
})
