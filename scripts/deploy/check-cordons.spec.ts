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
  const checkCordonsMock = mock.fn((): Promise<void> => Promise.resolve())
  const findActiveCordonsMock = mock.fn((): Promise<Cordon[]> => Promise.resolve([]))
  const writeCordonSkipMock = mock.fn()
  let main: (...args: string[]) => Promise<{ skipped: boolean }>

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, './lib/checkCordons.ts'), {
      checkCordons: checkCordonsMock,
      findActiveCordons: findActiveCordonsMock,
      writeCordonSkip: writeCordonSkipMock,
    })
    await mockModule(path.resolve(import.meta.dirname, '../lib/executionUtils.ts'), {
      printWarning: mock.fn(),
    })
    ;({ main } = await import('./check-cordons.ts'))
  })

  beforeEach(() => {
    checkCordonsMock.mock.resetCalls()
    findActiveCordonsMock.mock.resetCalls()
    findActiveCordonsMock.mock.mockImplementation(() => Promise.resolve([]))
    writeCordonSkipMock.mock.resetCalls()
  })

  it('should fail on an active cordon without --skip', async () => {
    checkCordonsMock.mock.mockImplementationOnce(() => Promise.reject(new Error('Active cordons')))

    await assert.rejects(main('--datacenter', 'us1.prod.dog'), /Active cordons/)
    assert.deepEqual(checkCordonsMock.mock.calls[0].arguments, [[{ type: 'datacenter', name: 'us1.prod.dog' }]])
    assert.equal(findActiveCordonsMock.mock.callCount(), 0)
  })

  it('should not skip when no cordon is active with --skip', async () => {
    assert.deepEqual(await main('--datacenter', 'us1.prod.dog', '--skip'), { skipped: false })
    assert.equal(writeCordonSkipMock.mock.callCount(), 0)
    assert.equal(checkCordonsMock.mock.callCount(), 0)
  })

  it('should write the cordons and skip on an active cordon with --skip', async () => {
    findActiveCordonsMock.mock.mockImplementation(() => Promise.resolve([CORDON]))

    assert.deepEqual(await main('--datacenter', 'us1.prod.dog', '--skip'), { skipped: true })
    assert.deepEqual(writeCordonSkipMock.mock.calls[0].arguments, [[CORDON]])
  })

  it('should require a target', async () => {
    await assert.rejects(main('--skip'), /At least one --environment or --datacenter/)
  })
})
