import assert from 'node:assert/strict'
import path from 'node:path'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { browserSdkVersion } from '../lib/browserSdkVersion.ts'
import type { CindyMessage, FoundNotification } from '../lib/cindy.ts'
import { mockModule } from './lib/testHelpers.ts'
import type { Cordon } from './lib/checkCordons.ts'
import { createReleaseSteps, renderReleaseMessage, type ReleaseSteps } from './lib/releaseMessage.ts'

const JOB_URL = 'https://gitlab.example/jobs/2'
const CORDON: Cordon = { name: 'eu1-freeze', resourceType: 'datacenter', resourceId: 'eu1.prod.dog' }

describe('notify-release', () => {
  const findNotificationsMock = mock.fn((_query: { channel: string; type: string }): Promise<FoundNotification[]> =>
    Promise.resolve([])
  )
  const sendNotificationMock = mock.fn((_message: CindyMessage, _options: unknown) => Promise.resolve('uuid-new'))
  const updateNotificationMock = mock.fn((_uuid: string, _message: CindyMessage) => Promise.resolve())
  const replyToNotificationMock = mock.fn((_uuid: string, _message: CindyMessage, _options?: unknown) =>
    Promise.resolve()
  )
  const readCordonSkipMock = mock.fn((): Cordon[] | undefined => undefined)
  let main: (action?: string, step?: string) => Promise<void>

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/cindy.ts'), {
      findNotifications: findNotificationsMock,
      sendNotification: sendNotificationMock,
      updateNotification: updateNotificationMock,
      replyToNotification: replyToNotificationMock,
    })
    await mockModule(path.resolve(import.meta.dirname, './lib/checkCordons.ts'), { readCordonSkip: readCordonSkipMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/executionUtils.ts'), {
      printLog: mock.fn(),
      printWarning: mock.fn(),
    })
    ;({ main } = await import('./notify-release.ts'))
  })

  beforeEach(() => {
    process.env.CI_JOB_URL = JOB_URL
    process.env.GITLAB_USER_LOGIN = 'jane.doe'
    for (const mockFn of [
      findNotificationsMock,
      sendNotificationMock,
      updateNotificationMock,
      replyToNotificationMock,
    ]) {
      mockFn.mock.resetCalls()
    }
    findNotificationsMock.mock.mockImplementation(() => Promise.resolve([]))
    readCordonSkipMock.mock.mockImplementation(() => undefined)
  })

  afterEach(() => {
    delete process.env.CI_JOB_STATUS
    delete process.env.RELEASE_PIPELINE
  })

  function mockExistingMessage(overrides: Partial<ReleaseSteps>): void {
    const message = renderReleaseMessage(browserSdkVersion, { ...createReleaseSteps(), ...overrides })
    findNotificationsMock.mock.mockImplementation(() =>
      Promise.resolve([{ uuid: 'uuid-1', title: message.title, descriptions: message.descriptions }])
    )
  }

  function updatedLines(): string[] {
    return updateNotificationMock.mock.calls[0].arguments[1].descriptions[0].split('\n')
  }

  describe('start', () => {
    it('should send the release message on the first step', async () => {
      await main('start', 'minor-dcs')

      assert.deepEqual(findNotificationsMock.mock.calls[0].arguments[0], {
        channel: 'browser-sdk-deploy',
        type: `browser-sdk-release-v${browserSdkVersion}`,
      })
      const [message, options] = sendNotificationMock.mock.calls[0].arguments
      assert.equal(message.title, `🚀 Release v${browserSdkVersion} in progress`)
      assert.match(message.descriptions[0], new RegExp(`^⏳ <${JOB_URL}\\|Minor DCs>\n⚪ Private regions`))
      assert.deepEqual(options, {
        channels: ['browser-sdk-deploy', 'rum-browser-sdk-ops'],
        type: `browser-sdk-release-v${browserSdkVersion}`,
      })
      assert.equal(replyToNotificationMock.mock.callCount(), 0)
    })

    it('should update the existing message on the next steps', async () => {
      mockExistingMessage({ 'minor-dcs': { status: 'done', attempt: 1, jobUrl: 'https://gitlab.example/jobs/1' } })

      await main('start', 'private-regions')

      assert.equal(sendNotificationMock.mock.callCount(), 0)
      assert.equal(updateNotificationMock.mock.calls[0].arguments[0], 'uuid-1')
      assert.deepEqual(updatedLines().slice(0, 2), [
        '✅ <https://gitlab.example/jobs/1|Minor DCs>',
        `⏳ <${JOB_URL}|Private regions>`,
      ])
    })

    it('should count a rerun of a failed step and reply in the thread', async () => {
      mockExistingMessage({ eu1: { status: 'failed', attempt: 1, jobUrl: 'https://gitlab.example/jobs/1' } })

      await main('start', 'eu1')

      assert.equal(updatedLines()[2], `⏳ <${JOB_URL}|EU1> · attempt 2`)
      const [uuid, reply] = replyToNotificationMock.mock.calls[0].arguments
      assert.equal(uuid, 'uuid-1')
      assert.equal(reply.title, '🔁 EU1 restarted by jane.doe (attempt 2)')
    })

    it('should record who ran a step from the deploy-manual pipeline', async () => {
      process.env.RELEASE_PIPELINE = 'deploy-manual'
      mockExistingMessage({ gov: { status: 'skipped', attempt: 1 } })

      await main('start', 'gov')

      assert.equal(updatedLines()[4], `⏳ <${JOB_URL}|Gov> · attempt 2 · run manually by jane.doe`)
    })
  })

  describe('end', () => {
    it('should mark a successful step as done', async () => {
      process.env.CI_JOB_STATUS = 'success'
      mockExistingMessage({ 'minor-dcs': { status: 'running', attempt: 1, jobUrl: JOB_URL } })

      await main('end', 'minor-dcs')

      assert.equal(updatedLines()[0], `✅ <${JOB_URL}|Minor DCs>`)
      assert.equal(replyToNotificationMock.mock.callCount(), 0)
    })

    for (const status of ['failed', 'timedout']) {
      it(`should mark a ${status} step as failed and reply with the job`, async () => {
        process.env.CI_JOB_STATUS = status
        mockExistingMessage({ eu1: { status: 'running', attempt: 1, jobUrl: JOB_URL } })

        await main('end', 'eu1')

        const message = updateNotificationMock.mock.calls[0].arguments[1]
        assert.equal(message.title, `🔴 Release v${browserSdkVersion} blocked at EU1`)
        assert.equal(updatedLines()[2], `❌ <${JOB_URL}|EU1>`)
        assert.equal(replyToNotificationMock.mock.calls[0].arguments[1].title, '❌ EU1 failed')
      })
    }

    it('should mark a cordoned step as skipped and reply with the cordons', async () => {
      process.env.CI_JOB_STATUS = 'failed'
      readCordonSkipMock.mock.mockImplementation(() => [CORDON])
      mockExistingMessage({ eu1: { status: 'running', attempt: 1, jobUrl: JOB_URL } })

      await main('end', 'eu1')

      assert.equal(updatedLines()[2], `⏭️ <${JOB_URL}|EU1>`)
      const reply = replyToNotificationMock.mock.calls[0].arguments[1]
      assert.equal(reply.title, '⏭️ EU1 skipped')
      assert.match(reply.descriptions[0], /eu1-freeze/)
    })

    it('should mark a canceled step as canceled without reply', async () => {
      process.env.CI_JOB_STATUS = 'canceled'
      mockExistingMessage({ eu1: { status: 'running', attempt: 1, jobUrl: JOB_URL } })

      await main('end', 'eu1')

      assert.equal(updatedLines()[2], `⏹️ <${JOB_URL}|EU1>`)
      assert.equal(replyToNotificationMock.mock.callCount(), 0)
    })

    it('should send the message when it does not exist yet', async () => {
      process.env.CI_JOB_STATUS = 'success'

      await main('end', 'npm')

      assert.match(sendNotificationMock.mock.calls[0].arguments[0].descriptions[0], /✅ <[^|]+\|npm>/)
    })
  })

  describe('finish', () => {
    it('should mark the running steps as failed', async () => {
      mockExistingMessage({
        'minor-dcs': { status: 'done', attempt: 1 },
        'private-regions': { status: 'running', attempt: 1 },
      })

      await main('finish')

      assert.deepEqual(updatedLines().slice(0, 2), ['✅ Minor DCs', '❌ Private regions'])
    })

    it('should not update a message without running step', async () => {
      mockExistingMessage({ 'minor-dcs': { status: 'done', attempt: 1 } })

      await main('finish')

      assert.equal(updateNotificationMock.mock.callCount(), 0)
    })

    it('should not send a message when there is none', async () => {
      await main('finish')

      assert.equal(sendNotificationMock.mock.callCount(), 0)
      assert.equal(updateNotificationMock.mock.callCount(), 0)
    })
  })

  it('should ignore jobs that are not a release step', async () => {
    await main('start', undefined)

    assert.equal(findNotificationsMock.mock.callCount(), 0)
  })

  it('should reject an unknown action', async () => {
    await assert.rejects(main('deploy', 'eu1'), /Unknown action "deploy"/)
  })
})
