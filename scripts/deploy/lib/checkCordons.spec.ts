import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, before, beforeEach, describe, it, mock, type Mock } from 'node:test'
import { mockModule } from './testHelpers.ts'
import type { Cordon, CordonTarget } from './checkCordons.ts'

const US1_DATACENTER_CORDON = {
  name: 'cordon-us1',
  resourceType: 'datacenter',
  resourceId: 'us1.prod.dog',
  incidentId: 'incident-123',
  description: 'Stop deployments in us1',
  createdBy: 'someone@datadoghq.com',
  soft: false,
}

const PROD_ENVIRONMENT_CORDON = {
  name: 'cordon-prod',
  resourceType: 'environment',
  resourceId: 'prod',
  description: 'Planned freeze',
  soft: true,
}

describe('checkCordons', () => {
  const fetchRuntimeMetadataServiceMock: Mock<(path: string) => Promise<unknown>> = mock.fn()
  const printWarningMock = mock.fn()
  let findActiveCordons: (targets: CordonTarget[]) => Promise<Cordon[]>
  let datacenterToCordonTargets: (datacenter: string) => CordonTarget[]
  let findCordonedDatacenters: (datacenters: string[]) => Promise<Map<string, Cordon[]>>

  function mockCordonResponses(responses: Record<string, unknown>): void {
    fetchRuntimeMetadataServiceMock.mock.mockImplementation((requestPath: string) => {
      if (requestPath in responses) {
        return Promise.resolve(responses[requestPath])
      }
      return Promise.resolve({ cordons: [], nextPageToken: '' })
    })
  }

  function requestedPaths(): string[] {
    return fetchRuntimeMetadataServiceMock.mock.calls.map((call) => call.arguments[0])
  }

  function warnings(): string {
    return printWarningMock.mock.calls.map((call) => String(call.arguments[0])).join('\n')
  }

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../../lib/runtimeMetadataService.ts'), {
      fetchRuntimeMetadataService: fetchRuntimeMetadataServiceMock,
    })
    await mockModule(path.resolve(import.meta.dirname, '../../lib/executionUtils.ts'), {
      printLog: mock.fn(),
      printWarning: printWarningMock,
    })
    ;({ datacenterToCordonTargets, findActiveCordons, findCordonedDatacenters } = await import('./checkCordons.ts'))
  })

  beforeEach(() => {
    delete process.env.OVERRIDE_CORDON
    fetchRuntimeMetadataServiceMock.mock.resetCalls()
    printWarningMock.mock.resetCalls()
    mockCordonResponses({})
  })

  afterEach(() => {
    delete process.env.OVERRIDE_CORDON
  })

  describe('datacenterToCordonTargets', () => {
    it('should map a commercial datacenter to its RMS name', () => {
      assert.deepEqual(datacenterToCordonTargets('us1'), [{ type: 'datacenter', name: 'us1.prod.dog' }])
    })

    it('should map gov to both gov datacenters', () => {
      assert.deepEqual(datacenterToCordonTargets('gov'), [
        { type: 'datacenter', name: 'us1.fed.dog' },
        { type: 'datacenter', name: 'us2.fed.dog' },
      ])
    })
  })

  describe('findActiveCordons', () => {
    const US1_TARGET: CordonTarget = { type: 'datacenter', name: 'us1.prod.dog' }

    it('should return an empty list when no cordon is active', async () => {
      assert.deepEqual(await findActiveCordons([US1_TARGET, { type: 'environment', name: 'prod' }]), [])
      assert.deepEqual(requestedPaths(), ['/v2/datacenters/us1.prod.dog/cordons', '/v2/environments/prod/cordons'])
    })

    it('should return the active cordons of the targets, once each', async () => {
      mockCordonResponses({
        '/v2/datacenters/us1.prod.dog/cordons': { cordons: [US1_DATACENTER_CORDON, PROD_ENVIRONMENT_CORDON] },
        '/v2/environments/prod/cordons': { cordons: [PROD_ENVIRONMENT_CORDON] },
      })

      const cordons = await findActiveCordons([US1_TARGET, { type: 'environment', name: 'prod' }])

      assert.deepEqual(cordons, [US1_DATACENTER_CORDON, PROD_ENVIRONMENT_CORDON])
    })

    it('should follow pagination', async () => {
      mockCordonResponses({
        '/v2/datacenters/us1.prod.dog/cordons': { cordons: [], nextPageToken: 'page 2' },
        '/v2/datacenters/us1.prod.dog/cordons?pageToken=page%202': { cordons: [US1_DATACENTER_CORDON] },
      })

      assert.deepEqual(await findActiveCordons([US1_TARGET]), [US1_DATACENTER_CORDON])
      assert.equal(fetchRuntimeMetadataServiceMock.mock.callCount(), 2)
    })

    it('should return an empty list and log the bypass when OVERRIDE_CORDON is set', async () => {
      process.env.OVERRIDE_CORDON = 'https://example.com/incident-123'
      mockCordonResponses({ '/v2/datacenters/us1.prod.dog/cordons': { cordons: [US1_DATACENTER_CORDON] } })

      assert.deepEqual(await findActiveCordons([US1_TARGET]), [])
      assert.match(warnings(), /Bypassing active cordons for us1\.prod\.dog/)
      assert.match(warnings(), /cordon-us1/)
      assert.match(warnings(), /Reason: https:\/\/example\.com\/incident-123/)
    })

    it('should ignore a blank OVERRIDE_CORDON', async () => {
      process.env.OVERRIDE_CORDON = '  '
      mockCordonResponses({ '/v2/datacenters/us1.prod.dog/cordons': { cordons: [US1_DATACENTER_CORDON] } })

      assert.deepEqual(await findActiveCordons([US1_TARGET]), [US1_DATACENTER_CORDON])
    })

    it('should fail closed without retrying when the cordons cannot be fetched', async () => {
      fetchRuntimeMetadataServiceMock.mock.mockImplementation(() => Promise.reject(new Error('RMS unavailable')))

      await assert.rejects(findActiveCordons([US1_TARGET]), (error: Error) => {
        assert.match(error.message, /Failed to check cordons for us1\.prod\.dog/)
        assert.equal((error.cause as Error).message, 'RMS unavailable')
        return true
      })
      assert.equal(fetchRuntimeMetadataServiceMock.mock.callCount(), 1)
    })

    it('should return an empty list when the cordons cannot be fetched and OVERRIDE_CORDON is set', async () => {
      process.env.OVERRIDE_CORDON = 'https://example.com/incident-123'
      fetchRuntimeMetadataServiceMock.mock.mockImplementation(() => Promise.reject(new Error('RMS unavailable')))

      assert.deepEqual(await findActiveCordons([US1_TARGET]), [])
      assert.match(warnings(), /Failed to check cordons/)
      assert.match(warnings(), /Reason: https:\/\/example\.com\/incident-123/)
    })
  })

  describe('formatSkippedTargets', () => {
    it('should list the targets, the cordon details and how to override', async () => {
      const { formatSkippedTargets } = await import('./checkCordons.ts')

      const message = formatSkippedTargets(
        [{ type: 'datacenter', name: 'us1.prod.dog' }],
        [US1_DATACENTER_CORDON, PROD_ENVIRONMENT_CORDON]
      )

      assert.match(message, /active cordons for us1\.prod\.dog/)
      assert.match(message, /cordon-us1: datacenter us1\.prod\.dog, hard, incident-123/)
      assert.match(message, /Stop deployments in us1/)
      assert.match(message, /cordon-prod: environment prod, soft, Planned freeze/)
      assert.match(message, /OVERRIDE_CORDON=/)
    })
  })

  describe('findCordonedDatacenters', () => {
    it('should return an empty map when no cordon is active', async () => {
      const cordoned = await findCordonedDatacenters(['us1', 'eu1'])

      assert.equal(cordoned.size, 0)
      assert.deepEqual(requestedPaths(), [
        '/v2/datacenters/us1.prod.dog/cordons',
        '/v2/datacenters/eu1.prod.dog/cordons',
      ])
    })

    it('should return only the cordoned datacenters', async () => {
      mockCordonResponses({ '/v2/datacenters/us1.prod.dog/cordons': { cordons: [US1_DATACENTER_CORDON] } })

      const cordoned = await findCordonedDatacenters(['eu1', 'us1', 'ap1'])

      assert.deepEqual([...cordoned.entries()], [['us1', [US1_DATACENTER_CORDON]]])
    })

    it('should return every datacenter covered by an environment cordon', async () => {
      mockCordonResponses({
        '/v2/datacenters/us1.prod.dog/cordons': { cordons: [PROD_ENVIRONMENT_CORDON] },
        '/v2/datacenters/eu1.prod.dog/cordons': { cordons: [PROD_ENVIRONMENT_CORDON] },
      })

      const cordoned = await findCordonedDatacenters(['us1', 'eu1'])

      assert.deepEqual([...cordoned.keys()], ['us1', 'eu1'])
    })

    it('should return gov when one of the gov datacenters is cordoned', async () => {
      const govCordon = { ...US1_DATACENTER_CORDON, name: 'cordon-gov', resourceId: 'us2.fed.dog' }
      mockCordonResponses({ '/v2/datacenters/us2.fed.dog/cordons': { cordons: [govCordon] } })

      const cordoned = await findCordonedDatacenters(['gov'])

      assert.deepEqual([...cordoned.entries()], [['gov', [govCordon]]])
    })

    it('should return an empty map and log the bypass when OVERRIDE_CORDON is set', async () => {
      process.env.OVERRIDE_CORDON = 'https://example.com/incident-123'
      mockCordonResponses({ '/v2/datacenters/us1.prod.dog/cordons': { cordons: [US1_DATACENTER_CORDON] } })

      const cordoned = await findCordonedDatacenters(['us1'])

      assert.equal(cordoned.size, 0)
      assert.match(warnings(), /Bypassing active cordons for us1\.prod\.dog/)
      assert.match(warnings(), /Reason: https:\/\/example\.com\/incident-123/)
    })

    it('should fail closed when the cordons cannot be fetched', async () => {
      fetchRuntimeMetadataServiceMock.mock.mockImplementation(() => Promise.reject(new Error('RMS unavailable')))

      await assert.rejects(
        findCordonedDatacenters(['us1', 'eu1']),
        /Failed to check cordons for us1\.prod\.dog, eu1\.prod\.dog/
      )
    })

    it('should return an empty map when the cordons cannot be fetched and OVERRIDE_CORDON is set', async () => {
      process.env.OVERRIDE_CORDON = 'https://example.com/incident-123'
      fetchRuntimeMetadataServiceMock.mock.mockImplementation(() => Promise.reject(new Error('RMS unavailable')))

      const cordoned = await findCordonedDatacenters(['us1'])

      assert.equal(cordoned.size, 0)
      assert.match(warnings(), /Failed to check cordons/)
    })
  })

  describe('cordon skip file', () => {
    let previousCwd: string
    let tempDir: string

    beforeEach(() => {
      previousCwd = process.cwd()
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cordon-skip-'))
      process.chdir(tempDir)
    })

    afterEach(() => {
      process.chdir(previousCwd)
      fs.rmSync(tempDir, { recursive: true, force: true })
    })

    it('should read back the cordons written by writeCordonSkip', async () => {
      const { readCordonSkip, writeCordonSkip } = await import('./checkCordons.ts')

      writeCordonSkip({ cordons: [US1_DATACENTER_CORDON] })

      assert.deepEqual(readCordonSkip(), { cordons: [US1_DATACENTER_CORDON] })
    })

    it('should return undefined when the job was not skipped', async () => {
      const { readCordonSkip } = await import('./checkCordons.ts')

      assert.equal(readCordonSkip(), undefined)
    })
  })

  describe('formatSkippedDatacenters', () => {
    it('should list the skipped datacenters, their cordons once, and how to catch up', async () => {
      const { formatSkippedDatacenters } = await import('./checkCordons.ts')

      const message = formatSkippedDatacenters(
        new Map([
          ['us1', [US1_DATACENTER_CORDON, PROD_ENVIRONMENT_CORDON]],
          ['eu1', [PROD_ENVIRONMENT_CORDON]],
        ])
      )

      assert.match(message, /Skipped cordoned datacenters: us1, eu1/)
      assert.match(message, /cordon-us1: datacenter us1\.prod\.dog/)
      assert.equal(message.match(/cordon-prod/g)?.length, 1)
      assert.match(message, /deploy-manual pipeline/)
      assert.match(message, /OVERRIDE_CORDON=/)
    })
  })
})
