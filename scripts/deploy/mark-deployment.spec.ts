import assert from 'node:assert/strict'
import path from 'node:path'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import type { CommandDetail } from './lib/testHelpers.ts'
import { mockCommandImplementation, mockModule } from './lib/testHelpers.ts'

const ORG2_API_KEY = 'ORG2_API_KEY'
// datadog-ci sends all the `--tags` values in one tag, and the API rejects a tag longer than this
const MAX_TAG_LENGTH = 300

describe('mark-deployment', () => {
  const commandMock = mock.fn()
  const getOrg2ApiKeyMock = mock.fn(() => ORG2_API_KEY)
  let commands: CommandDetail[]
  let main: (...args: string[]) => void

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/command.ts'), { command: commandMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/secrets.ts'), {
      getOrg2ApiKey: getOrg2ApiKeyMock,
    })
    await mockModule(path.resolve(import.meta.dirname, '../lib/buildEnv.ts'), {
      getBuildEnvSdkVersion: () => '7.0.0',
    })
    ;({ main } = await import('./mark-deployment.ts'))
  })

  beforeEach(() => {
    commands = mockCommandImplementation(commandMock)
  })

  afterEach(() => {
    commandMock.mock.resetCalls()
    getOrg2ApiKeyMock.mock.restore()
  })

  it('should mark a canary deployment', () => {
    main('--env', 'canary', '--datacenter', 'root')

    assert.deepEqual(commands, [
      {
        command:
          'datadog-ci deployment mark --no-fail --service browser-rum-sdk --env canary --revision 7.0.0 --tags team:rum-browser --tags datacenter:root',
        env: { DD_API_KEY: ORG2_API_KEY, DD_SITE: 'datadoghq.com', DD_BETA_COMMANDS_ENABLED: '1' },
      },
    ])
  })

  it('should add a tag for each datacenter', () => {
    main('--env', 'prod', '--datacenter', 'ap1', '--datacenter', 'us3')

    assert.equal(
      commands[0].command,
      'datadog-ci deployment mark --no-fail --service browser-rum-sdk --env prod --revision 7.0.0 --tags team:rum-browser --tags datacenter:ap1 --tags datacenter:us3'
    )
  })

  it('should keep the custom tags under the API limit for the largest datacenter group', () => {
    const minorDcs = ['ap1', 'ap2', 'uk1', 'us3', 'us5', 'us7', 'us8']
    main('--env', 'prod', ...minorDcs.flatMap((datacenter) => ['--datacenter', datacenter]))

    const tags = [...commands[0].command.matchAll(/--tags (\S+)/g)].map(([, tag]) => tag)
    assert.ok(`datadog_cd_visibility.custom_tags:${tags.join(',')}`.length <= MAX_TAG_LENGTH)
  })

  it('should not fail when the API key cannot be retrieved', () => {
    getOrg2ApiKeyMock.mock.mockImplementation(() => {
      throw new Error('ssm error')
    })

    assert.doesNotThrow(() => main('--env', 'canary'))
    assert.deepEqual(commands, [])
  })

  it('should require an env', () => {
    assert.throws(() => main(), /--env argument is required/)
    assert.deepEqual(commands, [])
  })
})
