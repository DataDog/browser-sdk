import { printWarning } from './executionUtils.ts'

export type JobResult = 'success' | 'failure' | 'canceled'

/**
 * Result of the current job, from an `after_script`. GitLab sets CI_JOB_STATUS to `success`,
 * `failed`, `canceled`, or `timedout` when the script hits RUNNER_SCRIPT_TIMEOUT. A job that hits
 * the job timeout or loses its runner doesn't run its `after_script`.
 */
export function getJobResult(status = process.env.CI_JOB_STATUS): JobResult {
  switch (status) {
    case 'success':
      return 'success'
    case 'canceled':
      return 'canceled'
    default:
      return 'failure'
  }
}

/**
 * A notification must never fail a job: log the error instead of throwing it. Use it in
 * `runMain(() => ignoreNotificationErrors(...))`.
 */
export async function ignoreNotificationErrors(notify: () => Promise<void>): Promise<void> {
  try {
    await notify()
  } catch (error) {
    printWarning('Failed to send the notification, ignoring:', error)
  }
}
