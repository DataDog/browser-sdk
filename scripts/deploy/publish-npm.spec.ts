import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { MANIFEST_FILE } from './lib/npmPackages.ts'
import { mockModule } from './lib/testHelpers.ts'

const PACKAGES = ['@datadog/browser-core', '@datadog/browser-rum']

interface SpawnResult {
  status: number | null
  stdout: string
  stderr: string
  error?: Error
}

describe('publish-npm', () => {
  const spawnSyncMock = mock.fn<(file: string, args: string[], options?: unknown) => SpawnResult>()

  let main: (args?: string[]) => void
  let dir: string

  before(async () => {
    await mockModule('node:child_process', { spawnSync: spawnSyncMock })
    await mockModule(path.resolve(import.meta.dirname, './lib/npmPackages.ts'), {
      findPublicPackageNames: () => PACKAGES,
    })
    ;({ main } = await import('./publish-npm.ts'))
  })

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-npm-'))
    writeManifest(PACKAGES)
    for (const name of PACKAGES) {
      fs.writeFileSync(path.join(dir, `${name.replace('/', '-')}.tgz`), '')
    }
    spawnSyncMock.mock.resetCalls()
    spawnSyncMock.mock.mockImplementation(() => ({ status: 0, stdout: '', stderr: '' }))
    mock.method(process.stdout, 'write', () => true)
    mock.method(process.stderr, 'write', () => true)
    mock.method(console, 'log', () => undefined)
  })

  afterEach(() => {
    mock.restoreAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  function writeManifest(manifest: unknown) {
    fs.writeFileSync(path.join(dir, MANIFEST_FILE), JSON.stringify(manifest))
  }

  function getPublishedFiles() {
    return spawnSyncMock.mock.calls.map((call) => call.arguments[1][1])
  }

  it('should publish each tarball in the manifest order, with absolute paths, provenance and no scripts', () => {
    main(['--dir', path.relative(process.cwd(), dir)])

    assert.deepEqual(
      spawnSyncMock.mock.calls.map((call) => call.arguments[1]),
      [
        [
          'publish',
          path.join(dir, '@datadog-browser-core.tgz'),
          '--access',
          'public',
          '--provenance',
          '--ignore-scripts',
        ],
        [
          'publish',
          path.join(dir, '@datadog-browser-rum.tgz'),
          '--access',
          'public',
          '--provenance',
          '--ignore-scripts',
        ],
      ]
    )
    for (const call of spawnSyncMock.mock.calls) {
      assert.equal((call.arguments[2] as { env?: unknown }).env, undefined)
    }
  })

  it('should skip versions already on npm', () => {
    spawnSyncMock.mock.mockImplementationOnce(() => ({
      status: 1,
      stdout: '',
      stderr: 'npm error You cannot publish over the previously published versions: 1.2.3.',
    }))

    main(['--dir', dir])

    assert.equal(getPublishedFiles().length, 2)
  })

  it('should pass --dry-run to npm publish', () => {
    main(['--dir', dir, '--dry-run'])

    assert.ok(spawnSyncMock.mock.calls.every((call) => call.arguments[1].includes('--dry-run')))
  })

  for (const [description, manifest] of [
    ['misses a package', [PACKAGES[0]]],
    ['has an unknown package', [...PACKAGES, '../outside']],
    ['is not a list', { file: 'x.tgz' }],
  ] as const) {
    it(`should fail without publishing when the manifest ${description}`, () => {
      writeManifest(manifest)

      assert.throws(() => main(['--dir', dir]), /does not list the public packages/)
      assert.equal(spawnSyncMock.mock.callCount(), 0)
    })
  }

  it('should fail when a tarball is not a regular file', () => {
    fs.rmSync(path.join(dir, '@datadog-browser-rum.tgz'))
    fs.mkdirSync(path.join(dir, '@datadog-browser-rum.tgz'))

    assert.throws(() => main(['--dir', dir]), /The tarball of @datadog\/browser-rum is missing or is not a file/)
  })

  it('should point to the trusted publisher settings when npm publish fails', () => {
    spawnSyncMock.mock.mockImplementation(() => ({ status: 1, stdout: '', stderr: 'npm error code E404' }))

    assert.throws(
      () => main(['--dir', dir]),
      (error: Error) => {
        assert.match(error.message, /Failed to publish @datadog\/browser-core/)
        assert.match(error.message, /trusted publisher/)
        return true
      }
    )
    assert.equal(spawnSyncMock.mock.callCount(), 1)
  })
})
