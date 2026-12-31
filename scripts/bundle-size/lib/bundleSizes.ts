import { formatPercentage, formatSize } from '../../lib/executionUtils.ts'
import { calculateBundleSizes, getDisplayedChunkCopyNames, isReportedBundleName } from '../../lib/computeBundleSize.ts'
import { reportToDatadog } from '../../lib/reportToDatadog.ts'
import type { PerformanceMetric } from './fetchPerformanceMetrics.ts'
import { fetchBundleSizes, fetchPerformanceMetrics } from './fetchPerformanceMetrics.ts'
import { markdownArray, type Pr } from './reportAsAPrComment.ts'

// The value is set to 5% as it's around 10 times the average value for small PRs.
const SIZE_INCREASE_THRESHOLD = 0.05

export async function computeAndReportBundleSizes(pr?: Pr) {
  const localBundleSizes = extractUncompressedBundleSizes(calculateBundleSizes())
  // One log per bundle, so a single log-based metric grouped by `bundle_name` covers every bundle.
  // Report the chunk copies too, so that a PR can compare them with their size on its base commit.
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

  // Show a chunk copy only when it differs from its RUM chunk, in the local or the base build.
  // Commits reported before the chunk copies were reported again have no base size for them: the
  // table shows N/A.
  const displayedChunkCopyNames = getDisplayedChunkCopyNames(localBundleSizes, baseBundleSizes)
  const isDisplayed = ({ name }: PerformanceMetric) =>
    isReportedBundleName(name) || displayedChunkCopyNames.includes(name)

  await pr.setBundleSizes(
    formatBundleSizes({
      baseBundleSizes: baseBundleSizes.filter(isDisplayed),
      localBundleSizes: localBundleSizes.filter(isDisplayed),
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
