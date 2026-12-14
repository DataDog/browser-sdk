import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it, mock } from 'node:test'
import { MANIFEST_FILE } from './lib/npmPackages.ts'
import { mockModule } from './lib/testHelpers.ts'

interface CommandChain {
  withEnvironment: (env: Record<string, string>) => CommandChain
  run: () => string
}

const FOREACH = 'yarn workspaces foreach --all --topological-dev --no-private'

describe('pack-npm', () => {
  const commands: Array<{ args: string[]; env?: Record<string, string> }> = []
  const commandMock = mock.fn((template: TemplateStringsArray, ...values: any[]): CommandChain => {
    const entry: { args: string[]; env?: Record<string, string> } = {
      args: template.flatMap((part, index): string[] => [
        ...part.split(/\s+/).filter(Boolean),
        ...(index < values.length ? ([values[index]].flat() as string[]) : []),
      ]),
    }
    commands.push(entry)
    const chain: CommandChain = {
      withEnvironment: (env) => {
        entry.env = env
        return chain
      },
      run: () => (entry.args.includes('exec') ? '@datadog/browser-core\n@datadog/browser-rum\nDone in 3s 433ms\n' : ''),
    }
    return chain
  })

  let out: string

  before(async () => {
    await mockModule(path.resolve(import.meta.dirname, '../lib/command.ts'), { command: commandMock })
    await mockModule(path.resolve(import.meta.dirname, '../lib/executionUtils.ts'), {
      printLog: () => undefined,
      runMain: () => undefined,
    })
    const { main } = await import('./pack-npm.ts')
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-npm-'))
    main(['--out', out])
  })

  after(() => {
    fs.rmSync(out, { recursive: true, force: true })
  })

  it('should build, then pack the public packages in release mode', () => {
    assert.equal(commands[0].args.join(' '), 'yarn build')
    assert.equal(commands[1].args.join(' '), `${FOREACH} pack --out ${path.join(out, '%s.tgz')}`)
    assert.equal(commands[0].env?.BUILD_MODE, 'release')
    assert.equal(commands[1].env?.BUILD_MODE, 'release')
  })

  it('should list the package names with one shell argument, so that yarn expands the variable', () => {
    assert.deepEqual(commands[2].args, [...FOREACH.split(' '), 'exec', 'echo $npm_package_name'])
  })

  it('should write the package names in the publish order, without the yarn summary', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(out, MANIFEST_FILE), 'utf-8'))

    assert.deepEqual(manifest, ['@datadog/browser-core', '@datadog/browser-rum'])
  })
})
