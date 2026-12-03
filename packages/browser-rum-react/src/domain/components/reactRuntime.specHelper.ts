import { globalObject } from '@datadog/js-core/util'
import { registerCleanupTask } from '@datadog/browser-core/test'
import type { ReactContext } from './reactRuntime'

type GlobalWithRuntime = typeof globalObject & { $dd_rc?: unknown }

interface Frame {
  c: string | undefined
  hk?: string
  a?: number
}

export type FakeReactRuntime = ReturnType<typeof installFakeReactRuntime>

// The context stack of the build plugins' `$dd_rc` runtime (`rum.react`), as its snippet defines it.
export function installFakeReactRuntime({ reactVersion = '19.1.0' }: { reactVersion?: string } = {}) {
  const frames: Frame[] = []
  const tags = new WeakMap<object, ReactContext>()
  const push = (frame: Frame) => frames.push(frame)
  const pop = (token: number) => {
    if (token > 0 && frames.length >= token) {
      frames.length = token - 1
    }
  }
  const top = () => frames[frames.length - 1] as Frame | undefined
  const runtime = {
    v: 4,
    devtools: { renderers: [{ id: 1, version: reactVersion }], onCommit: () => undefined },
    // A component render.
    r: (id: string) => push({ c: id }),
    // A function created in a component or a hook.
    i: (id: string, hookId?: string) => push({ c: id, hk: hookId }),
    o: pop,
    k: () => {
      const frame = top()
      return frame?.c ? { c: frame.c, hk: frame.hk } : undefined
    },
    // An async function inheriting its caller's context (`asyncContext`).
    j: (frame: { c: string; hk?: string } | undefined) => push({ c: frame?.c, hk: frame?.hk, a: 1 }),
    x: (error: unknown, token: number) => {
      const frame = frames[token - 1]
      if (frame?.c && typeof error === 'object' && error !== null && !tags.has(error)) {
        tags.set(error, { c: frame.c, hk: frame.hk, a: frame.a })
      }
    },
    current: (): ReactContext | undefined => {
      const frame = top()
      return frame?.c ? { c: frame.c, hk: frame.hk, a: frame.a } : undefined
    },
    tag: (error: unknown) => (typeof error === 'object' && error !== null ? tags.get(error) : undefined),
  }
  ;(globalObject as GlobalWithRuntime).$dd_rc = runtime
  registerCleanupTask(() => {
    delete (globalObject as GlobalWithRuntime).$dd_rc
  })
  return {
    runtime,
    // Runs `fn` as instrumented code does: with a pushed context, tagging the errors it throws.
    runAs: <Result>(push: () => number, fn: () => Result): Result => {
      const token = push()
      try {
        return fn()
      } catch (error) {
        runtime.x(error, token)
        throw error
      } finally {
        pop(token)
      }
    },
  }
}

// What the build plugins' `$dd_rc.s` does.
export function stamp<T extends object>(target: T, id: string): T {
  return Object.defineProperty(target, '$dd', { value: { id, f: 0 }, configurable: true })
}
