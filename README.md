# Datadog Browser SDK

Collect and send browser data to Datadog.

## Getting Started

### Log collection

See the dedicated [Datadog Browser Log Collection documentation][08] to learn how to forward logs from your browser application to Datadog.

### Real User Monitoring

See the dedicated [Datadog Browser RUM Collection documentation][18] to learn how to send RUM data from your browser application to Datadog.

### API Reference

For detailed API information, see the [Datadog Browser SDK API Reference][71].

## npm packages

This repository contains several packages:

| Package          | npm                      | size                     |
| ---------------- | ------------------------ | ------------------------ |
| browser-logs     | [![npm version][01]][02] | [![bundle size][03]][04] |
| browser-rum      | [![npm version][11]][12] | [![bundle size][13]][14] |
| browser-rum-slim | [![npm version][21]][22] | [![bundle size][23]][24] |
| browser-rum-core | [![npm version][51]][52] | [![bundle size][53]][54] |
| browser-worker   | [![npm version][61]][62] | [![bundle size][63]][64] |
| browser-core     | [![npm version][41]][42] | [![bundle size][43]][44] |

## CDN bundles

Datadog provides one CDN bundle per [site][70]:

| Site    | logs                                                           | rum                                                           | rum-slim                                                           | early-collection                                                           |
| ------- | -------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| US1     | https://www.datadoghq-browser-agent.com/us1/v7/datadog-logs.js | https://www.datadoghq-browser-agent.com/us1/v7/datadog-rum.js | https://www.datadoghq-browser-agent.com/us1/v7/datadog-rum-slim.js | https://www.datadoghq-browser-agent.com/us1/v7/datadog-early-collection.js |
| US3     | https://www.datadoghq-browser-agent.com/us3/v7/datadog-logs.js | https://www.datadoghq-browser-agent.com/us3/v7/datadog-rum.js | https://www.datadoghq-browser-agent.com/us3/v7/datadog-rum-slim.js | https://www.datadoghq-browser-agent.com/us3/v7/datadog-early-collection.js |
| US5     | https://www.datadoghq-browser-agent.com/us5/v7/datadog-logs.js | https://www.datadoghq-browser-agent.com/us5/v7/datadog-rum.js | https://www.datadoghq-browser-agent.com/us5/v7/datadog-rum-slim.js | https://www.datadoghq-browser-agent.com/us5/v7/datadog-early-collection.js |
| EU1     | https://www.datadoghq-browser-agent.com/eu1/v7/datadog-logs.js | https://www.datadoghq-browser-agent.com/eu1/v7/datadog-rum.js | https://www.datadoghq-browser-agent.com/eu1/v7/datadog-rum-slim.js | https://www.datadoghq-browser-agent.com/eu1/v7/datadog-early-collection.js |
| AP1     | https://www.datadoghq-browser-agent.com/ap1/v7/datadog-logs.js | https://www.datadoghq-browser-agent.com/ap1/v7/datadog-rum.js | https://www.datadoghq-browser-agent.com/ap1/v7/datadog-rum-slim.js | https://www.datadoghq-browser-agent.com/ap1/v7/datadog-early-collection.js |
| US1-FED | https://www.datadoghq-browser-agent.com/datadog-logs-v7.js     | https://www.datadoghq-browser-agent.com/datadog-rum-v7.js     | https://www.datadoghq-browser-agent.com/datadog-rum-slim-v7.js     | https://www.datadoghq-browser-agent.com/datadog-early-collection-v7.js     |

The `early-collection` bundle is not loaded like the others: it is a tiny script (309 B minified) meant to be inlined or loaded as the very first script of the page. It starts a JS Self-Profiling Profiler session at HTML parse time, which the RUM SDK adopts when it evaluates, so the first collected profile covers the page load instead of starting at SDK evaluation. It requires the same prerequisites as browser profiling (Chrome/Edge, served with the `Document-Policy: js-profiling` response header) and fails silently otherwise.

[1]: https://github.githubassets.com/favicons/favicon.png
[2]: https://imgix.datadoghq.com/img/favicons/favicon-32x32.png
[01]: https://badge.fury.io/js/%40datadog%2Fbrowser-logs.svg
[02]: https://badge.fury.io/js/%40datadog%2Fbrowser-logs
[03]: https://deno.bundlejs.com/badge?q=@datadog/browser-logs&treeshake=[*]
[04]: https://bundlejs.com/?q=@datadog/browser-logs&treeshake=[*]
[08]: https://docs.datadoghq.com/logs/log_collection/javascript
[11]: https://badge.fury.io/js/%40datadog%2Fbrowser-rum.svg
[12]: https://badge.fury.io/js/%40datadog%2Fbrowser-rum
[13]: https://deno.bundlejs.com/badge?q=@datadog/browser-rum&treeshake=[*]
[14]: https://bundlejs.com/?q=@datadog/browser-rum&treeshake=[*]
[18]: https://docs.datadoghq.com/real_user_monitoring/browser/
[21]: https://badge.fury.io/js/%40datadog%2Fbrowser-rum-slim.svg
[22]: https://badge.fury.io/js/%40datadog%2Fbrowser-rum-slim
[23]: https://deno.bundlejs.com/badge?q=@datadog/browser-rum-slim&treeshake=[*]
[24]: https://bundlejs.com/?q=@datadog/browser-rum-slim&treeshake=[*]
[41]: https://badge.fury.io/js/%40datadog%2Fbrowser-core.svg
[42]: https://badge.fury.io/js/%40datadog%2Fbrowser-core
[43]: https://deno.bundlejs.com/badge?q=@datadog/browser-core&treeshake=[*]
[44]: https://bundlejs.com/?q=@datadog/browser-core&treeshake=[*]
[51]: https://badge.fury.io/js/%40datadog%2Fbrowser-rum-core.svg
[52]: https://badge.fury.io/js/%40datadog%2Fbrowser-rum-core
[53]: https://deno.bundlejs.com/badge?q=@datadog/browser-rum-core&treeshake=[*]
[54]: https://bundlejs.com/?q=@datadog/browser-rum-core&treeshake=[*]
[61]: https://badge.fury.io/js/%40datadog%2Fbrowser-worker.svg
[62]: https://badge.fury.io/js/%40datadog%2Fbrowser-worker
[63]: https://deno.bundlejs.com/badge?q=@datadog/browser-worker&treeshake=[*]
[64]: https://bundlejs.com/?q=@datadog/browser-worker&treeshake=[*]
[70]: https://docs.datadoghq.com/getting_started/site/
[71]: https://datadoghq.dev/browser-sdk/
