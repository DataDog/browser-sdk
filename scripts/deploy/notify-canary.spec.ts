import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { browserSdkVersion } from '../lib/browserSdkVersion.ts'
import type { CindyMessage, SendNotificationOptions } from '../lib/cindy.ts'
import { createMockResponse, mockCommandImplementation, mockModule } from './lib/testHelpers.ts'
import type { Cordon, CordonSkip } from './lib/checkCordons.ts'

const LIVE_SHA = 'a'.repeat(40)
const HEAD_SHA = 'b'.repeat(40)
const OTHER_SHA = 'c'.repeat(40)
const CORDON: Cordon = { name: 'prod-freeze', resourceType: 'environment', resourceId: 'prod', description: 'Freeze' }

describe('notify-canary', () => {
  const commandMock = mock.fn()
  const fetchMock = mock.fn((_url: string) =>
    Promise.resolve({ text: () => Promise.resolve(`var a="7.22.0-${LIVE_SHA}"`) } as unknown as Response)
  )
  const sendNotificationMock = mock.fn((_message: CindyMessage, _options: SendNotificationOptions) =>
    Promise.resolve('uuid-1')
  )
  const readCordonSkipMock = mock.fn((): CordonSkip | undefined => undefined)
  let isLiveShaAncestor: boolean
  let main: (action?: string) => Promise<void>
  let previousCwd: string
  let tempDir: string

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/command.ts'), { command: commandMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/fetchUtils.ts'), { fetchHandlingError: fetchMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/cindy.ts'), { sendNotification: sendNotificationMock })
    await mockModule(path.resolve(import.meta.dirname, './lib/checkCordons.ts'), { readCordonSkip: readCordonSkipMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/executionUtils.ts'), {
      printLog: mock.fn(),
      printWarning: mock.fn(),
    })
    ;({ main } = await import('./notify-canary.ts'))
  })

  beforeEach(() => {
    previousCwd = process.cwd()
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'notify-canary-'))
    process.chdir(tempDir)
    isLiveShaAncestor = true
    process.env.CI_COMMIT_SHA = HEAD_SHA
    process.env.CI_JOB_NAME = 'deploy-prod-canary'
    process.env.CI_JOB_URL = 'https://gitlab.example/jobs/1'
    process.env.CI_PIPELINE_URL = 'https://gitlab.example/pipelines/1'
    mockCommandImplementation(commandMock, (command) => {
      if (command.startsWith('git merge-base')) {
        if (!isLiveShaAncestor) {
          throw new Error('not an ancestor')
        }
        return ''
      }
      if (command.includes(`${LIVE_SHA}..HEAD`)) {
        return `${HEAD_SHA}\x1fsecond (#2)\x1fone@datadoghq.com\n${OTHER_SHA}\x1ffirst (#1)\x1ftwo@datadoghq.com\n`
      }
      if (command.startsWith('git log -1')) {
        return `${HEAD_SHA}\x1fsecond (#2)\x1fone@datadoghq.com\n`
      }
      throw new Error(`Unexpected command: ${command}`)
    })
    sendNotificationMock.mock.resetCalls()
    readCordonSkipMock.mock.mockImplementation(() => undefined)
  })

  afterEach(() => {
    process.chdir(previousCwd)
    fs.rmSync(tempDir, { recursive: true, force: true })
    delete process.env.CI_JOB_STATUS
  })

  /** Run the job: save the live commit, then send the result. */
  async function runJob(status: string) {
    await main('save-live-commit')
    assert.equal(sendNotificationMock.mock.callCount(), 0)
    process.env.CI_JOB_STATUS = status
    await main('send')
    const [message, options] = sendNotificationMock.mock.calls[0].arguments
    return { message, options }
  }

  it('should list the commits since the live canary on success, without tagging anybody', async () => {
    const { message, options } = await runJob('success')

    assert.equal(message.title, `🚀 Canary deployed — ${browserSdkVersion}-bbbbbbb`)
    assert.match(message.descriptions[0], /second .*#2.*\n.*first .*#1/)
    assert.deepEqual(options, {
      channels: ['browser-sdk-deploy', 'rum-browser-sdk-ops'],
      type: 'browser-sdk-canary',
      ccUserEmails: undefined,
    })
  })

  for (const status of ['failed', 'timedout']) {
    it(`should tag the authors when the job is ${status}`, async () => {
      const { message, options } = await runJob(status)

      assert.match(message.title, /^🔴 Canary deploy failed/)
      assert.deepEqual(options.ccUserEmails, ['one@datadoghq.com', 'two@datadoghq.com'])
    })
  }

  it('should report a cordon skip without tagging anybody', async () => {
    readCordonSkipMock.mock.mockImplementation(() => ({ cordons: [CORDON] }))

    const { message, options } = await runJob('failed')

    assert.match(message.title, /^⏭️ Canary deploy skipped/)
    assert.match(message.descriptions[1], /\*\*Freeze\*\*/)
    assert.equal(options.ccUserEmails, undefined)
  })

  it('should send nothing when the job is canceled', async () => {
    process.env.CI_JOB_STATUS = 'canceled'

    await main('send')

    assert.equal(sendNotificationMock.mock.callCount(), 0)
  })

  it('should list HEAD only when the live canary commit is not an ancestor', async () => {
    isLiveShaAncestor = false

    const { message } = await runJob('success')

    assert.equal(message.descriptions[0].split('\n').length, 1)
  })

  it('should list HEAD only when the live canary version cannot be read', async () => {
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(createMockResponse({ json: 'no version' })))

    const { message } = await runJob('success')

    assert.equal(message.descriptions[0].split('\n').length, 1)
  })

  it('should reject an unknown action', async () => {
    await assert.rejects(main('nope'), /Unknown action "nope"/)
  })
})
