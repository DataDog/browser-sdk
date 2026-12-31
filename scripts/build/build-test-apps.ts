import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import rumReactPackageJson from '../../packages/browser-rum-react/package.json' with { type: 'json' }
import rumAngularPackageJson from '../../packages/browser-rum-angular/package.json' with { type: 'json' }
import rumVuePackageJson from '../../packages/browser-rum-vue/package.json' with { type: 'json' }
import rumNuxtPackageJson from '../../packages/browser-rum-nuxt/package.json' with { type: 'json' }
import rumNextjsPackageJson from '../../packages/browser-rum-nextjs/package.json' with { type: 'json' }

import { printLog, runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { modifyFile } from '../lib/filesUtils.ts'

type AppConfig<T extends AppBuilderOptions = AppBuilderOptions> =
  | {
      name: string
      deps?: string[]
    }
  | {
      name: string
      builderFn(appName: string, options?: T): Promise<void> | void
      options?: T
      deps?: string[]
    }

type AppBuilderOptions = Record<string, unknown>

interface TestAppPackageJson {
  name: string
  dependencies: Record<string, string>
  devDependencies: Record<string, string>
}

const APPS: AppConfig[] = [
  { name: 'vanilla' },
  { name: 'react-heavy-spa' },
  { name: 'react-shopist-like' },
  { name: 'microfrontend' },
  { name: 'nextjs' },
  { name: 'nextjs-v15-app', builderFn: buildNextjsV15App, deps: ['nextjs'] },
  { name: 'vue-router-app' },
  { name: 'nuxt-app' },
  { name: 'instrumentation-overhead' },
  { name: 'logs-plugin-app' },

  // React Router apps
  { name: 'react-router-app' },
  { name: 'tanstack-router-app' },
  { name: 'react-router-v6-app', builderFn: buildReactRouterV6App, deps: ['react-router-app'] },
  { name: 'react-router-v7-app', builderFn: buildReactRouterV7App, deps: ['react-router-app'] },

  // Angular apps
  { name: 'angular-app' },
  { name: 'angular-v15-app', builderFn: buildAngularV15App, deps: ['angular-app'] },

  // Vue Router apps
  { name: 'vue-router-v4-app', builderFn: buildVueRouterV4App, deps: ['vue-router-app'] },
  { name: 'nuxt-vue-router-v4-app', builderFn: buildNuxtVueRouterV4App, deps: ['nuxt-app'] },

  // browser extensions
  { name: 'base-extension' },
  {
    name: 'cdn-extension',
    builderFn: buildExtension,
    deps: ['base-extension'],
  },
  {
    name: 'appendChild-extension',
    builderFn: buildExtension,
    options: { runAt: 'document_start' },
    deps: ['base-extension'],
  },

  // Salesforce apps
  { name: 'sf-lwc-app', builderFn: buildSalesforceApp },
  { name: 'sf-experience-app', builderFn: buildSalesforceApp },
  {
    name: 'sf-experience-headmarkup-app',
    builderFn: buildExperienceHeadMarkupApp,
    deps: ['sf-experience-app'],
  },
]

runMain(async () => {
  const { values } = parseArgs({
    options: {
      app: {
        type: 'string',
        multiple: true,
        short: 'a',
      },
      help: {
        type: 'boolean',
        short: 'h',
      },
    },
  })

  if (values.help) {
    showHelpAndExit()
  }

  const appsToBuild = values.app ? APPS.filter((app) => values.app!.includes(app.name)) : APPS

  if (appsToBuild.length === 0) {
    printLog('No valid app specified. Use --help to see available options.')
    process.exit(1)
  }

  printLog('Packing packages...')
  command`yarn run pack`.run()

  const buildPromises = new Map<string, Promise<void>>()

  function ensureBuild(app: AppConfig): Promise<void> {
    let promise = buildPromises.get(app.name)
    if (!promise) {
      promise = (async () => {
        // Ensure all dependencies are built
        const dependenciesToBuild = (app.deps ?? []).map((name) => APPS.find((a) => a.name === name)!)
        await Promise.all(dependenciesToBuild.map(ensureBuild))

        if ('builderFn' in app) {
          await app.builderFn(app.name, app.options)
        } else {
          await buildApp(app.name, { restorePackageFiles: true })
        }
      })()
      buildPromises.set(app.name, promise)
    }
    return promise
  }

  await Promise.all(appsToBuild.map(ensureBuild))

  printLog('Test apps and extensions built successfully.')
})

function showHelpAndExit() {
  console.log('Usage: node build-test-apps.ts [--app <name>] [--help]')
  console.log('')
  console.log('Options:')
  console.log('  --app, -a  Build a specific app (can be repeated for multiple apps)')
  console.log('  --help, -h  Show this help message')
  console.log('')
  console.log('Available apps:')
  for (const app of APPS) {
    console.log(`  ${app.name}`)
  }
  process.exit(0)
}

async function buildApp(appName: string, { restorePackageFiles = false }: { restorePackageFiles?: boolean } = {}) {
  try {
    const appPath = `test/apps/${appName}`
    printLog(`Building app at ${appPath}...`)

    await restoreFilesAfter(
      restorePackageFiles ? ['package.json', 'yarn.lock'].map((fileName) => path.join(appPath, fileName)) : [],
      async () => {
        await command`yarn install --no-immutable`.withCurrentWorkingDirectory(appPath).runAsync()

        // Renovate cannot generate local packages before install, so local packages are marked as optional peer dependencies.
        // Install them only when building the test apps.
        const packageJson = JSON.parse(fs.readFileSync(path.join(appPath, 'package.json'), 'utf-8'))
        if (packageJson.peerDependencies) {
          // For each peer dependency, install it
          for (const [name] of Object.entries(packageJson.peerDependencies)) {
            const resolution = packageJson.resolutions?.[name]
            const specifier = resolution ? `${name}@${resolution}` : name
            await command`yarn add -D ${specifier}`.withCurrentWorkingDirectory(appPath).runAsync()
          }
        }
      }
    )

    await command`yarn build`.withCurrentWorkingDirectory(appPath).runAsync()
  } catch (error) {
    throw new Error(`Failed to build app '${appName}'`, { cause: error })
  }
}

async function restoreFilesAfter<T>(filePaths: string[], action: () => Promise<T>): Promise<T> {
  const restoreFiles = filePaths.map((filePath) => {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath)
      return () => fs.writeFileSync(filePath, content)
    }
    return () => fs.rmSync(filePath, { force: true })
  })

  try {
    return await action()
  } finally {
    for (const restoreFile of restoreFiles) {
      restoreFile()
    }
  }
}

function buildSalesforceApp(appName: string) {
  const sourceBundle = 'packages/browser-rum/bundle/datadog-rum-salesforce.js'
  const targetBundle = `test/apps/${appName}/force-app/main/default/staticresources/datadog_rum_salesforce.js`

  printLog(`Building app at test/apps/${appName}...`)
  fs.copyFileSync(sourceBundle, targetBundle)
}

async function buildExperienceHeadMarkupApp() {
  await buildGeneratedSalesforceApp('sf-experience-app', 'sf-experience-headmarkup-app', async (appPath) => {
    await modifyPackageJson(appPath, (packageJson) => {
      packageJson.name = 'sf-experience-headmarkup-app'
    })

    // This app exercises the Experience Cloud head markup init path, so it doesn't need the
    // static-resource-loaded init LWC used by sf-experience-app. Best-effort removal: if it's
    // not there, there's nothing to do.
    fs.rmSync(path.join(appPath, 'force-app/main/default/lwc/experienceDatadogInit'), {
      recursive: true,
      force: true,
    })
  })
}

async function buildGeneratedSalesforceApp(
  baseAppName: string,
  appName: string,
  modifyApp: (appPath: string) => Promise<void>
) {
  const baseAppPath = `test/apps/${baseAppName}`
  const appPath = `test/apps/${appName}`

  fs.rmSync(appPath, { recursive: true, force: true })
  fs.cpSync(baseAppPath, appPath, { recursive: true })

  await modifyApp(appPath)
  buildSalesforceApp(appName)
}

async function buildReactRouterV6App() {
  await buildGeneratedApp('react-router-app', 'react-router-v6-app', async (appPath) => {
    await modifyFile(path.join(appPath, 'package.json'), (content: string) =>
      content
        .replace(/"name": "react-router-app"/, '"name": "react-router-v6-app"')
        .replace(
          /"react-router": "[^"]*"/,
          `"react-router-dom": "${aliasVersion(rumReactPackageJson.devDependencies['react-router-dom-6'])}"`
        )
    )

    await modifyFile(path.join(appPath, 'app.tsx'), (content: string) =>
      content
        .replace('@datadog/browser-rum-react/react-router', '@datadog/browser-rum-react/react-router-v6')
        .replace("from 'react-router'", "from 'react-router-dom'")
        // Remove the v7-only onError prop
        .replace(
          `<RouterProvider
      router={router}
      onError={(error: unknown) => {
        const el = document.createElement('div')
        el.setAttribute('data-testid', 'on-error-fired')
        el.textContent = (error as Error).message ?? String(error)
        document.body.appendChild(el)
      }}
    />`,
          '<RouterProvider router={router} />'
        )
    )

    await modifyFile(path.join(appPath, 'webpack.config.js'), (content: string) =>
      content
        .replace('react-router-app.js', 'react-router-v6-app.js')
        .replace('react-router-app.js', 'react-router-v6-app.js')
    )
  })
}

async function buildReactRouterV7App() {
  await buildGeneratedApp('react-router-app', 'react-router-v7-app', async (appPath) => {
    await modifyFile(path.join(appPath, 'package.json'), (content: string) =>
      content
        .replace(/"name": "react-router-app"/, '"name": "react-router-v7-app"')
        .replace(
          /"react-router": "[^"]*"/,
          `"react-router": "${rumReactPackageJson.devDependencies['react-router-dom']}"`
        )
    )

    await modifyFile(path.join(appPath, 'app.tsx'), (content: string) =>
      content.replace('@datadog/browser-rum-react/react-router', '@datadog/browser-rum-react/react-router-v7')
    )

    await modifyFile(path.join(appPath, 'webpack.config.js'), (content: string) =>
      content
        .replace('react-router-app.js', 'react-router-v7-app.js')
        .replace('react-router-app.js', 'react-router-v7-app.js')
    )
  })
}

async function buildVueRouterV4App() {
  await buildGeneratedApp('vue-router-app', 'vue-router-v4-app', async (appPath) => {
    await modifyPackageJson(appPath, (packageJson) => {
      packageJson.name = 'vue-router-v4-app'
      packageJson.dependencies['vue-router'] = aliasVersion(rumVuePackageJson.devDependencies['vue-router-4'])
    })
  })
}

async function buildNuxtVueRouterV4App() {
  await buildGeneratedApp('nuxt-app', 'nuxt-vue-router-v4-app', async (appPath) => {
    await modifyPackageJson(appPath, (packageJson) => {
      packageJson.name = 'nuxt-vue-router-v4-app'
      packageJson.dependencies.nuxt = aliasVersion(rumNuxtPackageJson.devDependencies['nuxt-3'])
      packageJson.dependencies['vue-router'] = aliasVersion(rumNuxtPackageJson.devDependencies['vue-router-4'])
    })
  })
}

async function buildAngularV15App() {
  const angularVersion = aliasVersion(rumAngularPackageJson.devDependencies['@angular/core-15'])

  await buildGeneratedApp('angular-app', 'angular-v15-app', async (appPath) => {
    await modifyPackageJson(appPath, (packageJson) => {
      packageJson.name = 'angular-v15-app'
      for (const name of Object.keys(packageJson.dependencies)) {
        if (name.startsWith('@angular/')) {
          packageJson.dependencies[name] = angularVersion
        }
      }
      packageJson.devDependencies['@ngtools/webpack'] = angularVersion
      // Angular 15 supports TypeScript >=4.8.2 <5.0
      packageJson.devDependencies.typescript = '4.9.5'
    })

    // TypeScript 4.9 doesn't support the 'bundler' module resolution
    await modifyFile(path.join(appPath, 'tsconfig.json'), (content: string) =>
      content.replace('"moduleResolution": "bundler"', '"moduleResolution": "node"')
    )

    await modifyFile(path.join(appPath, 'webpack.config.js'), (content: string) =>
      content.replaceAll('angular-app.js', 'angular-v15-app.js')
    )
  })
}

async function buildNextjsV15App() {
  await buildGeneratedApp('nextjs', 'nextjs-v15-app', async (appPath) => {
    // Drop the base app build output: it holds symlinks to node_modules packages, which `next build` empties when
    // cleaning it.
    fs.rmSync(path.join(appPath, '.next'), { recursive: true, force: true })
    await modifyPackageJson(appPath, (packageJson) => {
      packageJson.name = 'nextjs-v15-app'
      packageJson.dependencies.next = aliasVersion(rumNextjsPackageJson.devDependencies['next-15-3'])
    })
  })
}

/**
 * Extract the version from a package alias, e.g. `npm:vue-router@4.6.4` -> `4.6.4`
 */
function aliasVersion(alias: string) {
  return alias.replace(/^npm:.*@/, '')
}

async function buildGeneratedApp(baseAppName: string, appName: string, modifyApp: (appPath: string) => Promise<void>) {
  const baseAppPath = `test/apps/${baseAppName}`
  const appPath = `test/apps/${appName}`

  fs.rmSync(appPath, { recursive: true, force: true })
  fs.cpSync(baseAppPath, appPath, { recursive: true })

  await modifyApp(appPath)
  await buildApp(appName)
}

async function modifyPackageJson(appPath: string, update: (packageJson: TestAppPackageJson) => void) {
  await modifyFile(path.join(appPath, 'package.json'), (content: string) => {
    const packageJson = JSON.parse(content) as TestAppPackageJson
    update(packageJson)
    return `${JSON.stringify(packageJson, null, 2)}\n`
  })
}

async function buildExtension(appName: string, options?: { runAt?: string }): Promise<void> {
  const baseExtDir = 'test/apps/base-extension'
  const targetDir = `test/apps/${appName}`

  printLog(`Building app at ${targetDir}...`)

  fs.rmSync(targetDir, { recursive: true, force: true })
  fs.cpSync(baseExtDir, targetDir, { recursive: true })

  const manifestPath = path.join(targetDir, 'manifest.json')
  await modifyFile(manifestPath, (originalContent: string) => {
    const filename = appName.replace('-extension', '')
    let content = originalContent.replace('dist/base.js', `dist/${filename}.js`)

    if (options?.runAt) {
      content = content.replace('document_end', options.runAt)
    }
    return content
  })
}
