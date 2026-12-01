import { registerCleanupTask } from '@datadog/browser-core/test'
import type { ReactDevToolsHook } from './installReactDevtoolsHook'
import { installReactDevtoolsHook } from './installReactDevtoolsHook'

interface GlobalWithHook {
  __REACT_DEVTOOLS_GLOBAL_HOOK__?: ReactDevToolsHook
}

describe('installReactDevtoolsHook', () => {
  let originalHook: ReactDevToolsHook | undefined

  beforeEach(() => {
    originalHook = (window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__
    delete (window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__
    registerCleanupTask(() => {
      if (originalHook === undefined) {
        delete (window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__
      } else {
        ;(window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__ = originalHook
      }
    })
  })

  it('installs a minimal React-compatible hook when missing and supports react-dom inject()', () => {
    const hook = installReactDevtoolsHook()!

    expect(hook).toBeDefined()
    expect((window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__).toBe(hook)
    expect(hook.isDisabled).toBe(false)
    expect(hook.supportsFiber).toBe(true)
    expect(hook.renderers).toEqual(jasmine.any(Map))
    expect(hook.onCommitFiberRoot).toEqual(jasmine.any(Function))
    expect(hook.onCommitFiberUnmount).toEqual(jasmine.any(Function))
    expect(hook.onScheduleFiberRoot).toEqual(jasmine.any(Function))
    expect(hook.onPostCommitFiberRoot).toEqual(jasmine.any(Function))
    expect(hook.checkDCE).toEqual(jasmine.any(Function))
    expect(hook.setStrictMode).toEqual(jasmine.any(Function))

    // Simulate react-dom's registration sequence
    expect(!hook.isDisabled && hook.supportsFiber).toBe(true)
    const renderer1 = { rendererPackageName: 'react-dom', version: '19.3.1' }
    const renderer2 = { rendererPackageName: 'react-dom', version: '19.3.1' }
    const id1 = hook.inject!(renderer1)
    const id2 = hook.inject!(renderer2)

    expect(id1).toBe(1)
    expect(id2).toBe(2)
    expect(hook.renderers!.get(1)).toBe(renderer1)
    expect(hook.renderers!.get(2)).toBe(renderer2)

    // Calling no-op lifecycle callbacks does not throw
    expect(() => {
      hook.checkDCE!(() => undefined)
      hook.setStrictMode!(id1, true)
      hook.onScheduleFiberRoot!(id1, {}, null)
      hook.onCommitFiberRoot!(id1, {}, 0, false)
      hook.onPostCommitFiberRoot!(id1, {})
      hook.onCommitFiberUnmount!(id1, {})
    }).not.toThrow()
  })

  it('is idempotent and never installs twice or resets registered renderers', () => {
    const first = installReactDevtoolsHook()!
    const renderer = { rendererPackageName: 'react-dom' }
    const id = first.inject!(renderer)

    const second = installReactDevtoolsHook()!

    expect(second).toBe(first)
    expect((window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__).toBe(first)
    expect(second.renderers!.get(id)).toBe(renderer)
    expect(second.inject!({ rendererPackageName: 'second' })).toBe(id + 1)
  })

  it('preserves an existing hook without overwriting it', () => {
    const existingInject = jasmine.createSpy('inject').and.returnValue(42)
    const existingOnCommit = jasmine.createSpy('onCommitFiberRoot')
    const existingHook: ReactDevToolsHook = {
      isDisabled: false,
      supportsFiber: true,
      renderers: new Map(),
      inject: existingInject,
      onCommitFiberRoot: existingOnCommit,
      customDevToolsProp: 'kept',
    }
    ;(window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__ = existingHook

    const result = installReactDevtoolsHook()

    expect(result).toBe(existingHook)
    expect((window as GlobalWithHook).__REACT_DEVTOOLS_GLOBAL_HOOK__).toBe(existingHook)
    expect(result!.inject).toBe(existingInject)
    expect(result!.onCommitFiberRoot).toBe(existingOnCommit)
    expect(result!.customDevToolsProp).toBe('kept')
  })
})
