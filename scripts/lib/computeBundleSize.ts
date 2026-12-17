import path from 'node:path'
import fs from 'node:fs'
import zlib from 'node:zlib'

const packages = [
  'browser-rum',
  'browser-logs',
  'browser-rum-slim',
  'browser-worker',
  'browser-rum-shopify',
  'browser-early-collection',
] as const

interface BundleSize {
  uncompressed: number
  gzipped: number
}

interface BundleSizes {
  [key: string]: BundleSize
}

export function getPackageName(file: string): string | undefined {
  let name: string
  if (file.includes('chunk')) {
    const { chunkName, packageName } =
      file.match(/chunks\/(?<chunkName>[a-zA-Z0-9]*)-[a-z0-9]*-datadog-(?<packageName>[a-z-]*)\.js/)?.groups ?? {}
    name = `${packageName}_${chunkName.replace(/^datadog/, '').toLowerCase()}`
  } else {
    name = file.replace('datadog-', '').replace('.js', '')
  }

  // Keys are used as metric names (`bundle_sizes.<key>`), which don't support dashes
  return name.replaceAll('-', '_')
}

function getGzippedBundleSize(filePath: string): number {
  try {
    const content = fs.readFileSync(filePath)
    const gzipped = zlib.gzipSync(content)

    return gzipped.length
  } catch (error) {
    throw new Error('Failed to get gzipped bundle size', { cause: error })
  }
}

function getUncompressedBundleSize(filePath: string): number {
  try {
    const file = fs.statSync(filePath)

    return file.size
  } catch (error) {
    throw new Error('Failed to get bundle size', { cause: error })
  }
}

function getPackageSize(packageName: string): BundleSizes {
  const bundleSizes: BundleSizes = {}
  const packagePath = path.join(import.meta.dirname, `../../packages/${packageName}/bundle/`)

  for (const file of fs.globSync('**/*.js', { cwd: packagePath })) {
    const name = getPackageName(file)

    if (!name) {
      continue
    }

    const filePath = path.join(packagePath, file)

    bundleSizes[name] = {
      uncompressed: getUncompressedBundleSize(filePath),
      gzipped: getGzippedBundleSize(filePath),
    }
  }

  return bundleSizes
}

// The Salesforce and Shopify Profiler and Recorder chunks are almost the same as the RUM chunks.
// Do not report them.
const redundantBundleNameBaseNames = new Map<string, string>([
  ['rum_salesforce_profiler', 'rum_profiler'],
  ['rum_salesforce_recorder', 'rum_recorder'],
  ['rum_shopify_profiler', 'rum_profiler'],
  ['rum_shopify_recorder', 'rum_recorder'],
])

export function isReportedBundleName(name: string): boolean {
  return !redundantBundleNameBaseNames.has(name)
}

// Returns the name of the RUM chunk that a chunk copy duplicates, for example
// `rum_salesforce_recorder` -> `rum_recorder`.
export function getRedundantBundleNameBaseName(name: string): string | undefined {
  return redundantBundleNameBaseNames.get(name)
}

export interface BundleSizeEntry {
  name: string
  value: number
}

export interface ChunkCopySizeDifference {
  chunkCopy: BundleSizeEntry
  rumChunk: BundleSizeEntry
}

// A chunk copy with a size difference larger than this is not a copy anymore: the derived bundle
// kept the chunk code in its main bundle.
const CHUNK_COPY_SIZE_DIFFERENCE_THRESHOLD = 0.01

// Returns each chunk copy whose size differs by more than 1% from the size of the RUM chunk in
// the same build. The RUM chunk is the reference of the comparison.
export function getChunkCopiesWithSizeDifference(bundleSizes: BundleSizeEntry[]): ChunkCopySizeDifference[] {
  const chunkCopiesWithSizeDifference: ChunkCopySizeDifference[] = []
  for (const chunkCopy of bundleSizes) {
    const rumChunkName = getRedundantBundleNameBaseName(chunkCopy.name)
    if (!rumChunkName) {
      continue
    }
    const rumChunk = bundleSizes.find(({ name }) => name === rumChunkName)
    if (!rumChunk) {
      continue
    }
    if (Math.abs((chunkCopy.value - rumChunk.value) / rumChunk.value) > CHUNK_COPY_SIZE_DIFFERENCE_THRESHOLD) {
      chunkCopiesWithSizeDifference.push({ chunkCopy, rumChunk })
    }
  }
  return chunkCopiesWithSizeDifference
}

export function calculateBundleSizes(): BundleSizes {
  const bundleSizes: BundleSizes = {}

  for (const pkg of packages) {
    Object.assign(bundleSizes, getPackageSize(pkg))
  }

  return bundleSizes
}
