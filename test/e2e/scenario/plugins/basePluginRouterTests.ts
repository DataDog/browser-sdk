import { test, expect } from '@playwright/test'
import { createTest } from '../../lib/framework'
import { renewSession } from '../../lib/helpers/session'

type TestBuilder = ReturnType<typeof createTest>

interface RouterConfig {
  homeViewName: string
  homeUrlPattern: string | RegExp
  userRouteName: string
  guidesRouteName: string
}

interface RouterPluginTestConfig {
  name: string
  loadApp: (builder: TestBuilder) => TestBuilder
  viewPrefix: string
  plugin?: {
    name: string
    integrations?: string[]
  }
  router: RouterConfig
}

export function runBasePluginRouterTests(configs: RouterPluginTestConfig[]) {
  for (const { name, loadApp, viewPrefix, plugin, router } of configs) {
    const { homeViewName, homeUrlPattern, userRouteName, guidesRouteName } = router

    test.describe(`base plugin: ${name}`, () => {
      test.describe('router', () => {
        if (plugin) {
          loadApp(createTest('should send router configuration telemetry').withRum()).run(
            async ({ flushEvents, intakeRegistry }) => {
              await flushEvents()

              expect(intakeRegistry.telemetryConfigurationEvents).toHaveLength(1)
              const pluginConfiguration =
                intakeRegistry.telemetryConfigurationEvents[0].telemetry.configuration.plugins?.find(
                  ({ name }) => name === plugin.name
                )
              expect(pluginConfiguration).toEqual(expect.objectContaining({ name: plugin.name, router: true }))
              expect(pluginConfiguration?.integrations).toEqual(plugin.integrations)
            }
          )
        }

        loadApp(createTest('should track initial home view').withRum()).run(async ({ flushEvents, intakeRegistry }) => {
          await flushEvents()

          const viewEvents = intakeRegistry.rumViewEvents
          expect(viewEvents.length).toBeGreaterThan(0)
          const firstView = viewEvents[0]
          expect(firstView.view.name).toBe(homeViewName)
          expect(firstView.view.loading_type).toBe('initial_load')
        })

        loadApp(createTest('should normalize dynamic routes and preserve real URLs and referrers').withRum()).run(
          async ({ page, flushEvents, intakeRegistry, baseUrl }) => {
            const baseOrigin = new URL(baseUrl).origin

            // Home → Guides → Home → User → Home
            await page.click('text=Go to Guides 123')
            await page.waitForURL('**/guides/123')

            await page.click('text=Back to Home')
            await page.waitForURL(homeUrlPattern)

            await page.click('text=Go to User 42')
            await page.waitForURL('**/user/42?admin=true')

            await page.click('text=Back to Home')
            await page.waitForURL(homeUrlPattern)

            await flushEvents()

            const viewEvents = intakeRegistry.rumViewEvents

            const homeView = viewEvents.find((e) => e.view.name === homeViewName)
            expect(homeView).toBeDefined()

            const guidesView = viewEvents.find((e) => e.view.name === `${viewPrefix}${guidesRouteName}`)
            expect(guidesView).toBeDefined()
            expect(guidesView?.view.loading_type).toBe('route_change')
            expect(guidesView?.view.url).toContain('/guides/123')
            expect(guidesView?.view.referrer).toBe(baseUrl)

            const userView = viewEvents.find((e) => e.view.name === `${viewPrefix}${userRouteName}`)
            expect(userView).toBeDefined()
            expect(userView?.view.loading_type).toBe('route_change')
            expect(userView?.view.url).toBe(`${baseOrigin}${viewPrefix}/user/42?admin=true`)
            expect(userView?.view.referrer).toBe(`${baseOrigin}${homeViewName}`)
          }
        )

        loadApp(createTest('should track SPA navigation with loading_time').withRum()).run(
          async ({ page, flushEvents, intakeRegistry }) => {
            await page.waitForLoadState('networkidle')
            await page.click('text=Go to User 42')
            await page.waitForURL('**/user/42?admin=true')

            await page.click('text=Back to Home')
            await page.waitForURL(homeUrlPattern)

            await flushEvents()

            const homeView = intakeRegistry.rumViewEvents.find(
              (e) =>
                e.view.name === homeViewName &&
                e.view.loading_type === 'initial_load' &&
                e.view.loading_time !== undefined
            )
            expect(homeView).toBeDefined()
            expect(homeView?.view.loading_time).toBeGreaterThan(0)
          }
        )

        loadApp(createTest('should not create a new view when query params change').withRum()).run(
          async ({ page, flushEvents, intakeRegistry }) => {
            await page.click('text=Go to User 42')
            await page.waitForURL('**/user/42?admin=true')

            await page.click('text=Change query params')
            await page.waitForURL('**/user/42?admin=false')

            await page.click('text=Back to Home')
            await page.waitForURL(homeUrlPattern)

            await flushEvents()

            const userView = intakeRegistry.rumViewEvents.find((e) => e.view.name === `${viewPrefix}${userRouteName}`)
            expect(userView).toBeDefined()

            const queryParamsView = intakeRegistry.rumViewEvents.find((e) => e.view.url?.includes('admin=false'))
            expect(queryParamsView).toBeUndefined()
          }
        )

        loadApp(createTest('should use the current url in the view created by a session renewal').withRum()).run(
          async ({ page, flushEvents, intakeRegistry, browserContext }) => {
            await page.click('text=Go to User 42')
            await page.waitForURL('**/user/42?admin=true')

            // Changes the url without starting a new view
            await page.click('text=Change query params')
            await page.waitForURL('**/user/42?admin=false')

            await renewSession(page, browserContext)
            await flushEvents()

            // Plugins give startView() the url of the navigation. After the url changed without a new
            // view, the renewed view must use the page url, not that stale one.
            const renewedView = intakeRegistry.rumViewEvents.find((e) => e.view.loading_type === 'session_renewal')
            expect(renewedView?.view.url).toContain('/user/42?admin=false')
          }
        )

        loadApp(
          createTest('should track navigations between different concrete URLs of the same dynamic route').withRum()
        ).run(async ({ page, flushEvents, intakeRegistry }) => {
          await page.click('text=Go to User 42')
          await page.waitForURL('**/user/42?admin=true')

          await page.click('text=Go to User 999')
          await page.waitForURL('**/user/999?admin=true')

          await page.click('text=Back to Home')
          await page.waitForURL(homeUrlPattern)

          await flushEvents()

          const user42View = intakeRegistry.rumViewEvents.find(
            (e) => e.view.name === `${viewPrefix}${userRouteName}` && e.view.url?.includes('/user/42')
          )
          const user999View = intakeRegistry.rumViewEvents.find(
            (e) => e.view.name === `${viewPrefix}${userRouteName}` && e.view.url?.includes('/user/999')
          )
          expect(user42View).toBeDefined()
          expect(user999View).toBeDefined()
          expect(user999View?.view.referrer).toContain('/user/42')
        })
      })
    })
  }
}
