// Shared by pack-npm.ts and publish-npm.ts. Only use Node.js built-in modules here: see publish-npm.ts.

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
