// Only use Node.js built-in modules here, so that `check-npm-packages.ts` runs without installing
// the dependencies.
import { findPackageJsonFiles } from '../../lib/filesUtils.ts'

export const REGISTRY_URL = 'https://registry.npmjs.org'

/**
 * Names of the packages that a release publishes on npm.
 */
export function findPublicPackageNames(): string[] {
  return findPackageJsonFiles()
    .filter(({ content }) => content.version && content.name && !content.private)
    .map(({ content }) => content.name as string)
}

/**
 * Names of the packages that do not exist on the npm registry.
 */
export async function findMissingPackages(packageNames: string[]): Promise<string[]> {
  const results = await Promise.all(
    packageNames.map(async (packageName) => {
      const response = await fetch(`${REGISTRY_URL}/${encodeURIComponent(packageName)}`, { method: 'HEAD' })
      if (response.status === 404) {
        return [packageName]
      }
      if (!response.ok) {
        throw new Error(`Failed to look up ${packageName} on npm: ${response.status} ${response.statusText}`)
      }
      return []
    })
  )
  return results.flat()
}
