import assert from 'node:assert/strict'
import path from 'node:path'
import { after, before, describe, it, mock } from 'node:test'
import { mockModule } from '../deploy/lib/testHelpers.ts'

const ENV = {
  CI_API_V4_URL: 'https://gitlab.example/api/v4',
  CI_PROJECT_ID: '1',
  CI_PIPELINE_ID: '2',
  CI_JOB_TOKEN: 'token',
}

describe('fetchPipelineJobs', () => {
  const originalEnv = { ...process.env }
  const jobs = [{ id: 3, name: 'step', status: 'success', allow_failure: false, web_url: 'https://gitlab.example/3' }]
  const fetchMock = mock.fn((_url: string, _options: unknown) => Promise.resolve({ json: () => Promise.resolve(jobs) }))

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, './fetchUtils.ts'), { fetchHandlingError: fetchMock })
    Object.assign(process.env, ENV)
  })

  after(() => {
    process.env = originalEnv
  })

  it('should list the jobs of the current pipeline with their earlier attempts', async () => {
    const { fetchPipelineJobs } = await import('./gitlabJobs.ts')

    assert.deepEqual(await fetchPipelineJobs(), jobs)
    assert.deepEqual(fetchMock.mock.calls[0].arguments, [
      'https://gitlab.example/api/v4/projects/1/pipelines/2/jobs?include_retried=true&per_page=100',
      { headers: { 'JOB-TOKEN': 'token' } },
    ])
  })
})
