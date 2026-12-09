// Shared by pack-npm.ts and publish-npm.ts. Only use Node.js built-in modules here: see publish-npm.ts.

export interface PackedPackage {
  name: string
  version: string
  file: string
}

/**
 * Name of the file that lists the packed packages, in the order to publish them.
 */
export const MANIFEST_FILE = 'packages.json'
