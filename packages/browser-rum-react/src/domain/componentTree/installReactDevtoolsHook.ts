export interface ReactDevToolsHook {
  isDisabled?: boolean
  supportsFiber?: boolean
  renderers?: Map<number, unknown>
  inject?: (renderer: unknown) => number
  onCommitFiberRoot?: (this: unknown, rendererId: number, root: any, ...rest: unknown[]) => unknown
  onCommitFiberUnmount?: (rendererId: number, fiber: unknown) => void
  onScheduleFiberRoot?: (rendererId: number, root: unknown, children: unknown) => void
  onPostCommitFiberRoot?: (rendererId: number, root: unknown) => void
  checkDCE?: (fn: unknown) => void
  setStrictMode?: (rendererId: number, isStrictMode: boolean) => void
  [key: string]: unknown
}

interface GlobalWithReactDevToolsHook {
  __REACT_DEVTOOLS_GLOBAL_HOOK__?: ReactDevToolsHook
}

/**
 * EXPERIMENTAL: Install a minimal React-compatible `__REACT_DEVTOOLS_GLOBAL_HOOK__` on `window`
 * if none is already present.
 *
 * React checks `__REACT_DEVTOOLS_GLOBAL_HOOK__` once when `react-dom` evaluates, so this must run
 * BEFORE `react-dom` is imported (for example via `import '@datadog/browser-rum-react/devtools-hook'`
 * as the first import of your application entry file, or an inline `<script>` in `<head>`).
 *
 * Safe to call multiple times: if a hook already exists (such as React DevTools or `react-refresh`),
 * it is returned untouched.
 */
export function installReactDevtoolsHook(): ReactDevToolsHook | undefined {
  if (typeof window === 'undefined') {
    return undefined
  }

  const globalObject = window as unknown as GlobalWithReactDevToolsHook
  if (globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__) {
    return globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__
  }

  let nextRendererId = 1
  const renderers = new Map<number, unknown>()
  const hook: ReactDevToolsHook = {
    isDisabled: false,
    supportsFiber: true,
    renderers,
    inject(renderer: unknown) {
      const id = nextRendererId++
      renderers.set(id, renderer)
      return id
    },
    onCommitFiberRoot: () => undefined,
    onCommitFiberUnmount: () => undefined,
    onScheduleFiberRoot: () => undefined,
    onPostCommitFiberRoot: () => undefined,
    checkDCE: () => undefined,
    setStrictMode: () => undefined,
  }

  try {
    globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook
  } catch {
    return globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__
  }

  return globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__
}
