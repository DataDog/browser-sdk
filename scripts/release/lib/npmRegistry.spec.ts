import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { findMissingPackages, findPublicPackageNames } from './npmRegistry.ts'

describe('npmRegistry', () => {
  describe('findMissingPackages', () => {
    afterEach(() => {
      mock.restoreAll()
    })

    function mockRegistry(statusByPackage: Record<string, number>) {
      return mock.method(globalThis, 'fetch', (url: string) => {
        const packageName = decodeURIComponent(url.split('/').pop()!)
        const status = statusByPackage[packageName]
        return Promise.resolve(new Response(null, { status, statusText: String(status) }))
      })
    }

    it('should return the packages that are not on npm', async () => {
      mockRegistry({ '@datadog/browser-rum': 200, '@datadog/browser-new': 404 })

      assert.deepEqual(await findMissingPackages(['@datadog/browser-rum', '@datadog/browser-new']), [
        '@datadog/browser-new',
      ])
    })

    it('should look up the scoped package name', async () => {
      const fetchMock = mockRegistry({ '@datadog/browser-rum': 200 })

      await findMissingPackages(['@datadog/browser-rum'])

      assert.equal(fetchMock.mock.calls[0].arguments[0], 'https://registry.npmjs.org/%40datadog%2Fbrowser-rum')
    })

    it('should fail when the registry responds with an error', async () => {
      mockRegistry({ '@datadog/browser-rum': 500 })

      await assert.rejects(findMissingPackages(['@datadog/browser-rum']), /Failed to look up @datadog\/browser-rum/)
    })
  })

  describe('findPublicPackageNames', () => {
    it('should list the public packages, not the private ones', () => {
      const packageNames = findPublicPackageNames()

      assert.ok(packageNames.includes('@datadog/browser-rum'))
      assert.ok(!packageNames.includes('browser-sdk'), 'the root package is private')
    })
  })
})
