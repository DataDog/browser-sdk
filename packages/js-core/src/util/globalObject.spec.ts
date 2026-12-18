import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCleanupTask } from '../../../browser-core/test'
import { isNodeLikeEnvironment } from './globalObject'

describe('isNodeLikeEnvironment', () => {
  beforeEach(() => {
    registerCleanupTask(() => vi.unstubAllGlobals())
  })

  it('should return false when there is no process on globalObject', () => {
    vi.stubGlobal('process', undefined)

    expect(isNodeLikeEnvironment()).toBe(false)
  })

  it('should return true when process exposes a Node.js version', () => {
    vi.stubGlobal('process', { versions: { node: '22.0.0' } })

    expect(isNodeLikeEnvironment()).toBe(true)
  })
})
