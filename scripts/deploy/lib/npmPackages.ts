// Shared by pack-npm.ts and publish-npm.ts. Only use Node.js built-in modules here: see publish-npm.ts.
import fs from 'node:fs'
import path from 'node:path'

/**
 * Name of the file that lists the names of the packed packages, in the order to publish them.
 */
export const MANIFEST_FILE = 'packages.json'

/**
 * Name of the tarball of a package. `yarn pack --out %s.tgz` gives the same name.
 */
export function getTarballName(packageName: string): string {
  return `${packageName.replace('/', '-')}.tgz`
}

/**
 * Names of the public packages under `packages/`, read from the files of the given repository.
 */
export function findPublicPackageNames(repositoryDirectory: string): string[] {
  const packagesDirectory = path.join(repositoryDirectory, 'packages')
  return fs
    .readdirSync(packagesDirectory)
    .map((directory) => path.join(packagesDirectory, directory, 'package.json'))
    .filter((packageJsonPath) => fs.existsSync(packageJsonPath))
    .map(
      (packageJsonPath) => JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8')) as { name?: string; private?: boolean }
    )
    .filter((packageJson) => !packageJson.private && packageJson.name)
    .map((packageJson) => packageJson.name!)
}
