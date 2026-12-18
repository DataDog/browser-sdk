import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Cordon } from './checkCordons.ts'
import {
  createReleaseSteps,
  parseReleaseSteps,
  renderReleaseMessage,
  renderStepRerunReply,
  renderStepSkippedReply,
  type ReleaseSteps,
  type StepState,
} from './releaseMessage.ts'

const JOB_URL = 'https://gitlab.example/jobs/1'

function stepsWith(overrides: Partial<ReleaseSteps>): ReleaseSteps {
  return { ...createReleaseSteps(), ...overrides }
}

function allSteps(state: StepState): ReleaseSteps {
  const steps = createReleaseSteps()
  for (const id of Object.keys(steps) as Array<keyof ReleaseSteps>) {
    steps[id] = { ...state }
  }
  return steps
}

describe('renderReleaseMessage', () => {
  it('should render one line per step and the release links', () => {
    const message = renderReleaseMessage(
      '7.23.0',
      stepsWith({
        'minor-dcs': { status: 'done', attempt: 1, jobUrl: JOB_URL },
        'private-regions': { status: 'running', attempt: 2, jobUrl: JOB_URL, manualBy: 'jane.doe' },
      })
    )

    assert.equal(message.title, '🚀 Release v7.23.0 in progress')
    assert.deepEqual(message.descriptions[0].split('\n'), [
      `✅ <${JOB_URL}|Minor DCs>`,
      `⏳ <${JOB_URL}|Private regions> · attempt 2 · run manually by jane.doe`,
      '⚪ EU1',
      '⚪ US1',
      '⚪ Gov',
      '⚪ npm',
      '⚪ Developer extension',
      '⚪ GitHub release',
    ])
    assert.equal(
      message.descriptions[1],
      '<https://github.com/DataDog/browser-sdk/blob/v7.23.0/CHANGELOG.md|Changelog> · <https://github.com/DataDog/browser-sdk/releases/tag/v7.23.0|GitHub release>'
    )
  })

  const titleCases: Array<[string, ReleaseSteps, string]> = [
    [
      'a failed step blocks the release',
      stepsWith({ 'minor-dcs': { status: 'done', attempt: 1 }, eu1: { status: 'failed', attempt: 1 } }),
      '🔴 Release v7.23.0 blocked at EU1',
    ],
    [
      'a canceled step stops the release',
      stepsWith({ 'minor-dcs': { status: 'canceled', attempt: 1 } }),
      '⏹️ Release v7.23.0 stopped at Minor DCs',
    ],
    [
      'a running step wins over a canceled one',
      stepsWith({ 'minor-dcs': { status: 'canceled', attempt: 1 }, eu1: { status: 'running', attempt: 1 } }),
      '🚀 Release v7.23.0 in progress',
    ],
    [
      'skipped steps are reported',
      { ...allSteps({ status: 'done', attempt: 1 }), gov: { status: 'skipped', attempt: 1 } },
      '⚠️ Release v7.23.0 released, 1 step skipped',
    ],
    ['all steps done', allSteps({ status: 'done', attempt: 1 }), '✅ Release v7.23.0 released'],
  ]

  for (const [name, steps, title] of titleCases) {
    it(`should render the title when ${name}`, () => {
      assert.equal(renderReleaseMessage('7.23.0', steps).title, title)
    })
  }
})

describe('parseReleaseSteps', () => {
  it('should read back the rendered steps', () => {
    const steps = stepsWith({
      'minor-dcs': { status: 'done', attempt: 1, jobUrl: JOB_URL },
      'private-regions': { status: 'skipped', attempt: 1, jobUrl: JOB_URL },
      eu1: { status: 'failed', attempt: 3, jobUrl: JOB_URL },
      us1: { status: 'running', attempt: 1, jobUrl: JOB_URL, manualBy: 'jane.doe' },
      gov: { status: 'canceled', attempt: 2 },
    })

    assert.deepEqual(parseReleaseSteps(renderReleaseMessage('7.23.0', steps).descriptions), steps)
  })

  it('should consider the steps without a line as pending', () => {
    assert.deepEqual(
      parseReleaseSteps(['✅ EU1', 'unrelated line']),
      stepsWith({ eu1: { status: 'done', attempt: 1 } })
    )
  })
})

describe('release replies', () => {
  it('should list the cordons of a skipped step', () => {
    const cordon: Cordon = {
      name: 'eu1-freeze',
      resourceType: 'datacenter',
      resourceId: 'eu1.prod.dog',
      description: 'EU1 freeze',
      createdBy: 'jane.doe@datadoghq.com',
    }
    const reply = renderStepSkippedReply('eu1', [cordon], 'https://gitlab.example/pipelines?ref=v7.23.0')

    assert.equal(reply.title, '⏭️ EU1 skipped')
    assert.match(reply.descriptions[0], /\*EU1 freeze\* \(cordon `eu1-freeze`, created by jane\.doe@datadoghq\.com\)/)
    assert.match(reply.descriptions[1], /<https:\/\/gitlab\.example\/pipelines\?ref=v7\.23\.0\|release pipelines>/)
  })

  it('should name who restarted a step', () => {
    const reply = renderStepRerunReply('eu1', { status: 'running', attempt: 2, jobUrl: JOB_URL }, 'jane.doe')

    assert.equal(reply.title, '🔁 EU1 restarted by jane.doe (attempt 2)')
    assert.deepEqual(reply.descriptions, [`<${JOB_URL}|Job>`])
  })
})
