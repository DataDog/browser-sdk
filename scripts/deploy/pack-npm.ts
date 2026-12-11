import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { printLog, runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { MANIFEST_FILE } from './lib/npmPackages.ts'

// Same selection and order as the previous `yarn workspaces foreach ... npm publish` command
const FOREACH_PUBLIC_PACKAGES = ['workspaces', 'foreach', '--all', '--topological-dev', '--no-private']

/**
 * Build and pack the public npm packages into tarballs, so that they can be published by a job that
 * does not install or run any dependency. The manifest lists the package names in the order to
 * publish them.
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
  // that each package build finds the build output of the packages it depends on, private ones too.
  command`yarn build`.withEnvironment({ BUILD_MODE: 'release' }).run()

  printLog('Packing')
  command`yarn ${FOREACH_PUBLIC_PACKAGES} pack --out ${path.join(outDirectory, '%s.tgz')}`
    .withEnvironment({ BUILD_MODE: 'release' })
    .run()

  // One argument, so that the yarn shell expands the variable in each workspace
  const packageNames = command`yarn ${FOREACH_PUBLIC_PACKAGES} exec ${'echo $npm_package_name'}`
    .run()
    .split('\n')
    // Leave out the yarn summary ("Done in ...")
    .filter((line) => line.startsWith('@'))

  fs.writeFileSync(path.join(outDirectory, MANIFEST_FILE), `${JSON.stringify(packageNames, null, 2)}\n`)
  printLog(`Packed ${packageNames.length} packages in ${outDirectory}`)
}
