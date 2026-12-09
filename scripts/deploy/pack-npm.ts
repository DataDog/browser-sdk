import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { printLog, runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { findPackageJsonFiles, type PackageJson } from '../lib/filesUtils.ts'
import { MANIFEST_FILE, type PackedPackage } from './lib/npmPackages.ts'

/**
 * Build and pack the public npm packages into tarballs, so that they can be published by a job that
 * does not install or run any dependency. The packages are packed in topological order, and the
 * manifest keeps this order for the publish.
 * Usage:
 * node pack-npm.ts --out <directory>
 */
if (!process.env.NODE_TEST_CONTEXT) {
  runMain(() => main())
}

export function main(args = process.argv.slice(2)): void {
  const {
    values: { out },
  } = parseArgs({
    args,
    options: {
      out: { type: 'string', default: 'npm-packages' },
    },
  })
  const outDirectory = path.resolve(out)
  fs.mkdirSync(outDirectory, { recursive: true })

  printLog('Building')
  // `yarn pack` builds each package with its `prepack` script. Build everything first anyway, so
  // that each package build finds the build output of the packages it depends on.
  command`yarn build`.withEnvironment({ BUILD_MODE: 'release' }).run()

  const packages: PackedPackage[] = []
  for (const { name, version } of sortTopologically(findPublicPackages())) {
    const file = `${name.replace('@', '').replace('/', '-')}-${version}.tgz`
    printLog(`Packing ${name}@${version}`)
    command`yarn workspace ${name} pack --out ${path.join(outDirectory, file)}`
      .withEnvironment({ BUILD_MODE: 'release' })
      .run()
    packages.push({ name, version, file })
  }

  fs.writeFileSync(path.join(outDirectory, MANIFEST_FILE), `${JSON.stringify(packages, null, 2)}\n`)
  printLog(`Packed ${packages.length} packages in ${outDirectory}`)
}

type PublicPackageJson = PackageJson & { name: string; version: string }

function findPublicPackages(): PublicPackageJson[] {
  return findPackageJsonFiles()
    .filter(({ relativePath }) => relativePath.startsWith('packages/'))
    .map(({ content }) => content)
    .filter((content): content is PublicPackageJson => !content.private && !!content.name && !!content.version)
}

/**
 * Sort the packages so that each package comes after the workspace packages it depends on.
 */
export function sortTopologically<T extends PackageJson & { name: string }>(packages: T[]): T[] {
  const byName = new Map(packages.map((packageJson) => [packageJson.name, packageJson]))
  const sorted: T[] = []
  const visited = new Set<string>()

  function visit(packageJson: T) {
    if (visited.has(packageJson.name)) {
      return
    }
    visited.add(packageJson.name)
    const dependencies = {
      ...packageJson.dependencies,
      ...packageJson.peerDependencies,
      ...packageJson.devDependencies,
    }
    for (const dependencyName of Object.keys(dependencies)) {
      const dependency = byName.get(dependencyName)
      if (dependency) {
        visit(dependency)
      }
    }
    sorted.push(packageJson)
  }

  packages.forEach(visit)
  return sorted
}
