import { expect, test } from '@playwright/test'
import { createTest, getTestServers } from '../../../lib/framework'
import type { SalesforceApp } from '../../../lib/framework'

// Skip non chromium browsers because --disable-web-security is chromium-only.
test.skip(() => test.info().project.name !== 'chromium', 'Salesforce app is tested on chromium only')

// Bypass CSP and CORS restrictions in the Salesforce app.
test.use({
  bypassCSP: true,
  launchOptions: { args: ['--disable-web-security'] },
})

const baseSalesforceRumConfiguration = {
  sessionReplaySampleRate: 0,
}

const salesforceApps: Array<{ app: SalesforceApp; usesPackage?: boolean }> = [
  { app: 'lwc' },
  { app: 'experience-cloud' },
  { app: 'experience-cloud-headmarkup' },
  // The same apps with the Datadog RUM managed package instead of their init component. They only exist in the
  // scratch org created by scripts/test-salesforce-package.ts
  { app: 'lwc', usesPackage: true },
  { app: 'experience-cloud', usesPackage: true },
]

test.beforeEach(async ({ page }, { title }) => {
  if (!title.includes('@salesforce-package')) {
    return
  }

  // Lightning is slow in a new scratch org
  test.setTimeout(90_000)

  // The package has no `proxy` property, so redirect its requests to the test intake
  const servers = await getTestServers()
  await page.route(/^https:\/\/browser-intake-[^/]+\/api\/v2\//, async (route) => {
    const { pathname, search } = new URL(route.request().url())
    const intakeUrl = new URL(servers.datadogHttpApi.origin)
    intakeUrl.searchParams.set('ddforward', pathname + search)
    await fetch(intakeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: route.request().postData(),
    })
    await route.fulfill({ status: 202, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
})

createTest('salesforce experience-cloud-headmarkup session replay')
  .withRum({ ...baseSalesforceRumConfiguration, sessionReplaySampleRate: 100 })
  .withSalesforceApp('experience-cloud-headmarkup')
  .run(async ({ page, intakeRegistry, flushEvents }) => {
    await expect(page.getByTestId('home-custom-actions')).toBeVisible({ timeout: 30000 })

    await flushEvents()

    expect(intakeRegistry.replaySegments.length).toBeGreaterThanOrEqual(1)
  })

for (const { app, usesPackage } of salesforceApps) {
  // The "@salesforce-package" tag keeps these tests out of the regular CI (see .gitlab-ci.yml). They need a scratch
  // org with the package installed, and the package only changes when we create a new version. Run them with
  // `yarn salesforce:test-package` before promoting a version.
  const name = usesPackage ? `package ${app} @salesforce-package` : app
  const canCallRumFromComponents = app !== 'experience-cloud-headmarkup'

  createTest(`salesforce ${name} views`)
    .withRum(baseSalesforceRumConfiguration)
    .withSalesforceApp(app)
    .run(async ({ page, intakeRegistry, flushEvents }) => {
      await expect(page.getByTestId('home-custom-actions')).toBeVisible({ timeout: 30000 })

      await page.getByRole('link', { name: 'Product Explorer' }).click()
      await expect(page.getByTestId('product-explorer')).toBeVisible({ timeout: 30000 })

      await flushEvents()

      const homeView = intakeRegistry.rumViewEvents.find((e) => e.view.loading_type === 'initial_load')
      expect(homeView).toBeDefined()

      const productExplorerView = intakeRegistry.rumViewEvents.find((e) => e.view.loading_type === 'route_change')
      expect(productExplorerView).toBeDefined()
    })

  createTest(`salesforce ${name} resources`)
    .withRum(baseSalesforceRumConfiguration)
    .withSalesforceApp(app)
    .run(async ({ page, intakeRegistry, flushEvents }) => {
      await expect(page.getByTestId('home-custom-actions')).toBeVisible({ timeout: 30000 })

      // A request still pending on page exit is not reported
      // In the future remove this workaround.
      const requestsFinished = Promise.all([
        page.waitForEvent('requestfinished', (request) => request.url().includes('dd-fetch-test')),
        page.waitForEvent('requestfinished', (request) => request.url().includes('dd-xhr-test')),
      ])
      await page.getByTestId('fetch-resource').click()
      await page.getByTestId('xhr-resource').click()
      await requestsFinished

      await flushEvents()

      const resourceTypes = new Set(intakeRegistry.rumResourceEvents.map((e) => e.resource.type))
      // TODO(RUM-19516): re-add 'image', quarantined because its resource event is sometimes lost on page exit
      for (const resourceType of ['document', 'other', 'xhr', 'fetch'] as const) {
        expect(
          resourceTypes.has(resourceType),
          `missing resource type "${resourceType}", got: [${[...resourceTypes].join(', ')}]`
        ).toBe(true)
      }
    })

  createTest(`salesforce ${name} long tasks${canCallRumFromComponents ? ' and vitals' : ''}`)
    .withRum(baseSalesforceRumConfiguration)
    .withSalesforceApp(app)
    .run(async ({ page, intakeRegistry, flushEvents }) => {
      await expect(page.getByTestId('home-custom-actions')).toBeVisible({ timeout: 30000 })

      await page.getByTestId('long-task').click()
      if (canCallRumFromComponents) {
        await page.getByRole('button', { name: 'Add Duration Vital' }).click()
      }

      await flushEvents()

      expect(intakeRegistry.rumLongTaskEvents.length).toBeGreaterThanOrEqual(1)
      if (canCallRumFromComponents) {
        expect(intakeRegistry.rumVitalEvents.length).toBeGreaterThanOrEqual(1)
      }
    })

  createTest(`salesforce ${name} actions`)
    .withRum(baseSalesforceRumConfiguration)
    .withSalesforceApp(app)
    .run(async ({ page, intakeRegistry, flushEvents }) => {
      await expect(page.getByTestId('home-custom-actions')).toBeVisible({ timeout: 30000 })

      await page.getByTestId('custom-action-1').click()

      await flushEvents()

      const actionTypes = new Set(intakeRegistry.rumActionEvents.map((e) => e.action.type))
      expect(actionTypes.has('click')).toBe(true)

      if (canCallRumFromComponents) {
        const customAction = intakeRegistry.rumActionEvents.find(
          (e) => e.action.type === 'custom' && e.action.target?.name?.includes('custom action 1') === true
        )
        expect(customAction).toBeDefined()
      }
    })

  createTest(`salesforce ${name} errors`)
    .withRum(baseSalesforceRumConfiguration)
    .withSalesforceApp(app)
    .run(async ({ page, intakeRegistry, flushEvents, withBrowserLogs }) => {
      await expect(page.getByTestId('home-custom-actions')).toBeVisible({ timeout: 30000 })

      if (canCallRumFromComponents) {
        await page.getByTestId('custom-error-1').click()
      }
      await page.getByTestId('runtime-error').click()
      await page.evaluate(() => window.console.error('salesforce console error test'))

      await flushEvents()

      const consoleError = intakeRegistry.rumErrorEvents.find(
        (e) => e.error.source === 'console' && e.error.message?.includes('salesforce console error test') === true
      )
      expect(consoleError).toBeDefined()

      withBrowserLogs((logs) => {
        expect(logs.filter((log) => log.level === 'error').length).toBeGreaterThanOrEqual(1)
      })

      const errorEvent = intakeRegistry.rumErrorEvents.find(
        (e) => e.error.message?.includes('salesforce direct runtime error test') === true
      )
      expect(errorEvent).toBeDefined()

      if (canCallRumFromComponents) {
        const customError = intakeRegistry.rumErrorEvents.find(
          (e) => e.error.source === 'custom' && e.error.message?.includes('custom error 1') === true
        )
        expect(customError).toBeDefined()
      }
    })

  if (usesPackage) {
    // The tests above check that the SDK collects the same events from the package. This one checks what only the
    // package has: the configuration comes from the component properties, and customer code uses
    // `datadog/datadogRumApi` because Lightning Web Security isolates `window.DD_RUM` in the package namespace.
    createTest(`salesforce ${name} component properties and customer API`)
      .withSalesforceApp(app)
      .run(async ({ page, intakeRegistry, flushEvents }) => {
        await expect(page.getByTestId('home-custom-actions')).toBeVisible({ timeout: 30000 })

        await page.getByRole('button', { name: 'Custom Action 1' }).click()
        await page.getByRole('button', { name: 'Custom Action 2' }).click()

        await flushEvents()

        for (const event of intakeRegistry.rumEvents) {
          expect(event.service).toBe('sf-package-app')
          expect(event.ddtags).toContain('env:dev')
        }

        // The `beforeSend` callback of the test app modifies "custom action 1" and discards "custom action 2"
        const customActions = intakeRegistry.rumActionEvents.filter((event) => event.action.type === 'custom')
        expect(customActions.map((event) => event.action.target?.name)).toEqual(['custom action 1'])
        // Make sure that the isolation is on, otherwise this test does not check the customer setup
        expect(customActions[0].context).toMatchObject({ modifiedByBeforeSend: true, globalRumType: 'undefined' })
      })
  }
}
