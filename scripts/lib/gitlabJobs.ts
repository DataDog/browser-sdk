import { fetchHandlingError } from './fetchUtils.ts'

export interface GitlabJob {
  id: number
  name: string
  /** See https://docs.gitlab.com/api/jobs/ (`created`, `pending`, `running`, `success`, `failed`, `canceled`...) */
  status: string
  /** `true` when the job failed with an exit code of its `allow_failure: exit_codes`. */
  allow_failure: boolean
  web_url: string
}

/**
 * List the jobs of the current pipeline, including the earlier attempts of the retried jobs.
 */
export async function fetchPipelineJobs(): Promise<GitlabJob[]> {
  const { CI_API_V4_URL, CI_PROJECT_ID, CI_PIPELINE_ID, CI_JOB_TOKEN = '' } = process.env
  const response = await fetchHandlingError(
    `${CI_API_V4_URL}/projects/${CI_PROJECT_ID}/pipelines/${CI_PIPELINE_ID}/jobs?include_retried=true&per_page=100`,
    { headers: { 'JOB-TOKEN': CI_JOB_TOKEN } }
  )
  return (await response.json()) as GitlabJob[]
}
