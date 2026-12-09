import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, describe, it, mock } from 'node:test'
import { MANIFEST_FILE, type PackedPackage } from './lib/npmPackages.ts'
import { mockModule } from './lib/testHelpers.ts'

const PACKAGES: PackedPackage[] = [
  { name: '@datadog/browser-core', version: '1.2.3', file: 'datadog-browser-core-1.2.3.tgz' },
  { name: '@datadog/browser-rum', version: '1.2.3', file: 'datadog-browser-rum-1.2.3.tgz' },
]

describe('publish-npm', () => {
  const execFileSyncMock = mock.fn<(file: string, args: string[], options?: unknown) => string | null>()

  let main: (args?: string[]) => void
  let dir: string
  let publishedVersions: Set<string>
  let publishError: Error | undefined

  before(async () => {
    await mockModule('node:child_process', { execFileSync: execFileSyncMock })
    ;({ main } = await import('./publish-npm.ts'))
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-npm-'))
    fs.writeFileSync(path.join(dir, MANIFEST_FILE), JSON.stringify(PACKAGES))
  })

  after(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  beforeEach(() => {
    publishedVersions = new Set()
    publishError = undefined
    execFileSyncMock.mock.resetCalls()
    execFileSyncMock.mock.mockImplementation((_file, args) => {
      if (args[0] === 'view') {
        if (publishedVersions.has(args[1])) {
          return `${args[1].split('@').pop()}\n`
        }
        throw Object.assign(new Error('npm view failed'), { stderr: 'npm error code E404' })
      }
      if (publishError) {
        throw publishError
      }
      return null
    })
  })

  function getPublishCalls() {
    return execFileSyncMock.mock.calls
      .map((call) => call.arguments[1])
      .filter((args) => args[0] === 'publish')
      .map((args) => args.slice(1))
  }

  it('should publish each tarball in the manifest order, without an auth token, with provenance', () => {
    main(['--dir', dir])

    assert.deepEqual(getPublishCalls(), [
      [path.resolve(dir, PACKAGES[0].file), '--access', 'public', '--provenance'],
      [path.resolve(dir, PACKAGES[1].file), '--access', 'public', '--provenance'],
    ])
    for (const call of execFileSyncMock.mock.calls) {
      assert.equal((call.arguments[2] as { env?: unknown }).env, undefined)
    }
  })

  it('should pass an absolute tarball path, so that npm does not read a relative one as a GitHub repository', () => {
    main(['--dir', path.relative(process.cwd(), dir)])

    assert.ok(getPublishCalls().every(([file]) => path.isAbsolute(file)))
  })

  it('should skip versions already on npm', () => {
    publishedVersions.add('@datadog/browser-core@1.2.3')

    main(['--dir', dir])

    assert.deepEqual(
      getPublishCalls().map(([file]) => file),
      [path.resolve(dir, PACKAGES[1].file)]
    )
  })

  it('should fail when npm view fails for another reason than a missing version', () => {
    const viewError = Object.assign(new Error('npm view failed'), { stderr: 'npm error code ETIMEDOUT' })
    execFileSyncMock.mock.mockImplementation(() => {
      throw viewError
    })

    assert.throws(() => main(['--dir', dir]), viewError)
    assert.deepEqual(getPublishCalls(), [])
  })

  it('should pass --dry-run to npm publish', () => {
    main(['--dir', dir, '--dry-run'])

    assert.ok(getPublishCalls().every((args) => args.includes('--dry-run')))
  })

  it('should point to the trusted publisher settings when npm publish fails', () => {
    publishError = new Error('publish failed')

    assert.throws(
      () => main(['--dir', dir]),
      (error: Error) => {
        assert.match(error.message, /@datadog\/browser-core@1\.2\.3/)
        assert.match(error.message, /trusted publisher/)
        assert.equal(error.cause, publishError)
        return true
      }
    )
  })
})
