import { ONE_HOUR, ONE_MINUTE } from '@datadog/js-core/time'
import { SESSION_STORE_KEY, SESSION_TIME_OUT_DELAY } from '@datadog/browser-core'
import { RecordType } from '@datadog/browser-rum/src/types'
import { test, expect } from '@playwright/test'
import { setCookie } from '../../lib/helpers/browser'
import { expireSession, findSessionCookie, renewSession } from '../../lib/helpers/session'
import { createTest, createWorker, waitForRequests } from '../../lib/framework'

test.describe('rum sessions', () => {
  test.describe('session renewal', () => {
    createTest('create a new View when the session is renewed')
      .withRum()
      .run(async ({ intakeRegistry, flushEvents, browserContext, page }) => {
        await renewSession(page, browserContext)
        await flushEvents()
        const viewEvents = intakeRegistry.rumViewEvents
        const firstViewEvent = viewEvents[0]
        const lastViewEvent = viewEvents[viewEvents.length - 1]
        expect(firstViewEvent.session.id).not.toBe(lastViewEvent.session.id)
        expect(firstViewEvent.view.id).not.toBe(lastViewEvent.view.id)

        const distinctIds = new Set(viewEvents.map((viewEvent) => viewEvent.view.id))
        expect(distinctIds.size).toBe(2)
      })

    createTest('a single fullSnapshot is taken when the session is renewed')
      .withRum()
      .run(async ({ intakeRegistry, flushEvents, browserContext, page }) => {
        await renewSession(page, browserContext)

        await flushEvents()

        expect(intakeRegistry.replaySegments).toHaveLength(2)

        const segment = intakeRegistry.replaySegments.at(-1)!
        expect(segment.creation_reason).toBe('init')
        expect(segment.records[0].type).toBe(RecordType.Meta)
        expect(segment.records[1].type).toBe(RecordType.Focus)
        expect(segment.records[2].type).toBe(RecordType.FullSnapshot)
        expect(segment.records.slice(3).every((record) => record.type !== RecordType.FullSnapshot)).toBe(true)
      })

    createTest('should keep the checkout url in the view created by a session renewal in the app pixel')
      .withWorker(createWorker({ dedicated: true, importScripts: true }).withShopifyAppPixel())
      .run(async ({ intakeRegistry, flushEvents, evaluateInWorker, page }) => {
        await evaluateInWorker(() => {
          // Mock the event Shopify sends when the buyer opens the checkout
          self.shopifyPixelSandbox!.emit('page_viewed', {
            context: { document: { location: { href: 'https://shop.example/checkouts/cn/abc' } } },
          })
          // SESSION_STORE_KEY, inlined because this function runs in the worker
          self.shopifyPixelSandbox!.cookies._dd_s_v2 = 'isExpired=1'
        })
        // The app pixel polls the session cookie every second
        await page.waitForTimeout(1100)

        await evaluateInWorker(() => {
          self.shopifyPixelSandbox!.emit('clicked', {
            context: { document: { location: { href: 'https://shop.example/checkouts/cn/abc' } } },
          })
        })
        await flushEvents()

        // The renewed view must use the url given to startView(), not the worker location (the
        // pixel script url), which doesn't tell which checkout page the buyer was on
        const renewedView = intakeRegistry.rumViewEvents.find((event) => event.view.loading_type === 'session_renewal')
        expect(renewedView?.view.url).toBe('https://shop.example/checkouts/cn/abc')
      })
  })

  test.describe('session freeze/resume', () => {
    createTest('does not send a view update with stale session data when the session expires while the page is frozen')
      .withRum()
      .withMockClock()
      .run(async ({ intakeRegistry, flushEvents, page }) => {
        const initialDate = await page.evaluate(() => Date.now())

        // Fast forward 10 minutes: the view should still be active at this point.
        await page.clock.fastForward('10:00')

        // Simulate a 24-hour page freeze by jumping time without firing timers.
        await page.clock.fastForward('24:00:00')

        await flushEvents()

        expect(intakeRegistry.rumViewEvents).not.toHaveLength(0)
        const staleSessionId = intakeRegistry.rumViewEvents[0].session.id

        // No RUM events and no events with the stale session were sent after the 24-hour freeze.
        // Telemetry is not tied to the session and can still be sent: for example, when telemetry
        // metrics are sampled in (1% of page loads), their periodic timer fires during the freeze and
        // the metric is sent on page exit, without the stale session.
        const eventsSentAfterFreeze = intakeRegistry.rumRequests
          .filter((request) => request.batchTime === null || request.batchTime >= initialDate + ONE_HOUR)
          .flatMap((request) => request.events)
        expect(
          eventsSentAfterFreeze.filter((event) => event.type !== 'telemetry' || event.session?.id === staleSessionId)
        ).toEqual([])

        // View events should only contain data from before the freeze (< 11 minutes of time_spent)
        for (const view of intakeRegistry.rumViewEvents) {
          expect(view.view.time_spent / 1e6 / ONE_MINUTE).toBeLessThan(11)
        }
      })
  })

  test.describe('cross-tab session isolation', () => {
    createTest('a tab should not collect events under another tab session until an interaction happens')
      .withRum()
      .run(async ({ page, intakeRegistry, flushEvents }) => {
        await expireSession(page, page.context())

        // Simulate another tab opening a fresh session
        const otherSessionId = '00000000-0000-0000-0000-000000000000'
        await setCookie(
          page,
          SESSION_STORE_KEY,
          `id=${otherSessionId}&created=${Date.now()}&expire=${Date.now() + 15 * ONE_MINUTE}`,
          ONE_HOUR
        )

        await page.evaluate(() => {
          window.DD_RUM!.addAction('not collected')
        })

        // Makes the tab picks up the new session
        await page.locator('html').click()

        await page.evaluate(() => {
          window.DD_RUM!.addAction('collected')
        })

        await flushEvents()

        const actionEvents = intakeRegistry.rumActionEvents
        expect(actionEvents).toHaveLength(1)
        expect(actionEvents[0].action.target!.name).toBe('collected')
        expect(actionEvents[0].session.id).toBe(otherSessionId)
      })

    createTest('a visible tab with an expired session should not extend another tab session')
      .withRum()
      .withMockClock()
      .run(async ({ page, browserContext }) => {
        // Expire the current session
        await expireSession(page, browserContext)

        // Simulate another tab opening a fresh session
        const otherTabExpire = Date.now() + 15 * ONE_MINUTE
        await setCookie(
          page,
          SESSION_STORE_KEY,
          `id=other-tab-session&created=${Date.now()}&expire=${otherTabExpire}`,
          ONE_HOUR
        )

        await page.clock.fastForward(ONE_MINUTE)

        const cookie = await findSessionCookie(browserContext)
        expect(Number(cookie?.expire)).toEqual(otherTabExpire)
      })
  })

  test.describe('session expiration', () => {
    createTest("don't send events when session is expired")
      // prevent recording start to generate late events
      .withRum({ startSessionReplayRecordingManually: true })
      .run(async ({ intakeRegistry, sendXhr, browserContext, page }) => {
        await expireSession(page, browserContext)
        intakeRegistry.empty()
        await sendXhr('/ok')
        expect(intakeRegistry.isEmpty).toBe(true)
      })
  })
  test.describe('anonymous user id', () => {
    createTest('persists when session is expired')
      .withRum()
      .run(async ({ flushEvents, browserContext, page }) => {
        const anonymousId = (await findSessionCookie(browserContext))?.aid

        await page.evaluate(() => {
          window.DD_RUM!.stopSession()
        })
        await flushEvents()

        expect((await findSessionCookie(browserContext))?.aid).toEqual(anonymousId)
      })

    createTest('persists when session renewed')
      .withRum()
      .run(async ({ browserContext, page }) => {
        const anonymousId = (await findSessionCookie(browserContext))?.aid
        expect(anonymousId).not.toBeNull()

        await page.evaluate(() => {
          window.DD_RUM!.stopSession()
        })
        await page.locator('html').click()

        // The session is not created right away, let's wait until we see a cookie
        await page.waitForTimeout(1000)

        expect((await findSessionCookie(browserContext))?.aid).toEqual(anonymousId)
      })

    createTest('removes anonymous id when tracking consent is withdrawn')
      .withRum()
      .run(async ({ browserContext, page }) => {
        expect((await findSessionCookie(browserContext))?.aid).toBeDefined()

        await page.evaluate(() => {
          window.DD_RUM!.setTrackingConsent('not-granted')
        })

        expect((await findSessionCookie(browserContext))?.aid).toBeUndefined()
      })
  })

  test.describe('manual session expiration', () => {
    createTest('calling stopSession() stops the session')
      .withRum()
      .run(async ({ intakeRegistry, flushEvents, browserContext, page }) => {
        await page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              window.DD_RUM!.stopSession()
              setTimeout(() => {
                // If called directly after `stopSession`, the action start time may be the same as the
                // session end time. In this case, the sopped session is used, and the action is
                // collected.
                // We might want to improve this by having a strict comparison between the event start
                // time and session end time.
                window.DD_RUM!.addAction('foo')
                resolve()
              }, 5)
            })
        )
        await flushEvents()

        expect((await findSessionCookie(browserContext))?.isExpired).toEqual('1')
        expect(intakeRegistry.rumActionEvents).toHaveLength(0)
      })

    createTest('after calling stopSession(), a user interaction starts a new session')
      .withRum()
      .run(async ({ intakeRegistry, flushEvents, browserContext, page }) => {
        await page.evaluate(() => {
          window.DD_RUM!.stopSession()
        })

        await page.locator('html').click()

        // The session is not created right away, let's wait until we see a cookie
        await page.waitForTimeout(1000)

        await page.evaluate(() => {
          window.DD_RUM!.addAction('foo')
        })

        await flushEvents()

        expect((await findSessionCookie(browserContext))?.isExpired).not.toEqual('1')
        expect((await findSessionCookie(browserContext))?.id).toBeDefined()
        expect(intakeRegistry.rumActionEvents).toHaveLength(1)
      })

    createTest('flush events when the session expires')
      .withRum()
      .withLogs()
      .run(async ({ intakeRegistry, page }) => {
        expect(intakeRegistry.rumViewEvents).toHaveLength(0)
        expect(intakeRegistry.logsEvents).toHaveLength(0)
        expect(intakeRegistry.replaySegments).toHaveLength(0)

        await page.evaluate(() => {
          window.DD_LOGS!.logger.log('foo')
          window.DD_RUM!.stopSession()
        })

        await waitForRequests(page)

        expect(intakeRegistry.rumViewEvents).toHaveLength(1)
        expect(intakeRegistry.rumViewEvents[0].session.is_active).toBe(false)
        expect(intakeRegistry.logsEvents).toHaveLength(1)
        expect(intakeRegistry.replaySegments).toHaveLength(1)
      })
  })

  test.describe('session cookie alteration', () => {
    createTest('after cookie is altered to isExpired, a user interaction starts a new session with a new anonymous id')
      .withRum()
      .run(async ({ flushEvents, browserContext, page }) => {
        const initialCookie = await findSessionCookie(browserContext)
        const initialSessionId = initialCookie?.id
        const initialAid = initialCookie?.aid

        expect(initialSessionId).toBeDefined()
        expect(initialAid).toBeDefined()

        // Simulate cookie being altered to isExpired=1 without preserving aid
        await setCookie(page, SESSION_STORE_KEY, 'isExpired=1', SESSION_TIME_OUT_DELAY)

        // Cookies are cached for 1s, wait until the cache expires
        await page.waitForTimeout(1100)

        await page.locator('html').click()

        // The session is not created right away, let's wait until we see a cookie
        await page.waitForTimeout(1000)

        await flushEvents()

        const newCookie = await findSessionCookie(browserContext)
        expect(newCookie?.isExpired).not.toEqual('1')
        expect(newCookie?.id).toBeDefined()
        expect(newCookie?.id).not.toEqual(initialSessionId)
        expect(newCookie?.aid).toBeDefined()
        expect(newCookie?.aid).not.toEqual(initialAid)
      })
  })

  test.describe('third party cookie clearing', () => {
    createTest('after a 3rd party clears the cookies, do not restart a session on user interaction')
      .withRum()
      .run(async ({ intakeRegistry, deleteAllCookies, flushEvents, browserContext, page }) => {
        await deleteAllCookies()

        // Cookies are cached for 1s, wait until the cache expires
        await page.waitForTimeout(1100)

        await page.locator('html').click()

        await page.waitForTimeout(1100)

        await page.evaluate(() => {
          window.DD_RUM!.addAction('foo')
        })

        await flushEvents()

        expect(await findSessionCookie(browserContext)).toBeUndefined()
        expect(intakeRegistry.rumActionEvents).toHaveLength(0)
        expect(intakeRegistry.rumViewEvents.at(-1)!.session.is_active).toBe(false)
      })
  })
})
