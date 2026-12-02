import '@datadog/browser-rum-react/devtools-hook'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { datadogRum } from '@datadog/browser-rum'
import { reactPlugin } from '@datadog/browser-rum-react'
import type { RenderReasonsLevel } from '@datadog/browser-rum-react'
import App from './App.tsx'

// Staging / hotdog upload config (disabled by default; never hardcode a real client token here).
// To enable staging intake (`https://browser-intake-datad0g.com/api/v2/profile?...` with `dd.hotdog:teocomp`):
//   VITE_DD_STAGING=true VITE_DD_APPLICATION_ID=<staging-app-id> VITE_DD_CLIENT_TOKEN=<staging-client-token> yarn dev
// Optional overrides:
//   VITE_DD_SITE=datad0g.com
//   VITE_DD_HOTDOG=teocomp
//   VITE_DD_PROFILE_INTAKE_ORIGIN=https://intake.profile.datad0g.com
const env = import.meta.env
const isStagingEnabled = env.VITE_DD_STAGING === 'true'
const site = env.VITE_DD_SITE || (isStagingEnabled ? 'datad0g.com' : 'datadoghq.com')
const hotdogName = env.VITE_DD_HOTDOG || (isStagingEnabled ? 'teocomp' : undefined)
const profileIntakeOrigin = env.VITE_DD_PROFILE_INTAKE_ORIGIN as string | undefined

const VALID_RENDER_REASONS_LEVELS = new Set<RenderReasonsLevel>(['off', 'basic', 'props', 'hooks', 'full'])

function resolveRenderReasonsLevel(): RenderReasonsLevel | undefined {
  const queryLevel = new URLSearchParams(window.location.search).get('renderReasons')
  if (queryLevel && VALID_RENDER_REASONS_LEVELS.has(queryLevel as RenderReasonsLevel)) {
    return queryLevel as RenderReasonsLevel
  }
  const envLevel = env.VITE_DD_RENDER_REASONS as string | undefined
  if (envLevel && VALID_RENDER_REASONS_LEVELS.has(envLevel as RenderReasonsLevel)) {
    return envLevel as RenderReasonsLevel
  }
  return undefined
}

const renderReasons = resolveRenderReasonsLevel()

datadogRum.init({
  applicationId: env.VITE_DD_APPLICATION_ID || 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
  clientToken: env.VITE_DD_CLIENT_TOKEN || 'pubxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
  site,
  ...(profileIntakeOrigin && {
    proxy: ({ path, parameters, subdomain }) => {
      if (path === '/api/v2/profile') {
        return `${profileIntakeOrigin.replace(/\/$/, '')}${path}?${parameters}`
      }
      const domainParts = site.split('.')
      const extension = domainParts.pop()
      const domain = `${subdomain ? `${subdomain}.` : ''}browser-intake-${domainParts.join('-')}.${extension}`
      return `https://${domain}${path}?${parameters}`
    },
  }),
  service: 'react-shopist',
  ...(env.VITE_DD_ENV && { env: env.VITE_DD_ENV }),
  ...(env.VITE_DD_VERSION && { version: env.VITE_DD_VERSION }),
  sessionSampleRate: 100,
  profilingSampleRate: 100,
  compressIntakeRequests: false,
  trackUserInteractions: true,
  plugins: [
    reactPlugin({
      router: true,
      collectComponentTree: true,
      ...(renderReasons && { renderReasons }),
      ...(hotdogName && { profilerTags: [`dd.hotdog:${hotdogName}`] }),
    }),
  ],
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
