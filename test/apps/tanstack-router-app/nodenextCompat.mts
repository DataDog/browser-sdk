// Type-only check, run by `yarn build` with tsconfig.nodenext.json: in an ES module using `nodenext`
// resolution, the router returned by our `createRouter` must stay assignable to TanStack Router's own
// types. TanStack ships distinct ESM and CJS declarations, so this breaks if our declarations make
// TypeScript resolve its CJS ones.
import { createRouter } from '@datadog/browser-rum-react/tanstack-router'
import { createRootRoute, type AnyRouter } from '@tanstack/react-router'

export const router: AnyRouter = createRouter({ routeTree: createRootRoute() })
