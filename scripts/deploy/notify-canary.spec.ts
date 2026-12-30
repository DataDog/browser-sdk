import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { browserSdkVersion } from '../lib/browserSdkVersion.ts'
import type { CindyMessage } from '../lib/cindy.ts'
import { createMockResponse, mockCommandImplementation, mockModule } from './lib/testHelpers.ts'
import type { Cordon } from './lib/checkCordons.ts'

const LIVE_SHA = 'a'.repeat(40)
const HEAD_SHA = 'b'.repeat(40)
const OTHER_SHA = 'c'.repeat(40)
const CORDON: Cordon = { name: 'prod-freeze', resourceType: 'environment', resourceId: 'prod', description: 'Freeze' }

describe('notify-canary', () => {
  const commandMock = mock.fn()
  const fetchMock = mock.fn((_url: string) =>
    Promise.resolve({ text: () => Promise.resolve(`var a="7.22.0-${LIVE_SHA}"`) } as unknown as Response)
  )
  const sendNotificationMock = mock.fn((_message: CindyMessage, _options: unknown) => Promise.resolve('uuid-1'))
  const updateNotificationMock = mock.fn((_uuid: string, _message: CindyMessage) => Promise.resolve())
  const replyToNotificationMock = mock.fn((_uuid: string, _message: CindyMessage, _options?: unknown) =>
    Promise.resolve()
  )
  const readCordonSkipMock = mock.fn((): Cordon[] | undefined => undefined)
  let isLiveShaAncestor: boolean
  let main: (action?: string) => Promise<void>
  let previousCwd: string
  let tempDir: string

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/command.ts'), { command: commandMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/fetchUtils.ts'), { fetchHandlingError: fetchMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/cindy.ts'), {
      sendNotification: sendNotificationMock,
      updateNotification: updateNotificationMock,
      replyToNotification: replyToNotificationMock,
    })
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
    for (const mockFn of [sendNotificationMock, updateNotificationMock, replyToNotificationMock]) {
      mockFn.mock.resetCalls()
    }
    readCordonSkipMock.mock.mockImplementation(() => undefined)
  })

  afterEach(() => {
    process.chdir(previousCwd)
    fs.rmSync(tempDir, { recursive: true, force: true })
    delete process.env.CI_JOB_STATUS
  })

  describe('start', () => {
    it('should send the running message with the commits since the live canary, and save it', async () => {
      await main('start')

      const [message, options] = sendNotificationMock.mock.calls[0].arguments
      assert.equal(message.title, `⏳ Canary deploying — ${browserSdkVersion}-bbbbbbb`)
      assert.match(message.descriptions[0], /second .*#2.*\n.*first .*#1/)
      assert.deepEqual(options, { channels: ['browser-sdk-deploy', 'rum-browser-sdk-ops'], type: 'browser-sdk-canary' })
      const saved = JSON.parse(fs.readFileSync('canary-notification.json', 'utf-8'))
      assert.equal(saved.uuid, 'uuid-1')
      assert.equal(saved.commits.length, 2)
    })

    it('should list HEAD only when the live canary commit is not an ancestor', async () => {
      isLiveShaAncestor = false

      await main('start')

      assert.equal(sendNotificationMock.mock.calls[0].arguments[0].descriptions[0].split('\n').length, 1)
    })

    it('should list HEAD only when the live canary version cannot be read', async () => {
      fetchMock.mock.mockImplementationOnce(() => Promise.resolve(createMockResponse({ json: 'no version' })))

      await main('start')

      assert.equal(sendNotificationMock.mock.calls[0].arguments[0].descriptions[0].split('\n').length, 1)
    })
  })

  describe('end', () => {
    beforeEach(async () => {
      await main('start')
      sendNotificationMock.mock.resetCalls()
    })

    it('should update the message on success', async () => {
      process.env.CI_JOB_STATUS = 'success'

      await main('end')

      const [uuid, message] = updateNotificationMock.mock.calls[0].arguments
      assert.equal(uuid, 'uuid-1')
      assert.match(message.title, /^🚀 Canary deployed/)
      assert.equal(replyToNotificationMock.mock.callCount(), 0)
    })

    for (const status of ['failed', 'timedout']) {
      it(`should update the message and tag the authors when the job is ${status}`, async () => {
        process.env.CI_JOB_STATUS = status

        await main('end')

        assert.match(updateNotificationMock.mock.calls[0].arguments[1].title, /^🔴 Canary deploy failed/)
        const [uuid, , options] = replyToNotificationMock.mock.calls[0].arguments
        assert.equal(uuid, 'uuid-1')
        assert.deepEqual(options, { ccUserEmails: ['one@datadoghq.com', 'two@datadoghq.com'] })
      })
    }

    it('should report a cordon skip without tagging anybody', async () => {
      process.env.CI_JOB_STATUS = 'failed'
      readCordonSkipMock.mock.mockImplementation(() => [CORDON])

      await main('end')

      const message = updateNotificationMock.mock.calls[0].arguments[1]
      assert.match(message.title, /^⏭️ Canary deploy skipped/)
      assert.match(message.descriptions[1], /\*Freeze\*/)
      assert.equal(replyToNotificationMock.mock.callCount(), 0)
    })

    it('should update the message without tagging anybody when the job is canceled', async () => {
      process.env.CI_JOB_STATUS = 'canceled'

      await main('end')

      assert.match(updateNotificationMock.mock.calls[0].arguments[1].title, /^⏹️ Canary deploy canceled/)
      assert.equal(replyToNotificationMock.mock.callCount(), 0)
    })

    it('should not send a new message when the job is canceled', async () => {
      process.env.CI_JOB_STATUS = 'canceled'
      fs.rmSync('canary-notification.json')

      await main('end')

      assert.equal(updateNotificationMock.mock.callCount(), 0)
      assert.equal(sendNotificationMock.mock.callCount(), 0)
    })

    it('should send a new message when the running message was not sent', async () => {
      process.env.CI_JOB_STATUS = 'success'
      fs.rmSync('canary-notification.json')

      await main('end')

      assert.match(sendNotificationMock.mock.calls[0].arguments[0].title, /^🚀 Canary deployed/)
      assert.equal(updateNotificationMock.mock.callCount(), 0)
    })
  })

  it('should reject an unknown action', async () => {
    await assert.rejects(main('nope'), /Unknown action "nope"/)
  })
})
