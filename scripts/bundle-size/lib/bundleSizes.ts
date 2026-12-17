import { formatPercentage, formatSize } from '../../lib/executionUtils.ts'
import {
  calculateBundleSizes,
  getChunkCopiesWithSizeDifference,
  isReportedBundleName,
} from '../../lib/computeBundleSize.ts'
import { reportToDatadog } from '../../lib/reportToDatadog.ts'
import type { PerformanceMetric } from './fetchPerformanceMetrics.ts'
import { fetchBundleSizes, fetchPerformanceMetrics } from './fetchPerformanceMetrics.ts'
import { markdownArray, type Pr } from './reportAsAPrComment.ts'

// The value is set to 5% as it's around 10 times the average value for small PRs.
const SIZE_INCREASE_THRESHOLD = 0.05

export async function computeAndReportBundleSizes(pr?: Pr) {
  const allLocalBundleSizes = extractUncompressedBundleSizes(calculateBundleSizes())
  const localBundleSizes = allLocalBundleSizes.filter(({ name }) => isReportedBundleName(name))
  // One log per bundle, so a single log-based metric grouped by `bundle_name` covers every bundle
  await reportToDatadog(
    localBundleSizes.map(({ name, value }) => ({
      message: 'Browser SDK bundle size',
      bundle_name: name,
      bundle_size: value,
    }))
  )
  if (!pr) {
    return
  }
  let baseBundleSizes: PerformanceMetric[]
  try {
    const bundleNames = localBundleSizes.map((bundleSize) => bundleSize.name)
    baseBundleSizes = await fetchBundleSizes(pr.lastCommonCommit)
    const missingBundleNames = bundleNames.filter((name) => !baseBundleSizes.some((size) => size.name === name))
    if (missingBundleNames.length > 0) {
      baseBundleSizes.push(...(await fetchPerformanceMetrics('legacyBundle', missingBundleNames, pr.lastCommonCommit)))
    }
  } catch (e) {
    await pr.setBundleSizes('Error fetching base bundle sizes')
    throw e
  }

  // Show a chunk copy in the table only when its size differs by more than 1% from the size of
  // the RUM chunk in the same build. The RUM chunk is the base size of the copy, so the table
  // shows the difference.
  const chunkCopiesWithSizeDifference = getChunkCopiesWithSizeDifference(allLocalBundleSizes)

  // The fetched base sizes can still include the chunk copies: the last common commit on `main`
  // reports them. Remove them so that the base size of a copy is the RUM chunk.
  await pr.setBundleSizes(
    formatBundleSizes({
      baseBundleSizes: baseBundleSizes
        .filter(({ name }) => isReportedBundleName(name))
        .concat(
          chunkCopiesWithSizeDifference.map(({ chunkCopy, rumChunk }) => ({
            name: chunkCopy.name,
            value: rumChunk.value,
          }))
        ),
      localBundleSizes: localBundleSizes.concat(chunkCopiesWithSizeDifference.map(({ chunkCopy }) => chunkCopy)),
    })
  )
}

function extractUncompressedBundleSizes(bundleSizes: Record<string, { uncompressed: number }>): PerformanceMetric[] {
  return Object.entries(bundleSizes).map(([key, size]) => ({ name: key, value: size.uncompressed }))
}

export function formatBundleSizes({
  baseBundleSizes,
  localBundleSizes,
}: {
  baseBundleSizes: PerformanceMetric[]
  localBundleSizes: PerformanceMetric[]
}) {
  let highIncreaseDetected = false
  let message = markdownArray({
    headers: [
      { label: '📦 Bundle Name', align: 'left' },
      { label: 'Base Size', align: 'right' },
      { label: 'Local Size', align: 'right' },
      { label: '𝚫', align: 'right' },
      { label: '𝚫%', align: 'right' },
      { label: 'Status', align: 'center' },
    ],
    rows: localBundleSizes.map((localBundleSize) => {
      const baseBundleSize = baseBundleSizes.find((baseBundleSize) => baseBundleSize.name === localBundleSize.name)

      if (!baseBundleSize) {
        return [formatBundleName(localBundleSize.name), 'N/A', formatSize(localBundleSize.value), 'N/A', 'N/A', 'N/A']
      }

      const percentageChange = (localBundleSize.value - baseBundleSize.value) / baseBundleSize.value

      let status = '✅'
      if (percentageChange > SIZE_INCREASE_THRESHOLD) {
        status = '⚠️'
        highIncreaseDetected = true
      }
      return [
        formatBundleName(localBundleSize.name),
        formatSize(baseBundleSize.value),
        formatSize(localBundleSize.value),
        formatSize(localBundleSize.value - baseBundleSize.value, { includeSign: true }),
        formatPercentage(percentageChange, { includeSign: true }),
        status,
      ]
    }),
  })

  if (highIncreaseDetected) {
    message += `\n⚠️ The increase is particularly high and exceeds ${formatPercentage(SIZE_INCREASE_THRESHOLD)}. Please check the changes.`
  }

  return message
}

function formatBundleName(bundleName: string): string {
  return bundleName
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
