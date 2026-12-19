import { describe, expect, it, vi } from 'vitest'
import { waitNextMicrotask } from '@datadog/browser-core/test'
import { createPluginInitBuffer } from './pluginInitBuffer'

describe('createPluginInitBuffer', () => {
  it('replays the values added before start', async () => {
    const buffer = createPluginInitBuffer<string>()
    const deliver = vi.fn()
    buffer.add('a')
    buffer.add('b')

    buffer.start(deliver)
    expect(deliver).not.toHaveBeenCalled()

    await waitNextMicrotask()
    expect(deliver.mock.calls).toEqual([['a'], ['b']])
  })

  it('delivers the values added after start synchronously', async () => {
    const buffer = createPluginInitBuffer<string>()
    const deliver = vi.fn()
    buffer.start(deliver)
    await waitNextMicrotask()

    buffer.add('a')

    expect(deliver).toHaveBeenCalledExactlyOnceWith('a')
  })

  it('does not replay the values again when started again', async () => {
    const buffer = createPluginInitBuffer<string>()
    const firstDeliver = vi.fn()
    const secondDeliver = vi.fn()
    buffer.add('before')
    buffer.start(firstDeliver)
    await waitNextMicrotask()

    buffer.start(secondDeliver)
    await waitNextMicrotask()
    buffer.add('after')

    expect(firstDeliver.mock.calls).toEqual([['before']])
    expect(secondDeliver.mock.calls).toEqual([['after']])
  })

  it('does not lose the values when started again in the same task', async () => {
    const buffer = createPluginInitBuffer<string>()
    const firstDeliver = vi.fn()
    const secondDeliver = vi.fn()
    buffer.add('before')

    buffer.start(firstDeliver)
    buffer.start(secondDeliver)
    await waitNextMicrotask()

    expect(firstDeliver).not.toHaveBeenCalled()
    expect(secondDeliver.mock.calls).toEqual([['before']])
  })

  it('keeps the most recent values up to the limit', async () => {
    const buffer = createPluginInitBuffer<number>(2)
    const deliver = vi.fn()
    buffer.add(1)
    buffer.add(2)
    buffer.add(3)

    buffer.start(deliver)
    await waitNextMicrotask()

    expect(deliver.mock.calls).toEqual([[2], [3]])
  })

  it('keeps delivering when a deliver call throws', async () => {
    const buffer = createPluginInitBuffer<string>()
    const deliver = vi.fn((value: string) => {
      if (value === 'a') {
        throw new Error('boom')
      }
    })
    buffer.add('a')
    buffer.add('b')

    buffer.start(deliver)
    await waitNextMicrotask()

    expect(deliver.mock.calls).toEqual([['a'], ['b']])
  })

  it('stops delivering once stopped', async () => {
    const buffer = createPluginInitBuffer<string>()
    const deliver = vi.fn()
    buffer.start(deliver)
    await waitNextMicrotask()

    buffer.stop()
    buffer.add('a')

    expect(deliver).not.toHaveBeenCalled()
  })
})
