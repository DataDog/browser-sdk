// Must load before the other Angular imports (see createTestApplication)
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import '@angular/compiler'
import type { EnvironmentProviders } from '@angular/core'
import { provideLocationMocks } from '@angular/common/testing'
import { Router, defaultUrlMatcher, provideRouter, type UrlMatcher } from '@angular/router'
import { createTestApplication } from '../../../test/createTestApplication'
import { initializeAngularPlugin } from '../../../test/initializeAngularPlugin'
import { provideDatadogRouter, provideNoopDatadogRouter } from './provideDatadogRouter'

describe('provideDatadogRouter', () => {
  let startViewSpy: Mock

  beforeEach(async () => {
    startViewSpy = vi.fn()
    await initializeAngularPlugin({
      configuration: {
        router: true,
      },
      publicApi: {
        startView: startViewSpy,
      },
    })
  })

  async function createRouter(providers: EnvironmentProviders[]) {
    const applicationRef = await createTestApplication([
      provideRouter([
        { path: 'foo', children: [] },
        { path: 'user/:id', children: [] },
      ]),
      provideLocationMocks(),
      providers,
    ])
    return applicationRef.injector.get(Router)
  }

  // Matcher route equivalent to `path: ':name/p/:code'`
  const customMatcher: UrlMatcher = (segments, group, route) =>
    defaultUrlMatcher(segments, group, { ...route, path: ':name/p/:code' })

  it('creates a new view when the router navigates', async () => {
    const router = await createRouter([provideDatadogRouter()])

    await router.navigateByUrl('/user/42?tab=1')

    expect(startViewSpy).toHaveBeenCalledExactlyOnceWith({ name: '/user/:id', url: '/user/42?tab=1' })
  })

  it('creates a view named after the route pattern for matcher routes', async () => {
    const applicationRef = await createTestApplication([
      provideRouter([{ matcher: customMatcher, children: [] }]),
      provideLocationMocks(),
      [provideDatadogRouter()],
    ])
    const router = applicationRef.injector.get(Router)

    await router.navigateByUrl('/foo/p/42')

    expect(startViewSpy).toHaveBeenCalledOnceWith({ name: '/:name/p/:code', url: '/foo/p/42' })
  })

  it('does not create a new view when only the query string changes', async () => {
    const router = await createRouter([provideDatadogRouter()])

    await router.navigateByUrl('/foo?tab=1')
    await router.navigateByUrl('/foo?tab=2')

    expect(startViewSpy).toHaveBeenCalledTimes(1)
  })

  it('does not create views with provideNoopDatadogRouter()', async () => {
    const router = await createRouter([provideDatadogRouter(), provideNoopDatadogRouter()])

    await router.navigateByUrl('/foo')

    expect(startViewSpy).not.toHaveBeenCalled()
  })
})
