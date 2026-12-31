import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { GitlabJob } from '../../lib/gitlabJobs.ts'
import type { Cordon } from './checkCordons.ts'
import {
  getReleaseSteps,
  getStepLabel,
  renderReleaseMessage,
  renderStepCordonedReply,
  renderStepRerunReply,
  type ReleaseStep,
  type StepStatus,
} from './releaseMessage.ts'

const JOB_URL = 'https://gitlab.example/jobs/1'
const PIPELINES_URL = 'https://gitlab.example/pipelines?scope=tags'
const CORDON: Cordon = {
  name: 'eu1-freeze',
  resourceType: 'datacenter',
  resourceId: 'eu1.prod.dog',
  description: 'EU1 freeze',
  createdBy: 'jane.doe@datadoghq.com',
}

function job(id: number, name: string, status: string, allowFailure = false): GitlabJob {
  return { id, name, status, allow_failure: allowFailure, web_url: `https://gitlab.example/jobs/${id}` }
}

function step(label: string, status: StepStatus, attempt = 1): ReleaseStep {
  return { label, status, attempt, jobUrl: status === 'pending' ? undefined : JOB_URL }
}

describe('getReleaseSteps', () => {
  it('should know every step of the deploy-auto pipeline', () => {
    const pipeline = fs.readFileSync(path.resolve(import.meta.dirname, '../../../.gitlab/deploy-auto.yml'), 'utf-8')
    const jobNames = [...pipeline.matchAll(/^(step-[^:]+):$/gm)].map((match) => match[1])

    const steps = getReleaseSteps([], { jobName: '', status: 'running' })

    assert.deepEqual(
      steps.map(({ label }) => label),
      jobNames.map(getStepLabel)
    )
    assert.ok(jobNames.every((name) => getStepLabel(name) !== name))
  })

  const statusCases: Array<[string, boolean, StepStatus]> = [
    ['created', false, 'pending'],
    ['manual', false, 'pending'],
    ['pending', false, 'pending'],
    ['running', false, 'running'],
    ['success', false, 'done'],
    ['failed', false, 'failed'],
    ['failed', true, 'cordoned'],
    ['canceled', false, 'canceled'],
  ]
  for (const [gitlabStatus, allowFailure, expected] of statusCases) {
    it(`should map a ${gitlabStatus} job${allowFailure ? ' with an allowed failure' : ''} to ${expected}`, () => {
      const jobs = [job(1, 'step-3_deploy-prod-eu1', gitlabStatus, allowFailure)]

      const steps = getReleaseSteps(jobs, { jobName: 'step-4_deploy-prod-us1', status: 'running' })

      assert.equal(steps[2].status, expected)
    })
  }

  it('should use the last attempt and count the attempts', () => {
    const jobs = [job(12, 'step-3_deploy-prod-eu1', 'success'), job(3, 'step-3_deploy-prod-eu1', 'failed')]

    const steps = getReleaseSteps(jobs, { jobName: 'step-4_deploy-prod-us1', status: 'running' })

    assert.deepEqual(steps[2], {
      label: 'EU1',
      status: 'done',
      attempt: 2,
      jobUrl: 'https://gitlab.example/jobs/12',
    })
  })

  it('should use the given status for the current job', () => {
    const jobs = [job(1, 'step-3_deploy-prod-eu1', 'running')]

    const steps = getReleaseSteps(jobs, { jobName: 'step-3_deploy-prod-eu1', status: 'failed' })

    assert.equal(steps[2].status, 'failed')
  })
})

describe('renderReleaseMessage', () => {
  it('should render one line per step and the release links', () => {
    const message = renderReleaseMessage('7.23.0', [
      step('Minor DCs', 'done'),
      step('Private regions', 'cordoned'),
      step('EU1', 'running', 2),
      step('US1', 'pending'),
    ])

    assert.equal(message.title, '🚀 Release v7.23.0 in progress')
    assert.deepEqual(message.descriptions, [
      [
        `- ✅ [Minor DCs](${JOB_URL})`,
        `- ⚠️ [Private regions](${JOB_URL}) · cordon, see thread`,
        `- ⏳ [EU1](${JOB_URL}) · attempt 2`,
        '- ⚪ US1',
      ].join('\n'),
      '[Changelog](https://github.com/DataDog/browser-sdk/blob/v7.23.0/CHANGELOG.md) · [GitHub release](https://github.com/DataDog/browser-sdk/releases/tag/v7.23.0)',
    ])
  })

  const titleCases: Array<[StepStatus, string]> = [
    ['failed', '🔴 Release v7.23.0 blocked at EU1'],
    ['canceled', '⏹️ Release v7.23.0 stopped at EU1'],
    ['pending', '🚀 Release v7.23.0 in progress'],
    ['cordoned', '⚠️ Release v7.23.0 released, except on cordoned datacenters'],
    ['done', '✅ Release v7.23.0 released'],
  ]
  for (const [status, title] of titleCases) {
    it(`should render the title when the last step is ${status}`, () => {
      assert.equal(renderReleaseMessage('7.23.0', [step('Minor DCs', 'done'), step('EU1', status)]).title, title)
    })
  }
})

describe('release replies', () => {
  it('should report a step that a cordon skipped', () => {
    const reply = renderStepCordonedReply(
      'EU1',
      { cordons: [CORDON], skippedDatacenters: ['eu1'], deployedDatacenters: [] },
      PIPELINES_URL
    )

    assert.equal(reply.title, '⚠️ EU1 skipped by a cordon')
    assert.equal(
      reply.descriptions[0],
      '- Skipped: eu1\n- **EU1 freeze** (cordon `eu1-freeze`, created by jane.doe@datadoghq.com)'
    )
    assert.ok(reply.descriptions[1].includes(`[release pipelines](${PIPELINES_URL})`))
  })

  it('should report the deployed datacenters of a partly skipped step', () => {
    const reply = renderStepCordonedReply(
      'Minor DCs',
      { cordons: [CORDON], skippedDatacenters: ['ap1'], deployedDatacenters: ['us3', 'us5'] },
      PIPELINES_URL
    )

    assert.equal(reply.title, '⚠️ Minor DCs partly skipped by a cordon')
    assert.match(reply.descriptions[0], /^- Skipped: ap1\n- Deployed: us3, us5\n/)
  })

  it('should name who restarted a step', () => {
    const reply = renderStepRerunReply(step('EU1', 'running', 2), 'jane.doe')

    assert.equal(reply.title, '🔁 EU1 restarted by jane.doe (attempt 2)')
    assert.deepEqual(reply.descriptions, [`[Job](${JOB_URL})`])
  })
})
