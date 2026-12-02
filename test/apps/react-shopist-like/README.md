# React Shopist - Lightweight E-Commerce App

A lightweight React-based e-commerce application for performance benchmarking and profiling of Datadog Browser SDK.

## Pages

- 🛍️ **Product Listing** – Displays product grid with category filtering and search functionality.
- 📦 **Product Detail** – Shows detailed product information with add-to-cart interactions.
- 🛒 **Shopping Cart** – Manages cart items with quantity updates and checkout flow.

## Performance metrics target

Target to have Web Vitals in the "Good" score range.

- **LCP**: ~1000ms
- **CLS**: ~0.05ms
- **INP**: ~60ms
- **TBT**: ~0ms

## Getting Started

### Prerequisites

- Node.js 20+ (recommended)
- Yarn (uses Yarn by default)

### Installation

```bash
# Install dependencies
yarn install
```

### Development

```bash
# Run development server (opens browser automatically)
yarn dev
```

The app will be available at `http://localhost:3002`

### Building for Production

```bash
# Create production build (includes TypeScript compilation)
yarn build

# Preview production build
yarn preview
```

### Render Reasons Configuration & Benchmark

You can switch the React profiler `renderReasons` level (`off` | `basic` | `props` | `hooks` | `full`) via query string or environment variable (query string takes precedence):

```bash
# Query parameter (wins over env)
http://localhost:3002/?renderReasons=hooks

# Or via Vite environment variable
VITE_DD_RENDER_REASONS=basic yarn dev
```

To benchmark per-commit collection time (p50 / p95) and `react-profiling.json` raw + gzip payload size across all levels against the `off` baseline in headless Chromium (no network/staging uploads):

```bash
# From the repository root:
node scripts/build/build-test-apps.ts --app react-shopist-like
node test/performance/benchmarkReactRenderReasons.ts --runs 5 --warmup 1
# Pass --json for JSON-only output or --json-out <file> to save the report
```
