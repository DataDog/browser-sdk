import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'

type RenderReasonsLevel = 'off' | 'basic' | 'props' | 'hooks' | 'full'

const ALL_LEVELS: readonly RenderReasonsLevel[] = ['off', 'basic', 'props', 'hooks', 'full']
const REPO_ROOT = path.resolve(import.meta.dirname, '../..')
const APP_DIR = path.join(REPO_ROOT, 'test/apps/react-shopist-like')
const DIST_DIR = path.join(APP_DIR, 'dist')

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

interface SingleRunResult {
  level: RenderReasonsLevel
  commitTimesMs: number[]
  commitCount: number
  renderCount: number
  reasonsTruncatedCommits: number
  windowTruncated: boolean
  rawBytes: number
  gzipBytes: number
  crossOriginIsolated: boolean
}

interface LevelSummary {
  level: RenderReasonsLevel
  runs: number
  commitsPerRun: number
  rendersPerRun: number
  reasonsTruncatedCommits: number
  windowTruncatedRuns: number
  commitTimeMs: {
    p50: number
    p95: number
    mean: number
    samples: number
  }
  payloadBytes: {
    raw: number
    gzip: number
  }
  vsOff: {
    p50DeltaMs: number
    p50DeltaPct: number | null
    p95DeltaMs: number
    p95DeltaPct: number | null
    rawDeltaBytes: number
    rawDeltaPct: number | null
    gzipDeltaBytes: number
    gzipDeltaPct: number | null
  }
}

interface BenchmarkWindow extends Window {
  __DD_BENCH_COMMIT_TIMES_MS__?: number[]
  __REACT_DEVTOOLS_GLOBAL_HOOK__?: {
    isDisabled: boolean
    supportsFiber: boolean
    renderers: Map<number, unknown>
    inject: (renderer: unknown) => number
    onCommitFiberRoot?: (...args: unknown[]) => unknown
    onCommitFiberUnmount: () => void
    onScheduleFiberRoot: () => void
    onPostCommitFiberRoot: () => void
    checkDCE: () => void
    setStrictMode: () => void
  }
  DD_RUM?: {
    stopSession?: () => void
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      runs: { type: 'string', default: '5' },
      warmup: { type: 'string', default: '1' },
      levels: { type: 'string', default: ALL_LEVELS.join(',') },
      build: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      'json-out': { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })

  if (values.help) {
    printHelp()
    return
  }

  const measuredRuns = parsePositiveInt(values.runs, '--runs', 1)
  const warmupRuns = parsePositiveInt(values.warmup, '--warmup', 0)
  const levels = parseLevels(values.levels)

  if (values.build || !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.log('Building react-shopist-like production profiling bundle...')
    execFileSync(process.execPath, ['scripts/build/build-test-apps.ts', '--app', 'react-shopist-like'], {
      cwd: REPO_ROOT,
      stdio: 'inherit',
    })
  }

  const { server, port } = await startStaticServer(DIST_DIR)
  const baseUrl = `http://127.0.0.1:${port}`
  const browser = await chromium.launch({ headless: true })

  try {
    const resultsByLevel = new Map<RenderReasonsLevel, SingleRunResult[]>()
    for (const level of levels) {
      resultsByLevel.set(level, [])
    }

    const totalRounds = warmupRuns + measuredRuns
    for (let round = 0; round < totalRounds; round++) {
      const isWarmup = round < warmupRuns
      if (!values.json) {
        const label = isWarmup
          ? `Warmup round ${round + 1}/${warmupRuns}`
          : `Measured round ${round - warmupRuns + 1}/${measuredRuns}`
        console.log(`${label} (${levels.join(', ')})...`)
      }

      for (const level of levels) {
        const runResult = await runScenario(browser, baseUrl, level)
        if (!isWarmup) {
          resultsByLevel.get(level)!.push(runResult)
        }
      }
    }

    const summaries = buildSummaries(levels, resultsByLevel)
    const report = {
      timestamp: new Date().toISOString(),
      measuredRunsPerLevel: measuredRuns,
      warmupRunsPerLevel: warmupRuns,
      crossOriginIsolated: resultsByLevel.get(levels[0])?.[0]?.crossOriginIsolated ?? false,
      results: summaries,
    }

    if (values['json-out']) {
      fs.writeFileSync(values['json-out'], `${JSON.stringify(report, null, 2)}\n`)
    }

    if (values.json) {
      console.log(JSON.stringify(report, null, 2))
    } else {
      console.log('')
      console.log(formatMarkdownTable(summaries))
      console.log('')
      console.log('JSON summary:')
      console.log(JSON.stringify(report, null, 2))
    }
  } finally {
    await browser.close()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

function printHelp() {
  console.log('Usage: node test/performance/benchmarkReactRenderReasons.ts [options]')
  console.log('')
  console.log('Benchmarks React renderReasons collection overhead (per-commit p50/p95 ms and')
  console.log('react-profiling.json raw + gzip payload size) on react-shopist-like production profiling build.')
  console.log('')
  console.log('Options:')
  console.log('  --runs <n>          Measured repetitions per level (default: 5)')
  console.log('  --warmup <n>        Discarded warmup repetitions per level (default: 1)')
  console.log('  --levels <csv>      Comma-separated levels (default: off,basic,props,hooks,full)')
  console.log('  --build             Rebuild react-shopist-like before running')
  console.log('  --json              Output JSON only')
  console.log('  --json-out <file>   Write JSON report to a file')
  console.log('  -h, --help          Show this help message')
}

function parsePositiveInt(raw: string, flag: string, min: number): number {
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min) {
    throw new Error(`Invalid value for ${flag}: "${raw}" (expected integer >= ${min})`)
  }
  return n
}

function parseLevels(raw: string): RenderReasonsLevel[] {
  const levels = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean) as RenderReasonsLevel[]
  for (const level of levels) {
    if (!ALL_LEVELS.includes(level)) {
      throw new Error(`Invalid renderReasons level: "${level}"`)
    }
  }
  if (levels.length === 0) {
    throw new Error('At least one level must be provided')
  }
  return levels
}

function startStaticServer(dir: string): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1')
      let filePath = path.join(dir, reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname)
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(dir, 'index.html')
      }
      const ext = path.extname(filePath)
      const headers: Record<string, string> = {
        'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
        // Enable crossOriginIsolated so Chromium provides 5us performance.now() resolution
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Resource-Policy': 'same-origin',
      }
      if (ext === '.html') {
        headers['Document-Policy'] = 'js-profiling'
      }
      res.writeHead(200, headers)
      fs.createReadStream(filePath).pipe(res)
    })
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      resolve({ server, port })
    })
  })
}

function extractReactProfilingJson(buffer: Buffer, contentType: string): string | undefined {
  const match = /boundary=([^;\s]+)/.exec(contentType)
  if (!match) {
    return undefined
  }
  const boundary = `--${match[1].replace(/^"|"$/g, '')}`
  const parts = buffer.toString('utf8').split(boundary)
  for (const part of parts) {
    if (part.includes('name="react-profiling.json"') || part.includes('filename="react-profiling.json"')) {
      const separatorIdx = part.indexOf('\r\n\r\n')
      if (separatorIdx !== -1) {
        return part.slice(separatorIdx + 4).replace(/\r\n$/, '')
      }
    }
  }
  return undefined
}

async function runScenario(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  baseUrl: string,
  level: RenderReasonsLevel
): Promise<SingleRunResult> {
  const context = await browser.newContext()
  const page = await context.newPage()

  // Wrap the SDK's onCommitFiberRoot handler via a property setter on __REACT_DEVTOOLS_GLOBAL_HOOK__
  // so we time the exact SDK commit callback (incl. reason analysis) without adding any code to default SDK builds.
  await page.addInitScript(() => {
    const win = window as unknown as BenchmarkWindow
    const commitTimesMs: number[] = []
    win.__DD_BENCH_COMMIT_TIMES_MS__ = commitTimesMs

    const renderers = new Map<number, unknown>()
    let currentOnCommit: ((...args: unknown[]) => unknown) | undefined = () => undefined

    const noop = () => undefined
    const hook: NonNullable<BenchmarkWindow['__REACT_DEVTOOLS_GLOBAL_HOOK__']> = {
      isDisabled: false,
      supportsFiber: true,
      renderers,
      inject(renderer: unknown) {
        const id = renderers.size + 1
        renderers.set(id, renderer)
        return id
      },
      onCommitFiberUnmount: noop,
      onScheduleFiberRoot: noop,
      onPostCommitFiberRoot: noop,
      checkDCE: noop,
      setStrictMode: noop,
    }

    Object.defineProperty(hook, 'onCommitFiberRoot', {
      configurable: true,
      enumerable: true,
      get() {
        return currentOnCommit
      },
      set(nextHandler: ((...args: unknown[]) => unknown) | undefined) {
        if (typeof nextHandler !== 'function') {
          currentOnCommit = nextHandler
          return
        }
        currentOnCommit = function timedOnCommitFiberRoot(this: unknown, ...args: unknown[]) {
          const start = performance.now()
          const result = nextHandler.apply(this, args)
          commitTimesMs.push(performance.now() - start)
          return result
        }
      },
    })

    win.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook
  })

  let capturedProfileJson: string | undefined

  await page.route('**/*', async (route) => {
    const url = route.request().url()
    if (url.startsWith(baseUrl)) {
      await route.continue()
      return
    }
    if (url.includes('/api/v2/profile')) {
      const buf = route.request().postDataBuffer()
      const contentType = route.request().headers()['content-type'] ?? ''
      if (buf) {
        const extracted = extractReactProfilingJson(buf, contentType)
        if (extracted) {
          capturedProfileJson = extracted
        }
      }
    }
    await route.fulfill({
      status: 202,
      headers: {
        'Content-Type': 'application/json',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
      body: '{}',
    })
  })

  // Scripted e-commerce scenario (~40 commits: category navigations, product detail views,
  // cart mutations, quantity updates, and controlled form edits).
  await page.goto(`${baseUrl}/?renderReasons=${level}`, { waitUntil: 'networkidle', timeout: 20_000 })
  await page.waitForSelector('.product-card', { timeout: 10_000 })

  // Category navigations
  for (const category of ['CHAIRS', 'SOFAS', 'BEDDING', 'LIGHTING']) {
    await page.getByRole('link', { name: category }).click()
    await page.waitForTimeout(30)
  }
  await page.getByRole('link', { name: 'COUCH CACHE' }).click()
  await page.waitForSelector('.product-card', { timeout: 10_000 })

  // Browse 3 products and add items to cart
  for (const cardIndex of [0, 1, 2]) {
    await page.locator('.product-card').nth(cardIndex).click()
    await page.waitForSelector('.add-to-cart-button', { timeout: 10_000 })
    await page.locator('.add-to-cart-button').click()
    if (cardIndex < 2) {
      await page.locator('.add-to-cart-button').click()
    }
    await page.locator('.back-button').click()
    await page.waitForSelector('.product-card', { timeout: 10_000 })
  }

  // Cart interactions
  await page.getByRole('link', { name: /CART/ }).click()
  await page.waitForSelector('.quantity-button', { timeout: 10_000 })
  const plusButtons = page.locator('.quantity-button').filter({ hasText: '+' })
  const minusButtons = page.locator('.quantity-button').filter({ hasText: '-' })
  await plusButtons.first().click()
  await plusButtons.first().click()
  await plusButtons.nth(1).click()
  await minusButtons.first().click()
  await page.locator('.remove-button').last().click()
  await page.waitForTimeout(30)

  // Profile navigation + controlled form edits (one React commit per keystroke/select)
  await page.getByRole('link', { name: 'MY PROFILE' }).click()
  await page.waitForSelector('.edit-profile-button', { timeout: 10_000 })
  await page.locator('.edit-profile-button').click()
  await page.waitForSelector('#firstName', { timeout: 10_000 })

  const firstNameInput = page.locator('#firstName')
  await firstNameInput.click()
  await firstNameInput.pressSequentially('Jane')

  const lastNameInput = page.locator('#lastName')
  await lastNameInput.click()
  await lastNameInput.pressSequentially('Smith')

  const addressInput = page.locator('#address')
  await addressInput.click()
  await addressInput.pressSequentially(' Apt 4')

  await page.locator('#state').selectOption('CA')
  await page.locator('.save-button').click()
  await page.waitForSelector('.edit-profile-button', { timeout: 10_000 })

  const { commitTimesMs, crossOriginIsolated } = await page.evaluate(() => {
    const win = window as unknown as BenchmarkWindow
    return {
      commitTimesMs: win.__DD_BENCH_COMMIT_TIMES_MS__ ?? [],
      crossOriginIsolated: window.crossOriginIsolated,
    }
  })

  // Flush the profiling window cleanly via stopSession while keeping the page alive
  await page.evaluate(() => {
    const win = window as unknown as BenchmarkWindow
    win.DD_RUM?.stopSession?.()
  })

  const deadline = Date.now() + 5000
  while (!capturedProfileJson && Date.now() < deadline) {
    await page.waitForTimeout(50)
  }

  await context.close()

  if (!capturedProfileJson) {
    throw new Error(`No /api/v2/profile payload captured for level "${level}"`)
  }

  const parsed = JSON.parse(capturedProfileJson) as {
    truncated?: boolean
    commits?: Array<{ reasons_truncated?: boolean; renders: unknown[] }>
  }
  const commits = parsed.commits ?? []
  const rawBuf = Buffer.from(capturedProfileJson, 'utf8')
  const gzipBuf = gzipSync(rawBuf)

  return {
    level,
    commitTimesMs,
    commitCount: commits.length,
    renderCount: commits.reduce((sum, commit) => sum + commit.renders.length, 0),
    reasonsTruncatedCommits: commits.filter((commit) => commit.reasons_truncated === true).length,
    windowTruncated: parsed.truncated === true,
    rawBytes: rawBuf.length,
    gzipBytes: gzipBuf.length,
    crossOriginIsolated,
  }
}

function buildSummaries(
  levels: RenderReasonsLevel[],
  resultsByLevel: Map<RenderReasonsLevel, SingleRunResult[]>
): LevelSummary[] {
  const prelim = levels.map((level) => {
    const runs = resultsByLevel.get(level)!
    const allCommitTimes = runs.flatMap((r) => r.commitTimesMs)
    const sorted = [...allCommitTimes].sort((a, b) => a - b)

    return {
      level,
      runs: runs.length,
      commitsPerRun: round(mean(runs.map((r) => r.commitCount)), 1),
      rendersPerRun: round(mean(runs.map((r) => r.renderCount)), 1),
      reasonsTruncatedCommits: runs.reduce((sum, r) => sum + r.reasonsTruncatedCommits, 0),
      windowTruncatedRuns: runs.filter((r) => r.windowTruncated).length,
      commitTimeMs: {
        p50: round(percentile(sorted, 50), 4),
        p95: round(percentile(sorted, 95), 4),
        mean: round(mean(sorted), 4),
        samples: sorted.length,
      },
      payloadBytes: {
        raw: Math.round(mean(runs.map((r) => r.rawBytes))),
        gzip: Math.round(mean(runs.map((r) => r.gzipBytes))),
      },
    }
  })

  const baseline = prelim.find((entry) => entry.level === 'off') ?? prelim[0]

  return prelim.map((entry) => ({
    ...entry,
    vsOff: {
      p50DeltaMs: round(entry.commitTimeMs.p50 - baseline.commitTimeMs.p50, 4),
      p50DeltaPct: pctDelta(entry.commitTimeMs.p50, baseline.commitTimeMs.p50),
      p95DeltaMs: round(entry.commitTimeMs.p95 - baseline.commitTimeMs.p95, 4),
      p95DeltaPct: pctDelta(entry.commitTimeMs.p95, baseline.commitTimeMs.p95),
      rawDeltaBytes: entry.payloadBytes.raw - baseline.payloadBytes.raw,
      rawDeltaPct: pctDelta(entry.payloadBytes.raw, baseline.payloadBytes.raw),
      gzipDeltaBytes: entry.payloadBytes.gzip - baseline.payloadBytes.gzip,
      gzipDeltaPct: pctDelta(entry.payloadBytes.gzip, baseline.payloadBytes.gzip),
    },
  }))
}

function mean(values: number[]): number {
  if (values.length === 0) {
    return 0
  }
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) {
    return 0
  }
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[index]
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function pctDelta(value: number, baseline: number): number | null {
  if (baseline === 0) {
    return null
  }
  return round(((value - baseline) / baseline) * 100, 1)
}

function formatDeltaPct(pct: number | null): string {
  if (pct === null) {
    return 'n/a'
  }
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
}

function formatMarkdownTable(summaries: LevelSummary[]): string {
  const headers = [
    'Level',
    'Commits/run',
    'Renders/run',
    'p50 (ms)',
    'p50 vs off',
    'p95 (ms)',
    'p95 vs off',
    'Raw (B)',
    'Raw vs off',
    'Gzip (B)',
    'Gzip vs off',
  ]
  const rows = summaries.map((s) => [
    s.level,
    String(s.commitsPerRun),
    String(s.rendersPerRun),
    s.commitTimeMs.p50.toFixed(4),
    s.level === 'off'
      ? 'baseline'
      : `${s.vsOff.p50DeltaMs >= 0 ? '+' : ''}${s.vsOff.p50DeltaMs.toFixed(4)}ms (${formatDeltaPct(s.vsOff.p50DeltaPct)})`,
    s.commitTimeMs.p95.toFixed(4),
    s.level === 'off'
      ? 'baseline'
      : `${s.vsOff.p95DeltaMs >= 0 ? '+' : ''}${s.vsOff.p95DeltaMs.toFixed(4)}ms (${formatDeltaPct(s.vsOff.p95DeltaPct)})`,
    String(s.payloadBytes.raw),
    s.level === 'off' ? 'baseline' : `+${s.vsOff.rawDeltaBytes} (${formatDeltaPct(s.vsOff.rawDeltaPct)})`,
    String(s.payloadBytes.gzip),
    s.level === 'off' ? 'baseline' : `+${s.vsOff.gzipDeltaBytes} (${formatDeltaPct(s.vsOff.gzipDeltaPct)})`,
  ])

  const widths = headers.map((header, i) => Math.max(header.length, ...rows.map((row) => row[i].length)))
  const formatRow = (cols: string[]) => `| ${cols.map((c, i) => c.padEnd(widths[i])).join(' | ')} |`
  const separator = `| ${widths.map((w) => '-'.repeat(w)).join(' | ')} |`

  return [formatRow(headers), separator, ...rows.map(formatRow)].join('\n')
}
