import assert from 'node:assert/strict'
import path from 'node:path'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { browserSdkVersion } from '../lib/browserSdkVersion.ts'
import type { CindyMessage, FoundNotification } from '../lib/cindy.ts'
import type { GitlabJob } from '../lib/gitlabJobs.ts'
import type { CordonSkip } from './lib/checkCordons.ts'
import { mockModule } from './lib/testHelpers.ts'

const NOTIFICATION_TYPE = `browser-sdk-release-v${browserSdkVersion}`
const EU1_JOB = 'step-3_deploy-prod-eu1'

describe('notify-release', () => {
  const fetchPipelineJobsMock = mock.fn((): Promise<GitlabJob[]> => Promise.resolve([]))
  const findNotificationsMock = mock.fn((_query: unknown): Promise<FoundNotification[]> =>
    Promise.resolve([{ uuid: 'uuid-1', title: '', descriptions: [] }])
  )
  const sendNotificationMock = mock.fn((_message: CindyMessage, _options: unknown) => Promise.resolve('uuid-new'))
  const waitForDeliveryMock = mock.fn((_uuid: string, _channelCount: number) => Promise.resolve())
  const updateNotificationMock = mock.fn((_uuid: string, _message: CindyMessage) => Promise.resolve())
  const replyToNotificationMock = mock.fn((_uuid: string, _message: CindyMessage) => Promise.resolve())
  const readCordonSkipMock = mock.fn((): CordonSkip | undefined => undefined)
  let main: (action?: string) => Promise<void>

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/gitlabJobs.ts'), {
      fetchPipelineJobs: fetchPipelineJobsMock,
    })
    await mockModule(path.resolve(import.meta.dirname, '../lib/cindy.ts'), {
      findNotifications: findNotificationsMock,
      sendNotification: sendNotificationMock,
      waitForDelivery: waitForDeliveryMock,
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
    process.env.CI_JOB_NAME = EU1_JOB
    process.env.CI_JOB_URL = 'https://gitlab.example/jobs/3'
    process.env.CI_PROJECT_URL = 'https://gitlab.example/browser-sdk'
    process.env.GITLAB_USER_LOGIN = 'jane.doe'
    mockJobs(job(1, 'step-1_deploy-prod-minor-dcs', 'success'), job(3, EU1_JOB, 'running'))
    readCordonSkipMock.mock.mockImplementation(() => undefined)
    for (const mockFn of [
      findNotificationsMock,
      sendNotificationMock,
      waitForDeliveryMock,
      updateNotificationMock,
      replyToNotificationMock,
    ]) {
      mockFn.mock.resetCalls()
    }
  })

  afterEach(() => {
    delete process.env.CI_JOB_STATUS
  })

  function job(id: number, name: string, status: string): GitlabJob {
    return { id, name, status, allow_failure: false, web_url: `https://gitlab.example/jobs/${id}` }
  }

  function mockJobs(...jobs: GitlabJob[]): void {
    fetchPipelineJobsMock.mock.mockImplementation(() => Promise.resolve(jobs))
  }

  function updatedLines(): string[] {
    return updateNotificationMock.mock.calls[0].arguments[1].descriptions[0].split('\n')
  }

  describe('start', () => {
    it('should send the message when the release has none', async () => {
      findNotificationsMock.mock.mockImplementationOnce(() => Promise.resolve([]))

      await main('start')

      const [message, options] = sendNotificationMock.mock.calls[0].arguments
      assert.equal(message.title, `🚀 Release v${browserSdkVersion} in progress`)
      assert.deepEqual(options, {
        channels: ['browser-sdk-deploy', 'rum-browser-sdk-ops'],
        type: NOTIFICATION_TYPE,
      })
      assert.deepEqual(waitForDeliveryMock.mock.calls[0].arguments, ['uuid-new', 2])
      assert.equal(updateNotificationMock.mock.callCount(), 0)
    })

    it('should update the existing message', async () => {
      await main('start')

      assert.deepEqual(findNotificationsMock.mock.calls[0].arguments[0], {
        channel: 'browser-sdk-deploy',
        type: NOTIFICATION_TYPE,
      })
      assert.equal(sendNotificationMock.mock.callCount(), 0)
      assert.equal(updateNotificationMock.mock.calls[0].arguments[0], 'uuid-1')
      assert.deepEqual(updatedLines().slice(0, 3), [
        '- ✅ [Minor DCs](https://gitlab.example/jobs/1)',
        '- ⚪ Private regions',
        '- ⏳ [EU1](https://gitlab.example/jobs/3)',
      ])
      assert.equal(replyToNotificationMock.mock.callCount(), 0)
    })

    it('should reply in the thread when the step is a rerun', async () => {
      mockJobs(job(2, EU1_JOB, 'failed'), job(3, EU1_JOB, 'running'))

      await main('start')

      assert.equal(updatedLines()[2], '- ⏳ [EU1](https://gitlab.example/jobs/3) · attempt 2')
      const [uuid, reply] = replyToNotificationMock.mock.calls[0].arguments
      assert.equal(uuid, 'uuid-1')
      assert.equal(reply.title, '🔁 EU1 restarted by jane.doe (attempt 2)')
    })
  })

  describe('end', () => {
    const cases: Array<{ status: string; skip?: CordonSkip; emoji: string; reply?: string }> = [
      { status: 'success', emoji: '✅' },
      { status: 'canceled', emoji: '⏹️' },
      { status: 'failed', emoji: '❌', reply: '❌ EU1 failed' },
      { status: 'timedout', emoji: '❌', reply: '❌ EU1 failed' },
      {
        status: 'failed',
        skip: { cordons: [], skippedDatacenters: ['eu1'] },
        emoji: '⚠️',
        reply: '⚠️ EU1 skipped by a cordon',
      },
    ]
    for (const { status, skip, emoji, reply } of cases) {
      it(`should show ${emoji} when the job status is ${status}${skip ? ' because of a cordon' : ''}`, async () => {
        process.env.CI_JOB_STATUS = status
        readCordonSkipMock.mock.mockImplementation(() => skip)

        await main('end')

        assert.ok(updatedLines()[2].startsWith(`- ${emoji} `))
        assert.deepEqual(
          replyToNotificationMock.mock.calls.map((call) => call.arguments[1].title),
          reply ? [reply] : []
        )
      })
    }
  })

  it('should reject an unknown action', async () => {
    await assert.rejects(main('deploy'), /Unknown action "deploy"/)
  })
})
