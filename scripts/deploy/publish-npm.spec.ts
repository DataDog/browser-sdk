import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { MANIFEST_FILE } from './lib/npmPackages.ts'
import { mockModule } from './lib/testHelpers.ts'

const PACKAGES = ['@datadog/browser-core', '@datadog/browser-rum']

interface CommandChain {
  run: () => string
}

describe('publish-npm', () => {
  const commandMock = mock.fn<(template: TemplateStringsArray, ...values: any[]) => CommandChain>()
  let runMock: (args: string[]) => string

  let main: (args?: string[]) => void
  let dir: string

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/command.ts'), { command: commandMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/executionUtils.ts'), {
      printLog: () => undefined,
      runMain: () => undefined,
    })
    ;({ main } = await import('./publish-npm.ts'))
  })

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-npm-'))
    writeManifest(PACKAGES)
    for (const name of PACKAGES) {
      fs.writeFileSync(path.join(dir, `${name.replace('/', '-')}.tgz`), '')
    }
    runMock = () => ''
    commandMock.mock.resetCalls()
    commandMock.mock.mockImplementation((template, ...values) => {
      const args = getArgs(template, values)
      return { run: () => runMock(args) }
    })
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  function writeManifest(manifest: unknown) {
    fs.writeFileSync(path.join(dir, MANIFEST_FILE), JSON.stringify(manifest))
  }

  function getPublishCalls() {
    return commandMock.mock.calls.map((call) => getArgs(call.arguments[0], call.arguments.slice(1)))
  }

  it('should publish each tarball in the manifest order, with absolute paths, provenance and no scripts', () => {
    main(['--dir', path.relative(process.cwd(), dir)])

    assert.deepEqual(getPublishCalls(), [
      [
        'npm',
        'publish',
        path.join(dir, '@datadog-browser-core.tgz'),
        '--access',
        'public',
        '--provenance',
        '--ignore-scripts',
      ],
      [
        'npm',
        'publish',
        path.join(dir, '@datadog-browser-rum.tgz'),
        '--access',
        'public',
        '--provenance',
        '--ignore-scripts',
      ],
    ])
  })

  it('should skip versions already on npm', () => {
    let callCount = 0
    runMock = () => {
      if (callCount++ === 0) {
        throw new Error('Command failed\nnpm error You cannot publish over the previously published versions: 1.2.3.')
      }
      return ''
    }

    main(['--dir', dir])

    assert.equal(getPublishCalls().length, 2)
  })

  it('should pass --dry-run to npm publish', () => {
    main(['--dir', dir, '--dry-run'])

    assert.ok(getPublishCalls().every((args) => args.includes('--dry-run')))
  })

  it('should fail when a tarball is not a regular file', () => {
    fs.rmSync(path.join(dir, '@datadog-browser-rum.tgz'))
    fs.mkdirSync(path.join(dir, '@datadog-browser-rum.tgz'))

    assert.throws(() => main(['--dir', dir]), /The tarball of @datadog\/browser-rum is missing or is not a file/)
  })

  it('should point to the trusted publisher settings when npm publish fails', () => {
    const npmError = new Error('Command failed\nnpm error code E404')
    runMock = () => {
      throw npmError
    }

    assert.throws(
      () => main(['--dir', dir]),
      (error: Error) => {
        assert.match(error.message, /Failed to publish @datadog\/browser-core/)
        assert.match(error.message, /trusted publisher/)
        assert.equal(error.cause, npmError)
        return true
      }
    )
    assert.equal(commandMock.mock.callCount(), 1)
  })
})

describe('publish-npm imports', () => {
  // The publish job does not install the dependencies: see the comment at the top of publish-npm.ts
  it('should only import Node.js built-in modules, directly or through other files', () => {
    const visited = new Set<string>()
    const externalImports: string[] = []

    function visit(file: string) {
      if (visited.has(file)) {
        return
      }
      visited.add(file)
      const source = fs.readFileSync(file, 'utf-8')
      for (const [, specifier] of source.matchAll(/^import\s(?:[^'"]*\sfrom\s)?['"]([^'"]+)['"]/gm)) {
        if (specifier.startsWith('.')) {
          visit(path.resolve(path.dirname(file), specifier))
        } else if (!specifier.startsWith('node:')) {
          externalImports.push(`${path.relative(import.meta.dirname, file)}: ${specifier}`)
        }
      }
    }

    visit(path.resolve(import.meta.dirname, 'publish-npm.ts'))

    assert.deepEqual(externalImports, [])
  })
})

function getArgs(template: TemplateStringsArray, values: unknown[]): string[] {
  return template.flatMap((part, index): string[] => [
    ...part.split(/\s+/).filter(Boolean),
    ...(index < values.length ? ([values[index]].flat() as string[]) : []),
  ])
}
