import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getJobResult } from './notifyJob.ts'

describe('getJobResult', () => {
  it('should map CI_JOB_STATUS to a job result', () => {
    assert.equal(getJobResult('success'), 'success')
    assert.equal(getJobResult('failed'), 'failure')
    assert.equal(getJobResult('timedout'), 'failure')
    assert.equal(getJobResult('canceled'), 'canceled')
  })

  it('should treat an unknown status as a failure', () => {
    assert.equal(getJobResult(undefined), 'failure')
  })
})
