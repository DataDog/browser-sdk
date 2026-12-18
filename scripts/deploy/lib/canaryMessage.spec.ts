import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getAuthorEmails, renderCanaryMessage, type CanaryCommit, type CanaryMessageParams } from './canaryMessage.ts'

const COMMIT_WITH_PR: CanaryCommit = {
  sha: 'fbf974143a5e2c6d7f8a9b0c1d2e3f4a5b6c7d8e',
  subject: "refactor(logs): Use Logs' sample rate in the session context (#5338)",
  authorEmail: 'Author.One@datadoghq.com',
}

const COMMIT_WITHOUT_PR: CanaryCommit = {
  sha: '69bc27f81a5e2c6d7f8a9b0c1d2e3f4a5b6c7d8e',
  subject: 'fix: <script> & co',
  authorEmail: 'bot@users.noreply.github.com',
}

const BASE_PARAMS: CanaryMessageParams = {
  state: 'running',
  version: '7.22.0-fbf9741',
  commits: [COMMIT_WITH_PR],
  jobName: 'deploy-prod-canary',
  jobUrl: 'https://gitlab.example/jobs/1',
  pipelineUrl: 'https://gitlab.example/pipelines/1',
}

describe('renderCanaryMessage', () => {
  it('should render the running message with the PR list', () => {
    assert.deepEqual(renderCanaryMessage(BASE_PARAMS), {
      title: '⏳ Canary deploying — 7.22.0-fbf9741',
      descriptions: [
        "• refactor(logs): Use Logs' sample rate in the session context <https://github.com/DataDog/browser-sdk/pull/5338|#5338>",
        '<https://gitlab.example/pipelines/1|Pipeline>',
      ],
    })
  })

  it('should link the commit when the subject has no PR number, and escape the subject', () => {
    const { descriptions } = renderCanaryMessage({ ...BASE_PARAMS, commits: [COMMIT_WITHOUT_PR] })

    assert.equal(
      descriptions[0],
      '• fix: &lt;script&gt; &amp; co <https://github.com/DataDog/browser-sdk/commit/69bc27f81a5e2c6d7f8a9b0c1d2e3f4a5b6c7d8e|69bc27f>'
    )
  })

  it('should render the deployed message', () => {
    assert.equal(
      renderCanaryMessage({ ...BASE_PARAMS, state: 'deployed' }).title,
      '🚀 Canary deployed — 7.22.0-fbf9741'
    )
  })

  it('should render the failed message with the failed job', () => {
    const message = renderCanaryMessage({
      ...BASE_PARAMS,
      state: 'failed',
      commits: [COMMIT_WITH_PR, COMMIT_WITHOUT_PR],
    })

    assert.equal(message.title, '🔴 Canary deploy failed — 7.22.0-fbf9741')
    assert.equal(
      message.descriptions[1],
      'These PRs are merged, but the canary deploy failed. Failed job: <https://gitlab.example/jobs/1|deploy-prod-canary>'
    )
  })

  it('should render the skipped message with the cordon details', () => {
    const message = renderCanaryMessage({
      ...BASE_PARAMS,
      state: 'skipped',
      cordons: [
        {
          name: 'prod-freeze',
          resourceType: 'environment',
          resourceId: 'prod',
          description: 'End-of-year code freeze',
          createdBy: 'ic@datadoghq.com',
          incidentId: 'incident-42',
        },
      ],
    })

    assert.equal(message.title, '⏭️ Canary deploy skipped — 7.22.0-fbf9741')
    assert.equal(
      message.descriptions[1],
      [
        'An active cordon blocks canary deploys:',
        '• *End-of-year code freeze* (cordon `prod-freeze`, created by ic@datadoghq.com, incident-42)',
        'This PR is merged but not on canary. The first canary deploy after the freeze includes it.',
      ].join('\n')
    )
  })

  it('should cap the PR list', () => {
    const commits = Array.from({ length: 25 }, (_, index) => ({
      ...COMMIT_WITH_PR,
      subject: `change ${index} (#${index})`,
    }))

    const lines = renderCanaryMessage({ ...BASE_PARAMS, commits }).descriptions[0].split('\n')

    assert.equal(lines.length, 21)
    assert.equal(lines[20], '• … and 5 more')
  })
})

describe('getAuthorEmails', () => {
  it('should keep Datadog emails once each, in lower case', () => {
    assert.deepEqual(
      getAuthorEmails([
        COMMIT_WITH_PR,
        COMMIT_WITHOUT_PR,
        { ...COMMIT_WITH_PR, authorEmail: 'author.one@datadoghq.com' },
      ]),
      ['author.one@datadoghq.com']
    )
  })
})
