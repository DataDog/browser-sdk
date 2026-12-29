import assert from 'node:assert/strict'
import path from 'node:path'
import { before, beforeEach, describe, it, mock } from 'node:test'
import { mockModule } from './lib/testHelpers.ts'
import type { Cordon } from './lib/checkCordons.ts'

const CORDON: Cordon = {
  name: 'cordon-us1',
  resourceType: 'datacenter',
  resourceId: 'us1.prod.dog',
  description: 'Planned freeze',
}

describe('check-cordons', () => {
  const findActiveCordonsMock = mock.fn((): Promise<Cordon[]> => Promise.resolve([]))
  const writeCordonSkipMock = mock.fn()
  let main: (...args: string[]) => Promise<{ skipped: boolean }>

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, './lib/checkCordons.ts'), {
      findActiveCordons: findActiveCordonsMock,
      writeCordonSkip: writeCordonSkipMock,
    })
    await mockModule(path.resolve(import.meta.dirname, '../lib/executionUtils.ts'), {
      printWarning: mock.fn(),
    })
    ;({ main } = await import('./check-cordons.ts'))
  })

  beforeEach(() => {
    findActiveCordonsMock.mock.resetCalls()
    findActiveCordonsMock.mock.mockImplementation(() => Promise.resolve([]))
    writeCordonSkipMock.mock.resetCalls()
  })

  it('should not skip when no cordon is active', async () => {
    assert.deepEqual(await main('--datacenter', 'us1.prod.dog', '--environment', 'prod'), { skipped: false })
    assert.deepEqual(findActiveCordonsMock.mock.calls[0].arguments, [
      [
        { type: 'environment', name: 'prod' },
        { type: 'datacenter', name: 'us1.prod.dog' },
      ],
    ])
    assert.equal(writeCordonSkipMock.mock.callCount(), 0)
  })

  it('should write the cordons and skip on an active cordon', async () => {
    findActiveCordonsMock.mock.mockImplementation(() => Promise.resolve([CORDON]))

    assert.deepEqual(await main('--datacenter', 'us1.prod.dog'), { skipped: true })
    assert.deepEqual(writeCordonSkipMock.mock.calls[0].arguments, [{ cordons: [CORDON] }])
  })

  it('should require a target', async () => {
    await assert.rejects(main(), /At least one --environment or --datacenter/)
  })
})
