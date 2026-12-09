import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it, mock } from 'node:test'
import type { PackageJsonInfo } from '../lib/filesUtils.ts'
import { MANIFEST_FILE } from './lib/npmPackages.ts'
import { mockModule } from './lib/testHelpers.ts'

interface CommandChain {
  withEnvironment: (env: Record<string, string>) => CommandChain
  run: () => string
}

function packageJsonInfo(relativePath: string, content: PackageJsonInfo['content']): PackageJsonInfo {
  return { relativePath, path: `/repo/${relativePath}`, content }
}

const PACKAGE_JSON_FILES = [
  packageJsonInfo('package.json', { name: 'browser-sdk', version: '1.2.3', private: true }),
  packageJsonInfo('packages/rum/package.json', {
    name: '@datadog/browser-rum',
    version: '1.2.3',
    dependencies: { '@datadog/browser-rum-core': '1.2.3', tslib: '2.0.0' },
  }),
  packageJsonInfo('packages/rum-core/package.json', {
    name: '@datadog/browser-rum-core',
    version: '1.2.3',
    dependencies: { '@datadog/browser-core': '1.2.3' },
  }),
  packageJsonInfo('packages/core/package.json', { name: '@datadog/browser-core', version: '1.2.3' }),
  packageJsonInfo('packages/private/package.json', { name: '@datadog/private', version: '1.0.0', private: true }),
  packageJsonInfo('test/apps/app/package.json', { name: 'app', version: '1.0.0' }),
]

describe('pack-npm', () => {
  const commands: Array<{ command: string; env?: Record<string, string> }> = []
  const commandMock = mock.fn((template: TemplateStringsArray, ...values: any[]): CommandChain => {
    const entry: { command: string; env?: Record<string, string> } = {
      command: template.reduce((acc, part, index) => `${acc}${part}${values[index] ?? ''}`, ''),
    }
    commands.push(entry)
    const chain: CommandChain = {
      withEnvironment: (env) => {
        entry.env = env
        return chain
      },
      run: () => '',
    }
    return chain
  })

  let main: (args?: string[]) => void
  let out: string

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/command.ts'), { command: commandMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/filesUtils.ts'), {
      findPackageJsonFiles: () => PACKAGE_JSON_FILES,
    })
    await mockModule(path.resolve(import.meta.dirname, '../lib/executionUtils.ts'), {
      printLog: () => undefined,
      runMain: () => undefined,
    })
    ;({ main } = await import('./pack-npm.ts'))
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-npm-'))
    main(['--out', out])
  })

  after(() => {
    fs.rmSync(out, { recursive: true, force: true })
  })

  it('should build, then pack the public packages in topological order', () => {
    assert.deepEqual(
      commands.map(({ command }) => command),
      [
        'yarn build',
        `yarn workspace @datadog/browser-core pack --out ${path.join(out, 'datadog-browser-core-1.2.3.tgz')}`,
        `yarn workspace @datadog/browser-rum-core pack --out ${path.join(out, 'datadog-browser-rum-core-1.2.3.tgz')}`,
        `yarn workspace @datadog/browser-rum pack --out ${path.join(out, 'datadog-browser-rum-1.2.3.tgz')}`,
      ]
    )
    assert.ok(commands.every(({ env }) => env?.BUILD_MODE === 'release'))
  })

  it('should write the manifest in the publish order', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(out, MANIFEST_FILE), 'utf-8'))

    assert.deepEqual(manifest, [
      { name: '@datadog/browser-core', version: '1.2.3', file: 'datadog-browser-core-1.2.3.tgz' },
      { name: '@datadog/browser-rum-core', version: '1.2.3', file: 'datadog-browser-rum-core-1.2.3.tgz' },
      { name: '@datadog/browser-rum', version: '1.2.3', file: 'datadog-browser-rum-1.2.3.tgz' },
    ])
  })
})
