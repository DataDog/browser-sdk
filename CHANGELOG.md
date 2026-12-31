<!-- DO NOT MODIFY IT BY HAND. This file is generated automatically by release-please. -->

# Changelog

Entries are generated from the pull request titles ([Conventional Commits](https://www.conventionalcommits.org/)).
Releases up to v7.19.0 used [gitmoji](https://gitmoji.dev/) prefixes instead: 💥 breaking change, ✨ new feature,
🐛 bug fix, ⚡️ performance, 📝 documentation, ⚗️ experimental.

---

## [7.23.0](https://github.com/DataDog/browser-sdk/compare/v7.22.0...v7.23.0) (2026-12-31)


### Features

* **debugger:** Adopt compact $dd/$dc Live Debugger instrumentation hooks ([#5415](https://github.com/DataDog/browser-sdk/issues/5415)) ([d6d485a](https://github.com/DataDog/browser-sdk/commit/d6d485a6c724bc3d62756cdfdfaeeac7a011bf7a))
* **logs-plugin:** Add a plugin that runs Logs inside RUM ([#5431](https://github.com/DataDog/browser-sdk/issues/5431)) ([f2832e3](https://github.com/DataDog/browser-sdk/commit/f2832e356a24c866aff213152134ee7138bd4073))
* **rum:** Add debug and error telemetry to the plugin API ([#5307](https://github.com/DataDog/browser-sdk/issues/5307)) ([2718a79](https://github.com/DataDog/browser-sdk/commit/2718a7950550ddb38a448190e212316814e7eb84))
* **rum:** Extend addError public API to cover plugins ([#5442](https://github.com/DataDog/browser-sdk/issues/5442)) ([37560f8](https://github.com/DataDog/browser-sdk/commit/37560f80d7d043eb08f37be4f90415a9e289fa11))
* **rum:** Let manual resources count as page activity ([#5393](https://github.com/DataDog/browser-sdk/issues/5393)) ([20a3393](https://github.com/DataDog/browser-sdk/commit/20a3393e2f0465376e9da183d746a4761ad4d2ef))
* **rum:** Report webdriver automation on view events ([#5417](https://github.com/DataDog/browser-sdk/issues/5417)) ([85a8b1e](https://github.com/DataDog/browser-sdk/commit/85a8b1e203c972a70eb878685fde13f7d6454e3e))
* **rum:** Stop manual resource with error ([#5405](https://github.com/DataDog/browser-sdk/issues/5405)) ([3c83c6b](https://github.com/DataDog/browser-sdk/commit/3c83c6bbf40a5c34e63a0732fa37008247a01c3b))
* **shopify:** Expand the app pixel session on checkout clicks ([#5370](https://github.com/DataDog/browser-sdk/issues/5370)) ([1e30ff5](https://github.com/DataDog/browser-sdk/commit/1e30ff56eba2059c746084edd71d93ab6cbf6458))


### Bug Fixes

* **core:** Parse browser extension URLs in Firefox and Safari stack traces ([#5366](https://github.com/DataDog/browser-sdk/issues/5366)) ([781374b](https://github.com/DataDog/browser-sdk/commit/781374be514b59b7cbdc498cc3d1b912b8c1e992))
* **logs:** Resolve the internal entry in strict ESM bundlers ([#5430](https://github.com/DataDog/browser-sdk/issues/5430)) ([65f8a24](https://github.com/DataDog/browser-sdk/commit/65f8a248cb4ab30b7a8c0dc269caff693c53737d))
* **rum:** Keep the call time of operation steps buffered before init ([#5450](https://github.com/DataDog/browser-sdk/issues/5450)) ([8c22407](https://github.com/DataDog/browser-sdk/commit/8c224075f6fa9bd9f71c5fed35817249a7e16e99))
* **rum:** Link long tasks to actions they overlap ([#5473](https://github.com/DataDog/browser-sdk/issues/5473)) ([407072b](https://github.com/DataDog/browser-sdk/commit/407072b6e81e59bdbefead38633215187aed63b8))
* **rum:** Start the document resource duration at fetchStart when it is before the time origin ([#5437](https://github.com/DataDog/browser-sdk/issues/5437)) ([428fbee](https://github.com/DataDog/browser-sdk/commit/428fbeee6fbb8b3c2758240b0186dd44388c275b))
* **rum:** Start the first byte at fetchStart when it is before the time origin ([#5458](https://github.com/DataDog/browser-sdk/issues/5458)) ([f6b6b1d](https://github.com/DataDog/browser-sdk/commit/f6b6b1de763c7e7c7f36aaa60cb719a7f2d1c684))


### Performance Improvements

* **shopify:** Move the recorder code back to the lazy chunk ([#5423](https://github.com/DataDog/browser-sdk/issues/5423)) ([7e82559](https://github.com/DataDog/browser-sdk/commit/7e8255921fa818be032a9e94bb4e4e40deb77ea6))


### Documentation

* **rum,react,vue,nextjs,nuxt,angular,logs:** Complete the API reference ([#5449](https://github.com/DataDog/browser-sdk/issues/5449)) ([48a3d56](https://github.com/DataDog/browser-sdk/commit/48a3d563235b02e8a6b0e092bfbcf251717112ba))


### Internal Changes

* **ci:** Fix the deployment mark of the multi-datacenter deploys ([#5409](https://github.com/DataDog/browser-sdk/issues/5409)) ([d6db3d8](https://github.com/DataDog/browser-sdk/commit/d6db3d83e7fe9db83c04ecabd9d8523d7310ada1))
* **ci:** Use internal mirrors for CI image bases ([#5441](https://github.com/DataDog/browser-sdk/issues/5441)) ([4a68940](https://github.com/DataDog/browser-sdk/commit/4a68940bf50a584eb09d5fcc916fbf928bcf7aa0))
* **debugger:** Fix flaky first-hit RUM action e2e tests on Firefox ([#5481](https://github.com/DataDog/browser-sdk/issues/5481)) ([f36ed92](https://github.com/DataDog/browser-sdk/commit/f36ed92dc972c2cc80ea6a642db5c32b1aac994c))
* **deps:** lock file maintenance ([#5428](https://github.com/DataDog/browser-sdk/issues/5428)) ([0158f54](https://github.com/DataDog/browser-sdk/commit/0158f54de471d99d1d58958b886286ac455c0733))
* **deps:** Only install npm package versions that are at least 7 days old ([#5453](https://github.com/DataDog/browser-sdk/issues/5453)) ([b32f859](https://github.com/DataDog/browser-sdk/commit/b32f859e53a12ea073fd39a062f794dde1a00941))
* **deps:** update all non-major dependencies ([#5425](https://github.com/DataDog/browser-sdk/issues/5425)) ([4838a5c](https://github.com/DataDog/browser-sdk/commit/4838a5cb9a6af6e5d3b21cb2821704219ae06b8a))
* **deps:** update all non-major dependencies ([#5462](https://github.com/DataDog/browser-sdk/issues/5462)) ([f87eba4](https://github.com/DataDog/browser-sdk/commit/f87eba4c01f19f533775ed8ebe9663d316cee2fc))
* **deps:** update all non-major dependencies ([#5466](https://github.com/DataDog/browser-sdk/issues/5466)) ([beaa845](https://github.com/DataDog/browser-sdk/commit/beaa8452705dad11459a4500abddae582b09a22e))
* **deps:** update all non-major dependencies ([#5492](https://github.com/DataDog/browser-sdk/issues/5492)) ([18a97bc](https://github.com/DataDog/browser-sdk/commit/18a97bc35eedd0f2fbd47cdc44343922ded3fbd5))
* **deps:** update dependencies that need a manual review ([#5426](https://github.com/DataDog/browser-sdk/issues/5426)) ([0cbd81f](https://github.com/DataDog/browser-sdk/commit/0cbd81fb6a022c96c912fb09e22cb722121cfcb9))
* **deps:** update dependencies that need a manual review ([#5465](https://github.com/DataDog/browser-sdk/issues/5465)) ([6e059bb](https://github.com/DataDog/browser-sdk/commit/6e059bb50522a052df7748105acef6de65d23f0a))
* **e2e:** Fix flaky session freeze/resume test caused by sampled telemetry metrics ([#5467](https://github.com/DataDog/browser-sdk/issues/5467)) ([c30bca8](https://github.com/DataDog/browser-sdk/commit/c30bca89d6f4299b342a7496cb72e4055da3c834))
* **e2e:** Poll the session cookie in the session expire and renew helpers ([#5472](https://github.com/DataDog/browser-sdk/issues/5472)) ([667854e](https://github.com/DataDog/browser-sdk/commit/667854e639e4802a956cae0dd88a546160801f89))
* **e2e:** Set an explicit public path in the microfrontend test app ([#5494](https://github.com/DataDog/browser-sdk/issues/5494)) ([24483ba](https://github.com/DataDog/browser-sdk/commit/24483ba43aa6061ed0e050d448157d803e833033))
* **logs,core:** Let the Logs contexts take RUM's sources ([#5349](https://github.com/DataDog/browser-sdk/issues/5349)) ([04c4a15](https://github.com/DataDog/browser-sdk/commit/04c4a151b0e454a9a93026153bc5616ccd8ab89a))
* **logs:** Add the @datadog/browser-logs/internal entry ([#5371](https://github.com/DataDog/browser-sdk/issues/5371)) ([12245bc](https://github.com/DataDog/browser-sdk/commit/12245bca78ab0177a49439d5d1919994f33ea6e9))
* **logs:** Use Logs' sample rate in the session context ([#5338](https://github.com/DataDog/browser-sdk/issues/5338)) ([fbf9741](https://github.com/DataDog/browser-sdk/commit/fbf974143d012b71f933b1d3edd1b614777675cd))
* **release:** Check that every public package is on npm ([#5468](https://github.com/DataDog/browser-sdk/issues/5468)) ([ab284de](https://github.com/DataDog/browser-sdk/commit/ab284de06db980bb2ea75f225716845217008fb7))
* **repo:** Ask for validation criteria in PR test instructions ([#5497](https://github.com/DataDog/browser-sdk/issues/5497)) ([c27c86e](https://github.com/DataDog/browser-sdk/commit/c27c86ed73e85ee98b72f19e17c2b7b0816c04a5))
* **repo:** Remove the staging checkbox from the PR template ([#5433](https://github.com/DataDog/browser-sdk/issues/5433)) ([3164b78](https://github.com/DataDog/browser-sdk/commit/3164b78ea409f713b3e05ca9976c9e3848632f20))
* **repo:** Remove unused revise-agents-md command ([#5432](https://github.com/DataDog/browser-sdk/issues/5432)) ([7402ff5](https://github.com/DataDog/browser-sdk/commit/7402ff5de37192f7263f02e1c8f6855fa7ba40e7))
* **repo:** Share agent skills through .agents/skills ([#5482](https://github.com/DataDog/browser-sdk/issues/5482)) ([23e9828](https://github.com/DataDog/browser-sdk/commit/23e9828a92b9256d2d10da06bdff4a12fe63f19c))
* **rum,core:** Give RUM plugins a batch for another intake ([#5424](https://github.com/DataDog/browser-sdk/issues/5424)) ([b439316](https://github.com/DataDog/browser-sdk/commit/b439316d622e69fb8e897f43cf11eedb100c5fcc))
* **rum:** Block network fetches in serializeNode snapshot tests ([#5495](https://github.com/DataDog/browser-sdk/issues/5495)) ([a3e24a0](https://github.com/DataDog/browser-sdk/commit/a3e24a08294ebd1acd6a5f1b1db99013b2c0fe7c))
* **rum:** Fix flaky preStartRum plugin telemetry buffering test ([#5470](https://github.com/DataDog/browser-sdk/issues/5470)) ([087fbe3](https://github.com/DataDog/browser-sdk/commit/087fbe3be98cb61bb44d568f06d97416762fa8c3))
* **rum:** Remove the VIEW_ENDED listener after the view event count test ([#5434](https://github.com/DataDog/browser-sdk/issues/5434)) ([d3560f2](https://github.com/DataDog/browser-sdk/commit/d3560f25f01827508573cd9b68ebfb379cda6b08))
* **rum:** Run the worker code on the page in the startRecording tests ([#5471](https://github.com/DataDog/browser-sdk/issues/5471)) ([61e2db7](https://github.com/DataDog/browser-sdk/commit/61e2db758f0b77896b23b5ac3011f60e07a2fe28))
* **scripts:** Compare the chunk copies with their size on the base commit ([#5461](https://github.com/DataDog/browser-sdk/issues/5461)) ([01b7dbd](https://github.com/DataDog/browser-sdk/commit/01b7dbdb9a0b8498d114ea254029ac919b51c3c3))
* **scripts:** Remove the Jasmine to Vitest codemod ([#5303](https://github.com/DataDog/browser-sdk/issues/5303)) ([9fa896f](https://github.com/DataDog/browser-sdk/commit/9fa896fc276e8b6faa2537e0b2b3eaf4754645fe))
* **scripts:** Remove the legacy release scripts ([#5435](https://github.com/DataDog/browser-sdk/issues/5435)) ([a327813](https://github.com/DataDog/browser-sdk/commit/a327813c5d2a3ff0e99f0eef2ff26401776437b4))
* **scripts:** Report the Salesforce and Shopify chunks only when they differ from the RUM chunks ([#5422](https://github.com/DataDog/browser-sdk/issues/5422)) ([18943f8](https://github.com/DataDog/browser-sdk/commit/18943f8232c1842d7c9bbf1160dbe3185b4f4e0c))
* **test:** Turn off the Vitest trace view on BrowserStack ([#5443](https://github.com/DataDog/browser-sdk/issues/5443)) ([ca90e1f](https://github.com/DataDog/browser-sdk/commit/ca90e1f4518e29db516c5e00abd7d5b778f81f7d))

## [7.22.0](https://github.com/DataDog/browser-sdk/compare/v7.21.0...v7.22.0) (2026-12-14)


### Features

* **rum:** Remove experimental flag from setViewLoadingTime ([#5410](https://github.com/DataDog/browser-sdk/issues/5410)) ([2405501](https://github.com/DataDog/browser-sdk/commit/240550160707698cfea03f1535f8452abdc91d4a))
* **shopify:** Share the storefront session in the app pixel ([#5328](https://github.com/DataDog/browser-sdk/issues/5328)) ([65443b0](https://github.com/DataDog/browser-sdk/commit/65443b0520debec445ced3656601ea4651dff2d5))


### Performance Improvements

* **worker:** Replace inlined pako with fflate ([#5413](https://github.com/DataDog/browser-sdk/issues/5413)) ([a8f1404](https://github.com/DataDog/browser-sdk/commit/a8f14042e419dabacb288f738c373831a93129eb))


### Documentation

* **rum:** add early collection bundle to the CDN bundles table ([#5402](https://github.com/DataDog/browser-sdk/issues/5402)) ([cc9d2a4](https://github.com/DataDog/browser-sdk/commit/cc9d2a40eeff89f9cf3cd4398b227bfd3e24cabf))


### Internal Changes

* **deps:** update all non-major dependencies ([#5384](https://github.com/DataDog/browser-sdk/issues/5384)) ([7f6809c](https://github.com/DataDog/browser-sdk/commit/7f6809c13a5ff19fa0b063552a3546f3cd1b2d6c))
* **deps:** update dependency puppeteer to v26 ([#5414](https://github.com/DataDog/browser-sdk/issues/5414)) ([d13259a](https://github.com/DataDog/browser-sdk/commit/d13259a6539e403747c3ed6b832a0c992ffe9bcf))
* **logs:** Split the event collection out of startLogs ([#5320](https://github.com/DataDog/browser-sdk/issues/5320)) ([ab515c4](https://github.com/DataDog/browser-sdk/commit/ab515c40ed6152960d0ab0546429e51e6fbd2ac1))
* **release:** Replace the npm token script with a trusted publisher setup ([#5399](https://github.com/DataDog/browser-sdk/issues/5399)) ([b685515](https://github.com/DataDog/browser-sdk/commit/b6855156f639346e331015942ba737b44270574d))
* **scripts:** Move the fetch helpers out of executionUtils ([#5398](https://github.com/DataDog/browser-sdk/issues/5398)) ([7991f83](https://github.com/DataDog/browser-sdk/commit/7991f8354d78c5d0210ecc30967aba56b2e18da8))
* **scripts:** Report unit and e2e tests to Datadog with dd-trace ([#5411](https://github.com/DataDog/browser-sdk/issues/5411)) ([62b6c58](https://github.com/DataDog/browser-sdk/commit/62b6c58f3b06616ae50792d7f1eccfa65f8be442))
* **test:** Remove the Jasmine compatibility shim and dependencies ([#5302](https://github.com/DataDog/browser-sdk/issues/5302)) ([72d728b](https://github.com/DataDog/browser-sdk/commit/72d728b6d42a4cfc0fa1dee4a752ef2836ecf0ff))

## [7.21.0](https://github.com/DataDog/browser-sdk/compare/v7.20.0...v7.21.0) (2026-12-11)


### Features

* **debugger:** Support the build plugin's compact hook calls and hashed function IDs ([#5363](https://github.com/DataDog/browser-sdk/issues/5363)) ([90f1639](https://github.com/DataDog/browser-sdk/commit/90f16399597a6ec4e9b36c6f1a5cf396c426d4ba))


### Internal Changes

* **ci:** Track deployments in CD Visibility and DORA Metrics ([#5332](https://github.com/DataDog/browser-sdk/issues/5332)) ([2146357](https://github.com/DataDog/browser-sdk/commit/21463571a353c4b870aade6c4dcb71bbb1356df3))
* **e2e:** Remove init options set to their default value ([#5401](https://github.com/DataDog/browser-sdk/issues/5401)) ([975aecd](https://github.com/DataDog/browser-sdk/commit/975aecd7de574649cfef25dd17d53dfc08084d8c))
* **release:** Publish npm packages with OIDC trusted publishing ([#5275](https://github.com/DataDog/browser-sdk/issues/5275)) ([ab24ee5](https://github.com/DataDog/browser-sdk/commit/ab24ee54dfb9178366c5bec07ae3c810b4e4c5b3))
* **release:** Start the automatic deploy when a release pull request is merged ([#5391](https://github.com/DataDog/browser-sdk/issues/5391)) ([d38ca80](https://github.com/DataDog/browser-sdk/commit/d38ca80858348a58715a7895695da614e069cf96))
* **repo:** Require pull requests to include the Vitest API migration ([#5408](https://github.com/DataDog/browser-sdk/issues/5408)) ([12b3c23](https://github.com/DataDog/browser-sdk/commit/12b3c23045ada5e321b3f1286610e94d41c125a0))
* **scripts:** Reuse API check compiler state ([#5342](https://github.com/DataDog/browser-sdk/issues/5342)) ([4f9d9c8](https://github.com/DataDog/browser-sdk/commit/4f9d9c82d95ae9725d85c6e06275203c59b4c010))
* **test:** Migrate specs and helpers from Jasmine API to Vitest API ([#5300](https://github.com/DataDog/browser-sdk/issues/5300)) ([7459e22](https://github.com/DataDog/browser-sdk/commit/7459e220c03a9d14ce6d590c6857d444577632e3))

## [7.20.0](https://github.com/DataDog/browser-sdk/compare/v7.19.0...v7.20.0) (2026-12-08)


### Features

* **debugger:** Match Live Debugger probes on where.functionId ([#5146](https://github.com/DataDog/browser-sdk/issues/5146)) ([20b7d49](https://github.com/DataDog/browser-sdk/commit/20b7d49e72ac58f37970eaec977f7e68fec48845))
* **debugger:** Require a version in the Live Debugger init() ([#5313](https://github.com/DataDog/browser-sdk/issues/5313)) ([5fc0f0e](https://github.com/DataDog/browser-sdk/commit/5fc0f0ebe5735cf2314436c43426a900a5fb0729))
* **js-core:** Pass the kept values to the BufferedObservable onDrop callback ([0e53514](https://github.com/DataDog/browser-sdk/commit/0e53514e4134b14db39819cb4699b93c09bc47e3))
* **rum,core:** Allow providing the session store to the public API ([#5327](https://github.com/DataDog/browser-sdk/issues/5327)) ([f83f0ed](https://github.com/DataDog/browser-sdk/commit/f83f0ed2a6cb41ff009dc3b7b1921ec02b58baf7))
* **rum:** Attribute automatic click actions with element stacks ([#5098](https://github.com/DataDog/browser-sdk/issues/5098)) ([4a969cc](https://github.com/DataDog/browser-sdk/commit/4a969ccebe35c37e401c96972bb44c364f762ac0))
* **rum:** Start profiling before the SDK is loaded ([#5192](https://github.com/DataDog/browser-sdk/issues/5192)) ([fd5c6a8](https://github.com/DataDog/browser-sdk/commit/fd5c6a80070c643384873cb50059aaba0a977736))


### Bug Fixes

* **angular:** Avoid buffering RUM data on the server during SSR ([#5259](https://github.com/DataDog/browser-sdk/issues/5259)) ([af5fad8](https://github.com/DataDog/browser-sdk/commit/af5fad8139c6b90675f7ad063dcc8e48b138cb3b))
* **react:** Resolve ESM types of TanStack Router in nodenext projects ([#5387](https://github.com/DataDog/browser-sdk/issues/5387)) ([6e968f0](https://github.com/DataDog/browser-sdk/commit/6e968f0ea03f50e82c575067c71aafee953a90b6))
* **replay:** Retry session replay uploads after network errors ([#5334](https://github.com/DataDog/browser-sdk/issues/5334)) ([d88503d](https://github.com/DataDog/browser-sdk/commit/d88503de0884614c41a29f8135d8e0e9edbd88f2))
* **rum:** Drop duration vitals with a negative duration ([#5317](https://github.com/DataDog/browser-sdk/issues/5317)) ([74e8819](https://github.com/DataDog/browser-sdk/commit/74e8819f3c44030eda3ee0ffa8ec244715d6b7a6))
* **rum:** Store a duration of 0 for instant actions in the profiling action history ([#5326](https://github.com/DataDog/browser-sdk/issues/5326)) ([3bbcd2a](https://github.com/DataDog/browser-sdk/commit/3bbcd2a005f556c6c3170c281a1590a4d4ed4fc5))


### Reverts

* **core:** Remove unused expandOrRenew from the session manager ([#5323](https://github.com/DataDog/browser-sdk/issues/5323)) ([014c5e8](https://github.com/DataDog/browser-sdk/commit/014c5e8c95335a1dcbfaf34b4edfd06c085b6d63))


### Internal Changes

* **ci:** Gate the canary deploys on us1 cordons ([#5321](https://github.com/DataDog/browser-sdk/issues/5321)) ([a1e1c56](https://github.com/DataDog/browser-sdk/commit/a1e1c563ceebba19fd517f92637dcefb09f206c2))
* **ci:** switch CLA Assistant to the DataDog contributor-assistant fork (v2.6.2) ([#5386](https://github.com/DataDog/browser-sdk/issues/5386)) ([9daf11b](https://github.com/DataDog/browser-sdk/commit/9daf11bd7591701c08e4bfe2e5a6fc41c48821c8))
* **core:** Remove the session manager init telemetry metric ([#5357](https://github.com/DataDog/browser-sdk/issues/5357)) ([1efc303](https://github.com/DataDog/browser-sdk/commit/1efc30391b0999b15c849bced5a99243016e3cfc))
* **core:** Report the early data types and extend the early data drop telemetry ([0e53514](https://github.com/DataDog/browser-sdk/commit/0e53514e4134b14db39819cb4699b93c09bc47e3))
* **deps:** Group Renovate updates that need a manual review in one PR ([#5319](https://github.com/DataDog/browser-sdk/issues/5319)) ([e55fa6d](https://github.com/DataDog/browser-sdk/commit/e55fa6d024cc803bc8d4905f837e7a77fe87be65))
* **deps:** update all non-major dependencies ([#5351](https://github.com/DataDog/browser-sdk/issues/5351)) ([2b3a726](https://github.com/DataDog/browser-sdk/commit/2b3a726ec78c346facdb14a3d02f459b727177d6))
* **deps:** update dependency eslint-plugin-unicorn to v80 ([#5353](https://github.com/DataDog/browser-sdk/issues/5353)) ([594a6ca](https://github.com/DataDog/browser-sdk/commit/594a6ca18932c6ee55ad54030ea55fece1ee99ac))
* **deps:** update dependency minimatch to v11.0.10 [security] ([#5385](https://github.com/DataDog/browser-sdk/issues/5385)) ([762acf6](https://github.com/DataDog/browser-sdk/commit/762acf60070b61cae169a4f29b080a734a4b0908))
* **nextjs:** Add e2e coverage for Next.js 15.3 ([#5308](https://github.com/DataDog/browser-sdk/issues/5308)) ([281160e](https://github.com/DataDog/browser-sdk/commit/281160ee19c4612c6d82455b70470a3ad3be56af))
* **release:** Add a manual canary hotfix deploy ([#5346](https://github.com/DataDog/browser-sdk/issues/5346)) ([08ea7e7](https://github.com/DataDog/browser-sdk/commit/08ea7e7c6bfcc457159c3f3b618446481af9a9d7))
* **release:** Adopt release-please ([#5263](https://github.com/DataDog/browser-sdk/issues/5263)) ([136ae77](https://github.com/DataDog/browser-sdk/commit/136ae7753e4e74d75ada6fee5c5a93bf7d8d2166))
* **release:** Bump browser-early-collection with the SDK version ([#5344](https://github.com/DataDog/browser-sdk/issues/5344)) ([342bbf8](https://github.com/DataDog/browser-sdk/commit/342bbf80d2a34e861813b5432699e8779fa6f50d))
* **release:** Run the required CI jobs on release pull requests ([#5345](https://github.com/DataDog/browser-sdk/issues/5345)) ([00abfb9](https://github.com/DataDog/browser-sdk/commit/00abfb985aea0e769cb3084a972ac89cfe19bd4f))
* **release:** Skip cordoned CDN datacenters during a release ([#5347](https://github.com/DataDog/browser-sdk/issues/5347)) ([2a78e73](https://github.com/DataDog/browser-sdk/commit/2a78e73fc6403f41d3ec5da677e09ac57a933601))
* **release:** Switch PR titles to Conventional Commits ([#5260](https://github.com/DataDog/browser-sdk/issues/5260)) ([73a407e](https://github.com/DataDog/browser-sdk/commit/73a407ef9c5c8c5dbd76e5f73541092318ec399b))
* **repo:** Add a skill to review expired telemetry ([#5356](https://github.com/DataDog/browser-sdk/issues/5356)) ([1d9ed20](https://github.com/DataDog/browser-sdk/commit/1d9ed202fb31861665aa4ed5769d68ea80cf1ecd))
* **repo:** Allow the Bits Code bot in the CLA check ([#5362](https://github.com/DataDog/browser-sdk/issues/5362)) ([aa40238](https://github.com/DataDog/browser-sdk/commit/aa402386cb16bd6a351f9f794bf9a4d4dd2d0445))
* **repo:** Describe the PR description style for agents ([#5365](https://github.com/DataDog/browser-sdk/issues/5365)) ([af480c3](https://github.com/DataDog/browser-sdk/commit/af480c310a5bb9445a0ed50c797e952ecfb9269c))
* **rum,core:** Give RUM plugins a call queue and session manager ([#5295](https://github.com/DataDog/browser-sdk/issues/5295)) ([97f3302](https://github.com/DataDog/browser-sdk/commit/97f330255cb974e4e05964e06d9cab828ba8fcda))
* **rum,logs:** Extend the preStartRum buffer telemetry and remove the preStartLogs one ([#5358](https://github.com/DataDog/browser-sdk/issues/5358)) ([af0df74](https://github.com/DataDog/browser-sdk/commit/af0df7447d34b458922f673e3d8956d9b42400bf))
* **rum:** Fix flaky datadogRecorder worker cleanup ([#5341](https://github.com/DataDog/browser-sdk/issues/5341)) ([db84e47](https://github.com/DataDog/browser-sdk/commit/db84e479046d8d8274fbe8873bdb2b83785d11d6))
* **rum:** Simplify profiler state transitions ([#5322](https://github.com/DataDog/browser-sdk/issues/5322)) ([03a57a5](https://github.com/DataDog/browser-sdk/commit/03a57a5a176d9255cfe1883ab7c932fd07069ef8))
* **rum:** Simplify profiling state and lifecycle handling ([#5364](https://github.com/DataDog/browser-sdk/issues/5364)) ([c5c09b8](https://github.com/DataDog/browser-sdk/commit/c5c09b85e664bf1e20b1b3fed2ac301e560fe0b0))
* **scripts:** Add replay as a commit scope ([#5335](https://github.com/DataDog/browser-sdk/issues/5335)) ([038d21f](https://github.com/DataDog/browser-sdk/commit/038d21fbffd09a5907500f612b08f3961c2f1fc0))
* **scripts:** Allow the CHANGELOG.md that Yarn always packs ([#5348](https://github.com/DataDog/browser-sdk/issues/5348)) ([bc06843](https://github.com/DataDog/browser-sdk/commit/bc06843a5dc46ec567ff091fd4ec74d82f9bac7e))
* **scripts:** Stop uploading source maps to the telemetry orgs ([#5179](https://github.com/DataDog/browser-sdk/issues/5179)) ([fd4f41d](https://github.com/DataDog/browser-sdk/commit/fd4f41d4b8f7592a1a94f6ce2b30730a7439bc96))
* **test:** Add a Jasmine to Vitest codemod and migration guard ([#5144](https://github.com/DataDog/browser-sdk/issues/5144)) ([6b0a092](https://github.com/DataDog/browser-sdk/commit/6b0a092143bc9b808b6a60b2c247b4d48b493732))

## v7.19.0

**Public Changes:**

- ✨ [RUM-20014] attach trace/span ids to manual resources via internal options ([#5279](https://github.com/DataDog/browser-sdk/pull/5279))
- ✨ [DEBUG-6444] Capture Exception Replay snapshots for RUM errors ([#5196](https://github.com/DataDog/browser-sdk/pull/5196))
- ✨ [DEBUG-6444] Let SDKs add RUM plugins after init with addPlugin() ([#5220](https://github.com/DataDog/browser-sdk/pull/5220))
- ✨ [DEBUG-6504] Run the Live Debugger without 'unsafe-eval' in the page CSP ([#5226](https://github.com/DataDog/browser-sdk/pull/5226))
- ✨ [RUM-17885] Enable Soft Navigation tracking behind the `betaTrackSoftNavigations` option ([#5283](https://github.com/DataDog/browser-sdk/pull/5283))
- 🐛 [RUM-20348] Handle direct onunhandledrejection calls without an event ([#5312](https://github.com/DataDog/browser-sdk/pull/5312))
- 🐛 [RUM-SR] Mask <video poster> under MASK privacy levels ([#5297](https://github.com/DataDog/browser-sdk/pull/5297))
- 🐛 [RUM-19914] Stop retaining Vue views and errors queued before RUM starts ([#5280](https://github.com/DataDog/browser-sdk/pull/5280))
- 📝 Document the WebSocket resource event generated from WebSocket vitals ([#5294](https://github.com/DataDog/browser-sdk/pull/5294))
- ⚗️ Remove the composed_path_selector_attributes experimental flag ([#5231](https://github.com/DataDog/browser-sdk/pull/5231))

**Internal Changes:**

- 👷 [RUM-20309] Derive the Vue Router v4 and Nuxt 3 test app versions from package aliases ([#5305](https://github.com/DataDog/browser-sdk/pull/5305))
- 👷 Update all non-major dependencies ([#5310](https://github.com/DataDog/browser-sdk/pull/5310))
- 👷 Update dependency @playwright/test to v1.65.1 ([#5311](https://github.com/DataDog/browser-sdk/pull/5311))
- 👷 Update vitest monorepo to v5 ([#5290](https://github.com/DataDog/browser-sdk/pull/5290))
- 👷 [RUM-19879] Prepare release-please infrastructure ([#5252](https://github.com/DataDog/browser-sdk/pull/5252))
- 👷 Update all non-major dependencies ([#5284](https://github.com/DataDog/browser-sdk/pull/5284))
- 👷 Group Node.js and Playwright updates in their own Renovate PR ([#5304](https://github.com/DataDog/browser-sdk/pull/5304))
- 👷 [RUM-19777] Run BrowserStack unit tests with Vitest (webdriverio provider) ([#5136](https://github.com/DataDog/browser-sdk/pull/5136))
- 👷 Update dependency next to v16.4.5 [SECURITY] ([#5293](https://github.com/DataDog/browser-sdk/pull/5293))
- 👷 Update dependency nuxt to v4.6.4 [SECURITY] ([#5292](https://github.com/DataDog/browser-sdk/pull/5292))
- ♻️ Guard RUM collection when browser globals are unavailable ([#5140](https://github.com/DataDog/browser-sdk/pull/5140))
- ♻️ [RUM-20021] Isolate profile assembly from profiler orchestration ([#5281](https://github.com/DataDog/browser-sdk/pull/5281))
- ✅ [RUM-16778] Migrate angular-app to Angular 22 and add a pinned Angular 15 copy ([#5306](https://github.com/DataDog/browser-sdk/pull/5306))
- ✅ Use a UUID probe ID in debugger e2e tests ([#5309](https://github.com/DataDog/browser-sdk/pull/5309))
- 🔧 Add writing-tests skill ([#5278](https://github.com/DataDog/browser-sdk/pull/5278))
- 🔥 [RUM-19778] Remove Karma (configuration, dependencies and Karma-only test helpers) ([#5142](https://github.com/DataDog/browser-sdk/pull/5142))
- 🔊 [RUM-18974] Report init context usage in telemetry configuration ([#5277](https://github.com/DataDog/browser-sdk/pull/5277))

## v7.18.0

**Public Changes:**

- 🐛 [RUM-9941] Fix SDK sources of "Cannot read properties of null/undefined" telemetry errors ([#5246](https://github.com/DataDog/browser-sdk/pull/5246))
- 🐛 [PANA-10015] Load the versioned replay sandbox in the developer extension ([#5251](https://github.com/DataDog/browser-sdk/pull/5251))
- 🐛 Stop retaining Angular views and errors queued before RUM starts ([#5237](https://github.com/DataDog/browser-sdk/pull/5237))
- ⚗️ [RUM-19390] Move canvas capture to the canvas worker ([#5209](https://github.com/DataDog/browser-sdk/pull/5209))

**Internal Changes:**

- ✨ Allow to opt out of automatic view metrics ([#5265](https://github.com/DataDog/browser-sdk/pull/5265))
- 👷 Update dependency @vitest/browser to v4.1.10 [SECURITY] ([#5269](https://github.com/DataDog/browser-sdk/pull/5269))
- 👷 Derive react-router test app versions from browser-rum-react ([#5273](https://github.com/DataDog/browser-sdk/pull/5273))
- 👷 Fix stale workflow state persistence ([#5272](https://github.com/DataDog/browser-sdk/pull/5272))
- 👷 Update dependency node-forge to v1.4.3 [SECURITY] ([#5270](https://github.com/DataDog/browser-sdk/pull/5270))
- 👷 [RUM-19432] Block prod deploys when the target datacenter or environment is cordoned ([#5238](https://github.com/DataDog/browser-sdk/pull/5238))
- 👷 [RUM-19776] Run unit tests with Vitest (Jasmine compatibility shim) instead of Karma ([#5135](https://github.com/DataDog/browser-sdk/pull/5135))
- 👷 upload org2 source maps with a root-relative prefix ([#5224](https://github.com/DataDog/browser-sdk/pull/5224))
- 👷 Check release telemetry errors on org2 ([#5177](https://github.com/DataDog/browser-sdk/pull/5177))
- 👷 Update all non-major dependencies ([#5249](https://github.com/DataDog/browser-sdk/pull/5249))
- ♻️ Simplify the profiler by extracting view history ([#5258](https://github.com/DataDog/browser-sdk/pull/5258))
- ♻️ Reorganize RUM utility functions ([#5254](https://github.com/DataDog/browser-sdk/pull/5254))
- ✅ Make deployment assertions independent of chunk order ([#5266](https://github.com/DataDog/browser-sdk/pull/5266))
- ✅ Fix flaky Session Replay worker initialization timeout in unit tests ([#5212](https://github.com/DataDog/browser-sdk/pull/5212))

## v7.17.1

**Public Changes:**

- 🐛 [PANA-9575] Ensure that stylesheets are always assigned the same id ([#5157](https://github.com/DataDog/browser-sdk/pull/5157))
- 🐛 [RUM-19676] Keep a separate retry queue per intake when dual shipping ([#5244](https://github.com/DataDog/browser-sdk/pull/5244))
- 🐛 [RUM-19671] Handle remote configuration body read failures like fetch failures ([#5241](https://github.com/DataDog/browser-sdk/pull/5241))

**Internal Changes:**

- 👷 Apply stale workflow to all issues and PRs ([#5243](https://github.com/DataDog/browser-sdk/pull/5243))

## v7.17.0

**Public Changes:**

- ✨ [DEBUG-6328] Default the Live Debugger service to the build plugin's ([#5148](https://github.com/DataDog/browser-sdk/pull/5148))
- ✨ [RUM-18974] Allow setting user and account at init ([#5176](https://github.com/DataDog/browser-sdk/pull/5176))
- 🐛 Round clocksOrigin timestamp when the time origin is fractional ([#5208](https://github.com/DataDog/browser-sdk/pull/5208))
- 🐛 [RUM-19299] Only instrument the console APIs that are collected ([#5182](https://github.com/DataDog/browser-sdk/pull/5182))
- 🐛 Don't break SDK init when document.cookie is not accessible ([#5178](https://github.com/DataDog/browser-sdk/pull/5178))
- 🐛 [RUM-19391] Send oversized page-exit batches as several beacons ([#5218](https://github.com/DataDog/browser-sdk/pull/5218))
- 🐛 Keep WebSocket constants when the page subclasses WebSocket before RUM loads ([#5170](https://github.com/DataDog/browser-sdk/pull/5170))
- ⚡️ Halve the Live Debugger's capture time for objects with many keys ([#5217](https://github.com/DataDog/browser-sdk/pull/5217))
- ⚗️ [RUM-17885] Use the Soft Navigation API for `route_change` FCP, CLS and INP ([#5167](https://github.com/DataDog/browser-sdk/pull/5167))
- ⚗️ [RUM-19388] Hash and encode canvas captures in the worker ([#5201](https://github.com/DataDog/browser-sdk/pull/5201))
- ⚗️ [RUM-19387] Support running parallel Session Replay workers ([#5200](https://github.com/DataDog/browser-sdk/pull/5200))
- ⚗️ Collect masked click-target attributes in composed_path_selector ([#5073](https://github.com/DataDog/browser-sdk/pull/5073))

**Internal Changes:**

- 👷 Update dependency minimatch to v11 [SECURITY] ([#5223](https://github.com/DataDog/browser-sdk/pull/5223))
- 👷 Update dependency nuxt to v4.6.3 [SECURITY] ([#5222](https://github.com/DataDog/browser-sdk/pull/5222))
- 👷 Update dependency node-forge to v1.4.1 [SECURITY] ([#5221](https://github.com/DataDog/browser-sdk/pull/5221))
- 👷 Update dependency eslint-plugin-unicorn to v79 ([#5216](https://github.com/DataDog/browser-sdk/pull/5216))
- 👷 Update all non-major dependencies ([#5215](https://github.com/DataDog/browser-sdk/pull/5215))
- 👷 Fix handling-dependency-prs skill name and apply review follow-ups ([#5203](https://github.com/DataDog/browser-sdk/pull/5203))
- 👷 Add handling-dependency-prs skill ([#5190](https://github.com/DataDog/browser-sdk/pull/5190))
- 👷 move the pipeline category when closing or reopening a ticket in the triage skill ([#5191](https://github.com/DataDog/browser-sdk/pull/5191))
- 👷 Update dependency @playwright/test to v1.64.1 ([#5151](https://github.com/DataDog/browser-sdk/pull/5151))
- 👷 add triaging-telemetry-errors skill ([#5169](https://github.com/DataDog/browser-sdk/pull/5169))
- 👷 Update all non-major dependencies ([#5152](https://github.com/DataDog/browser-sdk/pull/5152))
- 👷 Bump chrome to 156.0.8078.47-1 ([#5162](https://github.com/DataDog/browser-sdk/pull/5162))
- 👷 Update dependency undici to v8.12.2 [SECURITY] ([#5174](https://github.com/DataDog/browser-sdk/pull/5174))
- 👷 Update dependency next to v16.4.1 [SECURITY] ([#5173](https://github.com/DataDog/browser-sdk/pull/5173))
- 👷 Update dependency nuxt to v4.6.2 [SECURITY] ([#5175](https://github.com/DataDog/browser-sdk/pull/5175))
- ✅ [RUM-19516] Quarantine flaky image resource check in salesforce e2e ([#5236](https://github.com/DataDog/browser-sdk/pull/5236))
- ✅ Ignore Shopify checkout OTLP requests in Shopify e2e console checks ([#5228](https://github.com/DataDog/browser-sdk/pull/5228))
- ✅ [RUM-19391] Make flushEvents fire beforeunload in WebKit ([#5204](https://github.com/DataDog/browser-sdk/pull/5204))
- 🔥 Remove CLAUDE.md stubs and outdated Cursor rules ([#5219](https://github.com/DataDog/browser-sdk/pull/5219))

## v7.16.2

**Public Changes:**

- 🐛 Deduplicate Next.js views across discarded mount renders ([#5111](https://github.com/DataDog/browser-sdk/pull/5111))
- 📝 Hide sessionReplayCanvasRecording from generated docs ([#5187](https://github.com/DataDog/browser-sdk/pull/5187))

**Internal Changes:**

- 👷 Report bundle sizes as a single metric tagged by bundle name ([#5171](https://github.com/DataDog/browser-sdk/pull/5171))
- 👷 Update dependency vite to v8.3.3 [SECURITY] ([#5164](https://github.com/DataDog/browser-sdk/pull/5164))
- 👷 Update dependency eslint-plugin-unicorn to v78 ([#5172](https://github.com/DataDog/browser-sdk/pull/5172))
- 🔊 Report canvas recording in configuration telemetry ([#5168](https://github.com/DataDog/browser-sdk/pull/5168))

## v7.16.1

**Public Changes:**

- 🐛 Avoid adding an undefined argument to fetch calls ([#5159](https://github.com/DataDog/browser-sdk/pull/5159))
- 🐛 [RUMS-6434] Do not mask `<slot>` name attribute in session replay ([#5141](https://github.com/DataDog/browser-sdk/pull/5141))
- ⚡️ Use rest parameters in instrumentMethod and instrumentConstructor ([#5153](https://github.com/DataDog/browser-sdk/pull/5153))
- 📝 Document Browser Live Debugger Preview limitations ([#5145](https://github.com/DataDog/browser-sdk/pull/5145))
- 📝 document all @datadog/js-core exports ([#5115](https://github.com/DataDog/browser-sdk/pull/5115))
- 📝 Document browser Live Debugger requirements ([#5139](https://github.com/DataDog/browser-sdk/pull/5139))

**Internal Changes:**

- 👷 add running-tests and writing-commits-and-prs skills ([#5120](https://github.com/DataDog/browser-sdk/pull/5120))
- ♻️ move generateUUID and throttle to @datadog/js-core/util ([#4843](https://github.com/DataDog/browser-sdk/pull/4843))
- ♻️ move DOM and timer utilities to @datadog/js-core ([#5022](https://github.com/DataDog/browser-sdk/pull/5022))

## v7.16.0

**Public Changes:**

- ⚗️ Collect WebSocket vitals ([#5133](https://github.com/DataDog/browser-sdk/pull/5133))
- ✨ Add a point-in-time RUM action on the first hit of EXIT probes ([#5122](https://github.com/DataDog/browser-sdk/pull/5122))
- ✨ Send the build debug ID on Live Debugger Delivery API polls ([#5114](https://github.com/DataDog/browser-sdk/pull/5114))
- ✨ Start a RUM action on the first hit of each browser probe ([#5107](https://github.com/DataDog/browser-sdk/pull/5107))
- ✨ [MFE] Attribute browser logs using source code context ([#5074](https://github.com/DataDog/browser-sdk/pull/5074))
- ✨ Report WASM debug info type ([#5021](https://github.com/DataDog/browser-sdk/pull/5021))
- 🐛 Hide server-only flags in the developer extension Flags tab ([#5116](https://github.com/DataDog/browser-sdk/pull/5116))

**Internal Changes:**

- ✨ Expose expandOrRenew on the session manager ([#5112](https://github.com/DataDog/browser-sdk/pull/5112))
- 👷 Update all non-major dependencies ([#5126](https://github.com/DataDog/browser-sdk/pull/5126))
- 👷 Update dependency eslint-plugin-jsdoc to v65 ([#5128](https://github.com/DataDog/browser-sdk/pull/5128))
- 👷 Update dependency eslint-plugin-unicorn to v77 ([#5129](https://github.com/DataDog/browser-sdk/pull/5129))
- 👷 Update all non-major dependencies ([#5067](https://github.com/DataDog/browser-sdk/pull/5067))
- 👷 Bump chrome to 155.0.8059.39-1 ([#5118](https://github.com/DataDog/browser-sdk/pull/5118))
- 👷 Add a manual RUM FIT trigger for Browser SDK commits ([#5076](https://github.com/DataDog/browser-sdk/pull/5076))
- 👷 Update dependency @angular/router to v22.2.0 [SECURITY] ([#5106](https://github.com/DataDog/browser-sdk/pull/5106))
- 👷 Update dependency next to v16.3.6 [SECURITY] ([#5105](https://github.com/DataDog/browser-sdk/pull/5105))
- 👷 Update dependency eslint-plugin-unicorn to v76 ([#5068](https://github.com/DataDog/browser-sdk/pull/5068))
- 👷 Bump chrome to 154.0.8037.57-1 ([#5057](https://github.com/DataDog/browser-sdk/pull/5057))
- ♻️ move pure utilities to @datadog/js-core/util ([#4994](https://github.com/DataDog/browser-sdk/pull/4994))
- ✅ Test the snapshot probe location format ([#5110](https://github.com/DataDog/browser-sdk/pull/5110))
- ✅ Add canvas recording E2E coverage and expose configuration docs ([#5113](https://github.com/DataDog/browser-sdk/pull/5113))
- 🔇 Remove Cookie Store API write failure telemetry debug ([#5124](https://github.com/DataDog/browser-sdk/pull/5124))

## v7.15.0

**Public Changes:**

- ✨ enable partial view updates by default for all customers ([#5071](https://github.com/DataDog/browser-sdk/pull/5071))
- ✨ Limit objects in debugger log messages to 5 root-level properties ([#5064](https://github.com/DataDog/browser-sdk/pull/5064))
- ✨ [PANA-9099] Strip query string and fragment from the Meta record URL ([#5060](https://github.com/DataDog/browser-sdk/pull/5060))
- 🐛 Discard the previous event when restarting an event tracker key ([#5061](https://github.com/DataDog/browser-sdk/pull/5061))
- 🐛 Skip sendBeacon for non-HTTP(S) endpoints ([#5062](https://github.com/DataDog/browser-sdk/pull/5062))
- 📝 Document browser Live Debugger CSP prerequisite ([#5065](https://github.com/DataDog/browser-sdk/pull/5065))
- ⚗️ Make canvas masking behavior consistent with image masking ([#5070](https://github.com/DataDog/browser-sdk/pull/5070))
- ⚗️ Track WebGL canvas updates in Session Replay ([#5047](https://github.com/DataDog/browser-sdk/pull/5047))

## v7.14.0

**Public Changes:**

- ✨ Add full Salesforce RUM bundle ([#5036](https://github.com/DataDog/browser-sdk/pull/5036))
- 🐛 Skip instrumentation of read-only properties ([#5049](https://github.com/DataDog/browser-sdk/pull/5049))
- 🐛 Start RUM and Logs synchronously when the event bridge is present ([#5048](https://github.com/DataDog/browser-sdk/pull/5048))
- 🐛 Pair debugger probe exits with their invocations ([#5046](https://github.com/DataDog/browser-sdk/pull/5046))
- 🐛 Exclude local server IP from Firefox E2E proxy ([#5044](https://github.com/DataDog/browser-sdk/pull/5044))
- 🐛 Prefer anchor and role="link" text over ancestor ARIA labels for RUM action names ([#5013](https://github.com/DataDog/browser-sdk/pull/5013))
- ⚗️ Add canvas resource upload transport [4/n] ([#5020](https://github.com/DataDog/browser-sdk/pull/5020))
- ⚗️ Replace canvas recording knobs with quality presets, dedupe downscaling for hashing, and switch to WebP ([#5034](https://github.com/DataDog/browser-sdk/pull/5034))
- ⚗️ Add soft navigation LCP tracking for route_change views ([#4966](https://github.com/DataDog/browser-sdk/pull/4966))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#5052](https://github.com/DataDog/browser-sdk/pull/5052))
- 👷 Pass repository owner to DevFlow ([#5050](https://github.com/DataDog/browser-sdk/pull/5050))
- 👷 Update markdown-confluence/publish-action action to v7 ([#5051](https://github.com/DataDog/browser-sdk/pull/5051))
- 👷 Update dependency @playwright/test to v1.63.0 ([#5039](https://github.com/DataDog/browser-sdk/pull/5039))
- 👷 Bump chrome to 153.0.8010.36-1 ([#5026](https://github.com/DataDog/browser-sdk/pull/5026))
- 👷 Update dependency eslint-plugin-unicorn to v74 ([#5018](https://github.com/DataDog/browser-sdk/pull/5018))
- 👷 Update all non-major dependencies ([#4998](https://github.com/DataDog/browser-sdk/pull/4998))
- 👷 Update dependency next to v16.3.3 [SECURITY] ([#5031](https://github.com/DataDog/browser-sdk/pull/5031))
- ✅ Fix Firefox flakiness in the overlapping async debugger E2E test ([#5054](https://github.com/DataDog/browser-sdk/pull/5054))
- ✅ Fix soft-navigation view metric tests ([#5041](https://github.com/DataDog/browser-sdk/pull/5041))
- ✅ Stabilize base plugin error E2E tests in WebKit ([#5038](https://github.com/DataDog/browser-sdk/pull/5038))
- ✅ Stabilize Nuxt error E2E tests in WebKit ([#5037](https://github.com/DataDog/browser-sdk/pull/5037))
- 🔧 Use the v2 OAuth token endpoint in the developer extension ([#5043](https://github.com/DataDog/browser-sdk/pull/5043))
- 🔊 Add config_id to remote configuration telemetry ([#5056](https://github.com/DataDog/browser-sdk/pull/5056))
- 🔊 Swallow InvalidStateError when the session cookie lock races with document teardown ([#5033](https://github.com/DataDog/browser-sdk/pull/5033))

## v7.13.0

**Public Changes:**

- ✨ [RUM-16985] Capture wasm module build_ids and enrich error events ([#4920](https://github.com/DataDog/browser-sdk/pull/4920))
- ✨ Attach debug IDs to debugger snapshots ([#5028](https://github.com/DataDog/browser-sdk/pull/5028))
- ✨ [RUM-18194] default RUM service to the applicationId ([#4979](https://github.com/DataDog/browser-sdk/pull/4979))
- ✨ Add per-element frustration signal opt-outs ([#5005](https://github.com/DataDog/browser-sdk/pull/5005))
- 🐛 Keep inlining link stylesheets after a client-side navigation ([#5019](https://github.com/DataDog/browser-sdk/pull/5019))
- 🐛 Send partial snapshots after debugger capture timeout ([#4734](https://github.com/DataDog/browser-sdk/pull/4734))
- 📝 [Shopify] Update README to point to public docs instead of inline setup snippet ([#5011](https://github.com/DataDog/browser-sdk/pull/5011))
- ⚗️ Add Canvas image capture [3/n] ([#4980](https://github.com/DataDog/browser-sdk/pull/4980))

**Internal Changes:**

- 👷 Rename StringResourceId to StringRoleResourceId ([#5023](https://github.com/DataDog/browser-sdk/pull/5023))
- 👷 Sync rum-events-format schemas for session replay image content ([#5017](https://github.com/DataDog/browser-sdk/pull/5017))
- 👷 Use workspace:* protocol for internal monorepo dependencies ([#5016](https://github.com/DataDog/browser-sdk/pull/5016))
- 👷 [Shopify] Add Slack notification on e2e-shopify-scheduled failure ([#5012](https://github.com/DataDog/browser-sdk/pull/5012))
- ♻️ introduce Logs plugin API and assemble hook enrichment ([#5014](https://github.com/DataDog/browser-sdk/pull/5014))
- ♻️ Merge message context into raw logs event at collection time ([#5009](https://github.com/DataDog/browser-sdk/pull/5009))
- ♻️ Move global monitor functions to js-core ([#4986](https://github.com/DataDog/browser-sdk/pull/4986))
- ✅ Stabilize base plugin error E2E tests in WebKit ([#5038](https://github.com/DataDog/browser-sdk/pull/5038))
- ✅ Stabilize Nuxt error E2E tests in WebKit ([#5037](https://github.com/DataDog/browser-sdk/pull/5037))
- 🔊 Report remote configuration sync metadata on configuration telemetry ([#5001](https://github.com/DataDog/browser-sdk/pull/5001))

## v7.12.0

**Public Changes:**

- 🐛 [Shopify] Defer plugin init until a checkout page view, fixing double session IDs ([#4981](https://github.com/DataDog/browser-sdk/pull/4981))

## v7.11.0

**Public Changes:**

- ✨ enable partial view updates by default for CDN users without a proxy ([#5000](https://github.com/DataDog/browser-sdk/pull/5000))
- 🐛 [PANA-8819] Don't send segments with sendBeacon unless the page is really exiting ([#4990](https://github.com/DataDog/browser-sdk/pull/4990))
- 📝 Remove beta note from Vue, Angular and Nuxt readme's ([#4996](https://github.com/DataDog/browser-sdk/pull/4996))

**Internal Changes:**

- 👷 skip telemetry error checks when no datacenter has credentials ([#4997](https://github.com/DataDog/browser-sdk/pull/4997))

## v7.10.0

**Public Changes:**

- ✨ [PANA-8797] Allow session replay to clear its string table ([#4988](https://github.com/DataDog/browser-sdk/pull/4988))
- ✨ [PANA-8578] Assign roles to strings in session replay recordings ([#4983](https://github.com/DataDog/browser-sdk/pull/4983))
- ✨ [RUM-18253] attach debug_ids to logs events ([#4982](https://github.com/DataDog/browser-sdk/pull/4982))
- ✨ Feature Flags tab — all Datadog sites, with overrides scoped per site ([#4965](https://github.com/DataDog/browser-sdk/pull/4965))
- 🐛 Sanitize and validate name in startView/setViewName ([#4969](https://github.com/DataDog/browser-sdk/pull/4969))
- 🐛 Resolve document-relative URLs against document.baseURI in normalizeUrl ([#4943](https://github.com/DataDog/browser-sdk/pull/4943))
- 🐛 use global URL constructor and fall back to pristine iframe only when needed ([#4967](https://github.com/DataDog/browser-sdk/pull/4967))
- ⚗️ Add canvas change detection for Session Replay ([#4949](https://github.com/DataDog/browser-sdk/pull/4949))

**Internal Changes:**

- 👷 [PANA-8797] Bump rum-events-format and regenerate schema types ([#4987](https://github.com/DataDog/browser-sdk/pull/4987))
- 👷 Bump chrome to 152.0.7977.64-1 ([#4985](https://github.com/DataDog/browser-sdk/pull/4985))
- 👷 Update all non-major dependencies ([#4971](https://github.com/DataDog/browser-sdk/pull/4971))
- 👷 [PANA-8578] Update schema to support session replay string roles ([#4968](https://github.com/DataDog/browser-sdk/pull/4968))
- 👷 Update dependency eslint-plugin-unicorn to v73 ([#4954](https://github.com/DataDog/browser-sdk/pull/4954))
- 👷 Build test apps outside Git repositories ([#4962](https://github.com/DataDog/browser-sdk/pull/4962))
- 👷 fix staging CI scripts git pull failing with no tracking info ([#4975](https://github.com/DataDog/browser-sdk/pull/4975))
- 👷 fix staging-reset git pull failing with no tracking info ([#4973](https://github.com/DataDog/browser-sdk/pull/4973))
- ♻️ [PANA-8578] Record form input using change operations ([#4977](https://github.com/DataDog/browser-sdk/pull/4977))
- ✅ Add Salesforce Experience Cloud Head Markup E2E ([#4945](https://github.com/DataDog/browser-sdk/pull/4945))
- ✅ [RUM-17233] Add Shopify checkout views and actions e2e test ([#4941](https://github.com/DataDog/browser-sdk/pull/4941))
- 🚨 Prevent re-exporting values from @datadog/js-core ([#4970](https://github.com/DataDog/browser-sdk/pull/4970))

## v7.9.0

**Public Changes:**

- ✨ [FFL-2857] Feature Flags tab — team filtering + token revocation (stacked PR 4 of 4) ([#4932](https://github.com/DataDog/browser-sdk/pull/4932))
- ✨ add @datadog/js-core/sample sub-path with performDraw ([#4844](https://github.com/DataDog/browser-sdk/pull/4844))
- ✨ Add plugin router version telemetry ([#4928](https://github.com/DataDog/browser-sdk/pull/4928))
- ✨ [FFL-2596] Feature Flags tab — overrides (stacked PR 3 of 4) ([#4912](https://github.com/DataDog/browser-sdk/pull/4912))
- ✨ [RUM-17934] support arbitrary custom url protocols in stack trace parsing ([#4930](https://github.com/DataDog/browser-sdk/pull/4930))
- 🐛 Fix Shopify Custom Pixel actions being marked as background events, flatten ui_extension_errored context ([#4946](https://github.com/DataDog/browser-sdk/pull/4946))
- 🐛 Report CDN bundles as CDN SDK setup ([#4934](https://github.com/DataDog/browser-sdk/pull/4934))
- 📝 Fix propagateTraceBaggage TSDoc @defaultValue (false → true) ([#4933](https://github.com/DataDog/browser-sdk/pull/4933))
- ⚗️ Add canvas recording init configuration ([#4947](https://github.com/DataDog/browser-sdk/pull/4947))

**Internal Changes:**

- 👷 Update dependency eslint-plugin-jsdoc to v64 ([#4953](https://github.com/DataDog/browser-sdk/pull/4953))
- 👷 Update all non-major dependencies ([#4952](https://github.com/DataDog/browser-sdk/pull/4952))
- 👷 Update all non-major dependencies ([#4935](https://github.com/DataDog/browser-sdk/pull/4935))
- 👷 Update actions/stale action to v11 ([#4937](https://github.com/DataDog/browser-sdk/pull/4937))
- 👷 Update dependency @playwright/test to v1.62.1 ([#4936](https://github.com/DataDog/browser-sdk/pull/4936))

## v7.8.0

**Public Changes:**

- ✨ Use optional MatchHeader name to account for default headers ([#4825](https://github.com/DataDog/browser-sdk/pull/4825))
- ✨ [FFL-2858] Feature Flags tab — catalog browsing (stacked PR 2 of 3) ([#4916](https://github.com/DataDog/browser-sdk/pull/4916))
- ✨ [FFL-2597] Feature Flags tab — OAuth sign-in (stacked PR 1 of 3) ([#4913](https://github.com/DataDog/browser-sdk/pull/4913))
- 🐛 Align session-ended WebSocket teardown with the latest view's end clocks ([#4911](https://github.com/DataDog/browser-sdk/pull/4911))

**Internal Changes:**

- 👷 Bump chrome to 151.0.7922.71-1 ([#4923](https://github.com/DataDog/browser-sdk/pull/4923))
- 👷 Update all non-major dependencies ([#4894](https://github.com/DataDog/browser-sdk/pull/4894))
- 👷 Update dependency react-router to v8.3.0 [SECURITY] ([#4917](https://github.com/DataDog/browser-sdk/pull/4917))
- 👷 Update dependency eslint-plugin-unicorn to v72 ([#4915](https://github.com/DataDog/browser-sdk/pull/4915))
- 👷 Update actions/setup-node action to v7 ([#4914](https://github.com/DataDog/browser-sdk/pull/4914))
- 👷 Update dependency next to v16.2.11 [SECURITY] ([#4909](https://github.com/DataDog/browser-sdk/pull/4909))
- ✅ Add Experience Cloud E2E tests ([#4925](https://github.com/DataDog/browser-sdk/pull/4925))

## v7.7.0

**Public Changes:**

- ✨ Add a version-agnostic React Router entry point ([#4918](https://github.com/DataDog/browser-sdk/pull/4918))
- ✨ Shopify Integration - implement dedicated bundle ([#4878](https://github.com/DataDog/browser-sdk/pull/4878))
- ✨ Add a version-agnostic Vue Router entry point ([#4910](https://github.com/DataDog/browser-sdk/pull/4910))
- ✨ Enable WebSocket resource tracking behind a beta option ([#4882](https://github.com/DataDog/browser-sdk/pull/4882))
- 📝 [Salesforce Docs] Align with Tile docs ([#4904](https://github.com/DataDog/browser-sdk/pull/4904))

**Internal Changes:**

- ♻️ [js-core] Schema-driven configuration validation across browser-core, browser-logs, and browser-rum-core ([#4798](https://github.com/DataDog/browser-sdk/pull/4798))
- 🔧 Make Salesforce test apps use rum-salesforce bundle. ([#4893](https://github.com/DataDog/browser-sdk/pull/4893))
- 🔊 Add SDK_NAME to telemetry ([#4888](https://github.com/DataDog/browser-sdk/pull/4888))

## v7.6.1

**Public Changes:**

- ✨ [RUM-17395] Add debug_ids to profiler wall-time trace for sourcemap unminification ([#4897](https://github.com/DataDog/browser-sdk/pull/4897))
- 🐛 [rum-nuxt] Fix Nuxt post-hydration error handling ([#4899](https://github.com/DataDog/browser-sdk/pull/4899))
- 🐛 Avoid BigInt exponentiation in sampling ([#4883](https://github.com/DataDog/browser-sdk/pull/4883))
- 📝 Add salesforce readme ([#4900](https://github.com/DataDog/browser-sdk/pull/4900))

**Internal Changes:**

- 👷 sign chrome-bump commits with commit-headless ([#4838](https://github.com/DataDog/browser-sdk/pull/4838))
- ♻️ Add explicit delete method to CookieAccess ([#4887](https://github.com/DataDog/browser-sdk/pull/4887))

## v7.6.0

**Public Changes:**

- ✨ Add salesforce bundle entrypoint ([#4879](https://github.com/DataDog/browser-sdk/pull/4879))
- ✨ Extend remote configuration supported parameters ([#4877](https://github.com/DataDog/browser-sdk/pull/4877))
- ✨ Add CDN default headers ([#4857](https://github.com/DataDog/browser-sdk/pull/4857))
- 🐛 Update session replay sandbox URL and cookie name in developer extension ([#4886](https://github.com/DataDog/browser-sdk/pull/4886))
- 🐛 Keep primitive values unchanged during sanitization ([#4881](https://github.com/DataDog/browser-sdk/pull/4881))
- 🐛 Add react-router-v8 to tsconfig ([#4880](https://github.com/DataDog/browser-sdk/pull/4880))
- 🐛 Use unknown type for addReactError error parameter ([#4863](https://github.com/DataDog/browser-sdk/pull/4863))
- 🐛 fix bundle size increase threshold never triggering ([#4852](https://github.com/DataDog/browser-sdk/pull/4852))
- ⚗️ Collect WebSocket resource events ([#4718](https://github.com/DataDog/browser-sdk/pull/4718))

**Internal Changes:**

- 👷 Update dependency pako to v3 ([#4869](https://github.com/DataDog/browser-sdk/pull/4869))
- 👷 Update all non-major dependencies ([#4868](https://github.com/DataDog/browser-sdk/pull/4868))
- 👷 Update react-router monorepo (major) ([#4846](https://github.com/DataDog/browser-sdk/pull/4846))
- 👷 Upgrade Yarn to 4.17.1 ([#4864](https://github.com/DataDog/browser-sdk/pull/4864))
- 👷 Lock file maintenance ([#4850](https://github.com/DataDog/browser-sdk/pull/4850))
- 👷 Update dependency @playwright/test to v1.61.1 ([#4847](https://github.com/DataDog/browser-sdk/pull/4847))
- 👷 Update all non-major dependencies ([#4848](https://github.com/DataDog/browser-sdk/pull/4848))
- ♻️ [RUM-16925] switch debug_ids to recommended URL/Debug-ID array format ([#4862](https://github.com/DataDog/browser-sdk/pull/4862))
- ✅ Skip Salesforce LWC tests ([#4860](https://github.com/DataDog/browser-sdk/pull/4860))
- 🔧 Add Salesforce Experience Cloud testing app ([#4872](https://github.com/DataDog/browser-sdk/pull/4872))
- 🔧 Use session cookies for Salesforce LWC E2E tests ([#4870](https://github.com/DataDog/browser-sdk/pull/4870))
- 🔧 Add react V7 to git ignored test applications ([#4873](https://github.com/DataDog/browser-sdk/pull/4873))

## v7.5.0

**Public Changes:**

- ✨ [RUM-16925] attach debug IDs from DD_SOURCE_CODE_CONTEXT to error and long task events ([#4812](https://github.com/DataDog/browser-sdk/pull/4812))
- ✨ Add betaEnableViewUpdates config option ([#4833](https://github.com/DataDog/browser-sdk/pull/4833))
- ✨ add support for `remote_configuration_id` in view events ([#4835](https://github.com/DataDog/browser-sdk/pull/4835))
- 🐛 fix logs not being sent long after session expiration ([#4839](https://github.com/DataDog/browser-sdk/pull/4839))
- ⚗️ Partial view updates — batch optimizations ([#4807](https://github.com/DataDog/browser-sdk/pull/4807))

**Internal Changes:**

- 🐛 fix empty private regions deployment step ([#4823](https://github.com/DataDog/browser-sdk/pull/4823))
- 📝 update AGENTS.md monorepo structure to reflect current packages ([#4826](https://github.com/DataDog/browser-sdk/pull/4826))
- 👷 Bump chrome to 150.0.7871.46-1 ([#4836](https://github.com/DataDog/browser-sdk/pull/4836))
- 👷 Update all non-major dependencies ([#4827](https://github.com/DataDog/browser-sdk/pull/4827))
- 👷 Update dependency @playwright/test to v1.61.0 ([#4828](https://github.com/DataDog/browser-sdk/pull/4828))
- 👷 Update dependency chrome-webstore-upload to v6 ([#4831](https://github.com/DataDog/browser-sdk/pull/4831))
- 👷 Make json-schemas sync reliable: authenticate API requests and format output deterministically ([#4832](https://github.com/DataDog/browser-sdk/pull/4832))
- 👷 Update dependency @types/node to v26 ([#4830](https://github.com/DataDog/browser-sdk/pull/4830))
- 👷 Update actions/checkout action to v7 ([#4829](https://github.com/DataDog/browser-sdk/pull/4829))
- ♻️ move `endpointBuilder` and its dependencies to `@datadog/js-core` ([#4824](https://github.com/DataDog/browser-sdk/pull/4824))
- ♻️ clean up `createBatch` API before migrating to js-core ([#4802](https://github.com/DataDog/browser-sdk/pull/4802))
- ✅ Add Salesforce E2E tests ([#4761](https://github.com/DataDog/browser-sdk/pull/4761))
- ✅ Add Salesforce LWC Test Application. ([#4757](https://github.com/DataDog/browser-sdk/pull/4757))
- 🔧 Dissociate pinned e2e setup ([#4811](https://github.com/DataDog/browser-sdk/pull/4811))
- 🔥 Remove upgrade SDK migration skills (moved to datadog-labs) ([#4834](https://github.com/DataDog/browser-sdk/pull/4834))
- 🔇 postpone/cleanup cookie and telemetry monitor-until dates ([#4840](https://github.com/DataDog/browser-sdk/pull/4840))

## v7.4.0

**Public Changes:**

- ✨Rename feature operation APIs to operation ([#4810](https://github.com/DataDog/browser-sdk/pull/4810))
- ✨[RUM-16632] add profiling bridge mode support ([#4747](https://github.com/DataDog/browser-sdk/pull/4747))
- 🐛 [VULN-81506] fix prototype pollution via mergeInto and tryJsonParse ([#4820](https://github.com/DataDog/browser-sdk/pull/4820))
- 🐛 Fix flaky stylesheet rules test ([#4803](https://github.com/DataDog/browser-sdk/pull/4803))
- 🐛 [Profiler] Fix empty session ID & quota check on renew ([#4766](https://github.com/DataDog/browser-sdk/pull/4766))
- 🐛 Tolerate an invalid view URL in the developer extension ([#4773](https://github.com/DataDog/browser-sdk/pull/4773))
- 📝 add deterministic sampling warning to v7.0.0 release notes ([#4805](https://github.com/DataDog/browser-sdk/pull/4805))
- 📝 use typedoc for js-core ([#4801](https://github.com/DataDog/browser-sdk/pull/4801))

**Internal Changes:**

- 👷 Update Node.js to v25 ([#4818](https://github.com/DataDog/browser-sdk/pull/4818))
- 👷 Update Puppeteer to v25 ([#4819](https://github.com/DataDog/browser-sdk/pull/4819))
- 👷 Update dependency babel-loader to v10 ([#4817](https://github.com/DataDog/browser-sdk/pull/4817))
- 👷 Update all non-major dependencies ([#4816](https://github.com/DataDog/browser-sdk/pull/4816))
- 👷 Update dependency undici to v8.5.0 [SECURITY] ([#4808](https://github.com/DataDog/browser-sdk/pull/4808))
- 👷 Update Angular, Vue compiler-dom, and Vite dependencies ([#4799](https://github.com/DataDog/browser-sdk/pull/4799))
- 👷 Add API surface linting for @datadog/js-core via API Extractor ([#4804](https://github.com/DataDog/browser-sdk/pull/4804))
- 👷 Bump @datadog/js-core to 0.0.3 ([#4800](https://github.com/DataDog/browser-sdk/pull/4800))
- 👷 [RUM-16634] Require WebView wildcard to match at least one character ([#4785](https://github.com/DataDog/browser-sdk/pull/4785))
- 👷 Improve checkTelemetryErrors: exclude deprecated datacenters and add detailed logging ([#4794](https://github.com/DataDog/browser-sdk/pull/4794))
- 👷 migrate module builds from TypeScript compiler API to tsdown ([#4767](https://github.com/DataDog/browser-sdk/pull/4767))
- 👷 Update dependency @angular/common to v22.0.1 [SECURITY] ([#4789](https://github.com/DataDog/browser-sdk/pull/4789))
- 👷 Update dependency @angular/core to v22.0.1 [SECURITY] ([#4786](https://github.com/DataDog/browser-sdk/pull/4786))
- 👷 Allow passing a full commit hash to `json-schemas --update` ([#4784](https://github.com/DataDog/browser-sdk/pull/4784))
- 👷 also pin angular-cli deps on angular-app ([#4783](https://github.com/DataDog/browser-sdk/pull/4783))
- 👷 fix performance benchmark CI and rename e2e setup script ([#4781](https://github.com/DataDog/browser-sdk/pull/4781))
- 👷 Update all non-major dependencies ([#4777](https://github.com/DataDog/browser-sdk/pull/4777))
- 👷 Update dependency @vitejs/plugin-react to v6 ([#4776](https://github.com/DataDog/browser-sdk/pull/4776))
- 👷 Update dependency webpack-cli to v7 ([#4780](https://github.com/DataDog/browser-sdk/pull/4780))
- 👷 Update dependency vite to v8 ([#4778](https://github.com/DataDog/browser-sdk/pull/4778))
- 👷 use rum-events-format as a yarn dependency ([#4772](https://github.com/DataDog/browser-sdk/pull/4772))
- ♻️ move hook and merge utilities from browser-core to @datadog/js-core ([#4797](https://github.com/DataDog/browser-sdk/pull/4797))
- ♻️ Migrate browser-core monitoring/display to @datadog/js-core ([#4758](https://github.com/DataDog/browser-sdk/pull/4758))
- 🔧 set ephemeral:false for staging branches ([#4813](https://github.com/DataDog/browser-sdk/pull/4813))

## v7.3.0

**Public Changes:**

- ✨ Add browser debugger Capture Expressions ([#4731](https://github.com/DataDog/browser-sdk/pull/4731))
- ✨ Add Browser RUM Salesforce support ([#4726](https://github.com/DataDog/browser-sdk/pull/4726))
- ✨ RUM-16635 Add wildcard host pattern matching to WebView event bridge ([#4703](https://github.com/DataDog/browser-sdk/pull/4703))
- ✨ Introduce @datadog/js-core, a runtime-agnostic core package with independent versioning ([#4727](https://github.com/DataDog/browser-sdk/pull/4727))
- ✨ Release feature operation vital APIs publicly ([#4684](https://github.com/DataDog/browser-sdk/pull/4684))
- 🐛 Harden debugger error formatting for hostile values ([#4740](https://github.com/DataDog/browser-sdk/pull/4740))
- 🐛 fix wrong framework name in angular router warning ([#4762](https://github.com/DataDog/browser-sdk/pull/4762))
- 🐛 remove unused getValidTagName ([#4752](https://github.com/DataDog/browser-sdk/pull/4752))
- 🐛 Restore sanitize toJSON hooks after failures ([#4750](https://github.com/DataDog/browser-sdk/pull/4750))
- 🐛 Omit global this from debugger snapshots ([#4732](https://github.com/DataDog/browser-sdk/pull/4732))
- 🐛 stop browser source leaking into Node-only scripts typecheck ([#4729](https://github.com/DataDog/browser-sdk/pull/4729))
- 🐛 Use Debugger SDK prefix for debugger logs ([#4722](https://github.com/DataDog/browser-sdk/pull/4722))
- 🐛 Ignore unsupported debugger probes ([#4723](https://github.com/DataDog/browser-sdk/pull/4723))
- 🐛 Forward initial loader errors to RouterProvider's onError ([#4660](https://github.com/DataDog/browser-sdk/pull/4660))
- 🐛 Preserve in-flight debugger probe entries on removal ([#4688](https://github.com/DataDog/browser-sdk/pull/4688))
- 🐛 [RUM-11848] Guard window/location access for non-browser environments ([#4674](https://github.com/DataDog/browser-sdk/pull/4674))
- 🐛 [PANA-7563] Fix maximum call stack exceeded error when processing mutations ([#4694](https://github.com/DataDog/browser-sdk/pull/4694))
- 🐛 Skip debugger probes with invalid conditions ([#4686](https://github.com/DataDog/browser-sdk/pull/4686))
- 🐛 Report debugger condition evaluation errors ([#4685](https://github.com/DataDog/browser-sdk/pull/4685))
- 📝 add code review guide for agents ([#4706](https://github.com/DataDog/browser-sdk/pull/4706))
- 📝 remove package tags from changelog entries ([#4689](https://github.com/DataDog/browser-sdk/pull/4689))
- ⚗️ Add instrumentConstructor utility ([#4714](https://github.com/DataDog/browser-sdk/pull/4714))
- ⚗️ Partial view updates (experimental) ([#4201](https://github.com/DataDog/browser-sdk/pull/4201))

**Internal Changes:**

- 👷 remove dead puppeteer-core ws resolution ([#4771](https://github.com/DataDog/browser-sdk/pull/4771))
- 👷 Update dependency eslint-plugin-unicorn to v65 ([#4745](https://github.com/DataDog/browser-sdk/pull/4745))
- 👷 Unfreeze canary deployment ([#4765](https://github.com/DataDog/browser-sdk/pull/4765))
- 👷 Update angular monorepo to v22 ([#4725](https://github.com/DataDog/browser-sdk/pull/4725))
- 👷 Lock file maintenance ([#4713](https://github.com/DataDog/browser-sdk/pull/4713))
- 👷 Add 'dependencies' label to bump-chrome-version PRs ([#4710](https://github.com/DataDog/browser-sdk/pull/4710))
- 👷 Update dependency next to v16.2.6 [SECURITY] ([#4552](https://github.com/DataDog/browser-sdk/pull/4552))
- 👷 Update Node.js to v26 ([#4698](https://github.com/DataDog/browser-sdk/pull/4698))
- 👷 Update all non-major dependencies to v7.3.5 ([#4744](https://github.com/DataDog/browser-sdk/pull/4744))
- 👷 Allow bcaudan/json-schema-to-typescript git dependency in Yarn hardened mode ([#4743](https://github.com/DataDog/browser-sdk/pull/4743))
- 👷 Freeze canary deployment by commenting out deploy-prod-canary CI job ([#4742](https://github.com/DataDog/browser-sdk/pull/4742))
- 👷 Update all non-major dependencies ([#4724](https://github.com/DataDog/browser-sdk/pull/4724))
- 👷 Update playwright monorepo to v1.60.0 ([#4719](https://github.com/DataDog/browser-sdk/pull/4719))
- 👷 Update dependency typescript to v6 ([#4700](https://github.com/DataDog/browser-sdk/pull/4700))
- 👷 Update all non-major dependencies ([#4701](https://github.com/DataDog/browser-sdk/pull/4701))
- 👷 Bump chrome to 149.0.7827.53-1 ([#4709](https://github.com/DataDog/browser-sdk/pull/4709))
- 👷 Update dependency @playwright/test to v1.59.1 ([#4502](https://github.com/DataDog/browser-sdk/pull/4502))
- 👷 Add help message when publish fail ([#4690](https://github.com/DataDog/browser-sdk/pull/4690))
- 👷 add CI check for unreplaced **BUILD_ENV** placeholders ([#4693](https://github.com/DataDog/browser-sdk/pull/4693))
- 👷 Update BS Mobile Chrome Device ([#4692](https://github.com/DataDog/browser-sdk/pull/4692))
- 👷 Add debugger bundle to deploy scripts ([#4682](https://github.com/DataDog/browser-sdk/pull/4682))
- 👷 Allow version bump titles in PR ([#4681](https://github.com/DataDog/browser-sdk/pull/4681))
- ♻️ Tighten debugger capture return types ([#4755](https://github.com/DataDog/browser-sdk/pull/4755))
- ♻️ remove `allowUntrustedEvents` from internal configuration ([#4769](https://github.com/DataDog/browser-sdk/pull/4769))
- ♻️ more flexible Hook API ([#4749](https://github.com/DataDog/browser-sdk/pull/4749))
- ♻️ Rename E2E intake server to Datadog HTTP API ([#4737](https://github.com/DataDog/browser-sdk/pull/4737))
- ♻️ Align CODEOWNERS entries ([#4739](https://github.com/DataDog/browser-sdk/pull/4739))
- ♻️ Move time utilities from browser-core to @datadog/js-core ([#4748](https://github.com/DataDog/browser-sdk/pull/4748))
- ♻️ Simplify debugger template evaluation ([#4730](https://github.com/DataDog/browser-sdk/pull/4730))
- ♻️ Make react-router-app the latest version app ([#4728](https://github.com/DataDog/browser-sdk/pull/4728))
- ♻️ rename packages/\* folders with browser- prefix ([#4712](https://github.com/DataDog/browser-sdk/pull/4712))
- ♻️ Rename scripts/performance to scripts/bundle-size and remove deploy step from CI job ([#4707](https://github.com/DataDog/browser-sdk/pull/4707))
- ♻️ build intake endpoints lazily instead of storing them on the configuration ([#4699](https://github.com/DataDog/browser-sdk/pull/4699))
- ♻️ ESLint maintenance ([#4697](https://github.com/DataDog/browser-sdk/pull/4697))
- ♻️ improve `globalObject` definition and usage ([#4695](https://github.com/DataDog/browser-sdk/pull/4695))
- ♻️ unify endpoint URL building with buildEndpointUrl ([#4683](https://github.com/DataDog/browser-sdk/pull/4683))
- ♻️ [PANA-7375] Eliminate unnecessary conditional node serialization ([#4629](https://github.com/DataDog/browser-sdk/pull/4629))
- ♻️ refactor modifiable field paths in rum assembly ([#4687](https://github.com/DataDog/browser-sdk/pull/4687))
- ♻️ Update debugger generated code target to ES2020 ([#4680](https://github.com/DataDog/browser-sdk/pull/4680))
- 🎨 Gate view_update events behind datadogMode in developer extension ([#4622](https://github.com/DataDog/browser-sdk/pull/4622))
- 🎨 [PANA-7353] Clean up naming in recording code ([#4628](https://github.com/DataDog/browser-sdk/pull/4628))
- ✅ Test probe error handling when addProbe fails ([#4754](https://github.com/DataDog/browser-sdk/pull/4754))
- ✅ fail unit tests when unexpected console logs are detected in CI ([#4770](https://github.com/DataDog/browser-sdk/pull/4770))
- ✅ Simplify debugger API spec call sites ([#4741](https://github.com/DataDog/browser-sdk/pull/4741))
- ✅ Add debugger E2E coverage for delivery lifecycle ([#4738](https://github.com/DataDog/browser-sdk/pull/4738))
- ✅ Make tanstack router use basePluginRouterTests ([#4746](https://github.com/DataDog/browser-sdk/pull/4746))
- ✅ Fix React router test state leak ([#4751](https://github.com/DataDog/browser-sdk/pull/4751))
- ✅ Simplify debugger probe test fixtures ([#4736](https://github.com/DataDog/browser-sdk/pull/4736))
- ✅ Add e2e test for Vue Router v5 ([#4711](https://github.com/DataDog/browser-sdk/pull/4711))
- ✅ fix flaky test ([#4708](https://github.com/DataDog/browser-sdk/pull/4708))
- ✅ debugger: complete entry-snapshot capture-decision tests ([#4670](https://github.com/DataDog/browser-sdk/pull/4670))
- 🔧 Add .DS_Store files to .gitignore ([#4721](https://github.com/DataDog/browser-sdk/pull/4721))
- 🔥 remove WeakSet fallback in mergeInto ([#4763](https://github.com/DataDog/browser-sdk/pull/4763))
- 🔥 remove unused types ([#4753](https://github.com/DataDog/browser-sdk/pull/4753))
- 🚨 enable prefer-optional-chain ([#4705](https://github.com/DataDog/browser-sdk/pull/4705))
- 🧹 telemetry maintenance: drop unused instrumentation, bump expirations ([#4702](https://github.com/DataDog/browser-sdk/pull/4702))
- 🔇 Discard expected navigator.locks errors from page teardown ([#4691](https://github.com/DataDog/browser-sdk/pull/4691))

## v7.2.0

**Public Changes:**

- ✨ add `required` option for remote configuration ([#4651](https://github.com/DataDog/browser-sdk/pull/4651))
- ✨ [PROF-13798] ✨ Add subdomain support to ProxyFn for quota check ([#4638](https://github.com/DataDog/browser-sdk/pull/4638))
- ✨[Profiler] Quota check ([#4514](https://github.com/DataDog/browser-sdk/pull/4514))
- ✨ implement remote configuration async loading & caching ([#4606](https://github.com/DataDog/browser-sdk/pull/4606))
- ✨ Add operation's start vital's id to profiles metadata ([#4617](https://github.com/DataDog/browser-sdk/pull/4617))
- ✨ Add `view_update` support to developer extension ([#4319](https://github.com/DataDog/browser-sdk/pull/4319))
- ✨ Remove start stop action and resource experiment flag ([#4677](https://github.com/DataDog/browser-sdk/pull/4677))
- ✨ feat(graphql): extract operationType from the req. body ([#4574](https://github.com/DataDog/browser-sdk/pull/4574))
- 🐛 generalize @-prefix ref desugaring in debugger expressions ([#4671](https://github.com/DataDog/browser-sdk/pull/4671))
- 🐛 await re-grant if consent is revoked during session manager init ([#4605](https://github.com/DataDog/browser-sdk/pull/4605))
- 🐛 ignore symlinked BROWSER_SUPPORT.md in prettier ([#4665](https://github.com/DataDog/browser-sdk/pull/4665))
- 🐛 Add context to session manager error telemetry ([#4621](https://github.com/DataDog/browser-sdk/pull/4621))
- 🐛 honor strictest allowUntrustedEvents policy in XHR observable ([#4611](https://github.com/DataDog/browser-sdk/pull/4611))
- 🐛 improve early request collection reliability in Firefox ([#4573](https://github.com/DataDog/browser-sdk/pull/4573))
- 📝 group subdomain option with Session Replay in docs ([#4632](https://github.com/DataDog/browser-sdk/pull/4632))
- ⚗️ auto-disable Live Debugger after prolonged Delivery API outage ([#4663](https://github.com/DataDog/browser-sdk/pull/4663))
- ⚗️ Default debugger version and embed build identity in snapshots ([#4511](https://github.com/DataDog/browser-sdk/pull/4511))
- ⚗️ Add Live Debugger lifetime event budgets ([#4510](https://github.com/DataDog/browser-sdk/pull/4510))
- ⚗️️️️ Default args and locals params in debugger snapshot hooks ([#4609](https://github.com/DataDog/browser-sdk/pull/4609))
- ⚗️ test(e2e): work around Playwright WebKit click and session bugs ([#4616](https://github.com/DataDog/browser-sdk/pull/4616))
- ⚗️ Switch debugger delivery to public ClientTokenAuth endpoint ([#4480](https://github.com/DataDog/browser-sdk/pull/4480))
- ⚗️ [Live Debugger] Add 10ms snapshot capture timeout circuit breaker ([#4512](https://github.com/DataDog/browser-sdk/pull/4512))
- ⚗️ Make Live Debugger per-second budgets configurable ([#4509](https://github.com/DataDog/browser-sdk/pull/4509))
- ⚗️ Tighten Live Debugger global hook typing ([#4508](https://github.com/DataDog/browser-sdk/pull/4508))
- ⚗️ fix debugger package version for v7
- ⚗️ Add Live Debugger package ([#4449](https://github.com/DataDog/browser-sdk/pull/4449))

**Internal Changes:**

- 👷 Allow version bump titles in PR ([#4681](https://github.com/DataDog/browser-sdk/pull/4681))
- 👷 Split unit-bs CI job per browser ([#4623](https://github.com/DataDog/browser-sdk/pull/4623))
- 👷 Update dependency nuxt to v3.21.6 [SECURITY] ([#4653](https://github.com/DataDog/browser-sdk/pull/4653))
- 👷 run latest firefox and webkit in CI, default local e2e to chromium ([#4618](https://github.com/DataDog/browser-sdk/pull/4618))
- 👷 add CI check enforcing gitmoji PR title convention ([#4619](https://github.com/DataDog/browser-sdk/pull/4619))
- 👷 scope debugger CODEOWNERS to the Node.js debugger team ([#4666](https://github.com/DataDog/browser-sdk/pull/4666))
- 👷 Update dependency @vitejs/plugin-vue to v6 ([#4655](https://github.com/DataDog/browser-sdk/pull/4655))
- 👷 Update dependency vue-router to v5.0.7 ([#4654](https://github.com/DataDog/browser-sdk/pull/4654))
- 👷 Update actions/upload-pages-artifact action to v5 ([#4636](https://github.com/DataDog/browser-sdk/pull/4636))
- 👷 Update all non-major dependencies ([#4635](https://github.com/DataDog/browser-sdk/pull/4635))
- 👷 E2E scope WebKit workaround to macOS only ([#4643](https://github.com/DataDog/browser-sdk/pull/4643))
- 👷 add api-performance-benchmark scheduled job + rename test-performance to bundle-size ([#4633](https://github.com/DataDog/browser-sdk/pull/4633))
- 👷 default local e2e to chromium only ([#4634](https://github.com/DataDog/browser-sdk/pull/4634))
- 👷 disable reviewers-approval mergegate rule ([#4627](https://github.com/DataDog/browser-sdk/pull/4627))
- 👷 support Claude worktree setup ([#4620](https://github.com/DataDog/browser-sdk/pull/4620))
- 👷 bump performance test SDK bundle to v7 ([#4614](https://github.com/DataDog/browser-sdk/pull/4614))
- 👷 Update actions/configure-pages action to v6 ([#4597](https://github.com/DataDog/browser-sdk/pull/4597))
- 👷 allocate 4 CPUs to performance-benchmark job ([#4610](https://github.com/DataDog/browser-sdk/pull/4610))
- 👷 Add pinned Firefox 119 + WebKit 17.4 e2e + Chromium 120 test runner without BrowserStack ([#4612](https://github.com/DataDog/browser-sdk/pull/4612))
- 👷 parallelize test app builds ([#4567](https://github.com/DataDog/browser-sdk/pull/4567))
- 👷 Update actions/deploy-pages action to v5 ([#4598](https://github.com/DataDog/browser-sdk/pull/4598))
- ♻️ Update debugger generated code target to ES2020 ([#4680](https://github.com/DataDog/browser-sdk/pull/4680))
- ♻️ [Profiler] Remove sample-count threshold from profiler discard logic ([#4566](https://github.com/DataDog/browser-sdk/pull/4566))
- ✅ remove unit test noise ([#4673](https://github.com/DataDog/browser-sdk/pull/4673))
- ✅ fix flaky cookieAccess tests in slow CI ([#4613](https://github.com/DataDog/browser-sdk/pull/4613))
- ✅ delay /empty.css response to fix WebKit early-timings flake ([#4631](https://github.com/DataDog/browser-sdk/pull/4631))
- 🔧 handle missing packages when renewing the npm token ([#4411](https://github.com/DataDog/browser-sdk/pull/4411))
- 🧹 [Profiler] Remove dead page.route() quota mock from E2E profiling scenario ([#4656](https://github.com/DataDog/browser-sdk/pull/4656))
- 🔊 Send source-code-context telemetry usage ([#4675](https://github.com/DataDog/browser-sdk/pull/4675))
- 🔊 enrich session lock error telemetry with operation and lifecycle context ([#4668](https://github.com/DataDog/browser-sdk/pull/4668))
- 🔊 Add more session error context telemetry ([#4641](https://github.com/DataDog/browser-sdk/pull/4641))

## v7.1.0

**Public Changes:**

- ✨ [RUM-16070] GA trackResourceHeaders ([#4542](https://github.com/DataDog/browser-sdk/pull/4542))
- 🐛 make sure we don't postpone batch indefinitely when upserting a view ([#4583](https://github.com/DataDog/browser-sdk/pull/4583))
- 🐛 align trace sampling fallback with non-bridge path
- 🐛 tolerate Cypress.env throwing under allowCypressEnv: false ([#4550](https://github.com/DataDog/browser-sdk/pull/4550))
- 🐛 [Browser Profiler] use profiling start time to look up session id ([#4545](https://github.com/DataDog/browser-sdk/pull/4545))
- 📝 export public API option types for typedoc ([#4575](https://github.com/DataDog/browser-sdk/pull/4575))
- 📝 Add DO NOT MODIFY IT BY HAND comment to CHANGELOG.md ([#4526](https://github.com/DataDog/browser-sdk/pull/4526))
- 📝 update CDN URLs to v7 and clear NEXT_MAJOR_BRANCH ([#4551](https://github.com/DataDog/browser-sdk/pull/4551))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#4596](https://github.com/DataDog/browser-sdk/pull/4596))
- 👷 Auto-cancel interruptible jobs on new commits ([#4571](https://github.com/DataDog/browser-sdk/pull/4571))
- 👷 Update all non-major dependencies ([#4501](https://github.com/DataDog/browser-sdk/pull/4501))
- 👷 Renovate: pin angular-app to its current Angular version ([#4565](https://github.com/DataDog/browser-sdk/pull/4565))
- 👷 check @datadog/browser-\* in test app devDependencies ([#4564](https://github.com/DataDog/browser-sdk/pull/4564))
- 👷 add dd-octo-sts[bot] to CLA allowlist ([#4562](https://github.com/DataDog/browser-sdk/pull/4562))
- 👷 Bump chrome to 148.0.7778.96-1 ([#4559](https://github.com/DataDog/browser-sdk/pull/4559))
- 👷 Lock file maintenance ([#4504](https://github.com/DataDog/browser-sdk/pull/4504))
- 👷 Update dependency typescript to v6 ([#4553](https://github.com/DataDog/browser-sdk/pull/4553))
- 👷 Update dependency next to v16.1.7 [SECURITY] ([#4375](https://github.com/DataDog/browser-sdk/pull/4375))
- 👷 [PANA-7214] Use only new serialization code in mutation tracker tests ([#4538](https://github.com/DataDog/browser-sdk/pull/4538))
- 👷 Bump chrome to 147.0.7727.55-1 ([#4452](https://github.com/DataDog/browser-sdk/pull/4452))
- 👷 RUM-15702 Add trace sampling decision to DatadogEventBridge ([#4516](https://github.com/DataDog/browser-sdk/pull/4516))
- ♻️ remove unnecessary type assertions
- 🔥 [PANA-7724] Remove the old session replay serialization algorithm ([#4547](https://github.com/DataDog/browser-sdk/pull/4547))

## v7.0.0

This is the v7 major release. It removes deprecated options and legacy code paths accumulated over the v6 line, modernizes the build, and ships a more reliable session manager.

- **Smaller, faster bundle** — dropping legacy browser shims and switching to ESM dynamic imports reduces the SDK footprint on modern browsers.
- **Better privacy out of the box** — safer default privacy settings mean less risk of capturing sensitive content without explicit configuration.
- **More reliable sessions** — modernized session manager with bug fixes, including around very short repetitive sessions.
- **Higher-quality data** — deterministic sampling (consistent decisions across products), aborted requests no longer polluting error metrics, and a new `session_renewal` view loading type to better understand session boundaries.
- **A cleaner API** — deprecated options and beta flags removed; what's left is the supported, stable surface going forward.

> [!WARNING]
> Upgrading to v7 introduces deterministic sampling for distributed traces based on the RUM session ID. As a result, under RUM without Limits, the likelihood to index sessions that had sampled associated traces is significantly increased — meaning more traces will now be retained by your existing Cross-Product Retention Filters RUMxAPM, even without any configuration change.
>
> If you have cross-product Retention Filters (e.g. RUM-linked APM traces), you may see an **increase in the volume of indexed spans**, which could lead to **higher costs**. We recommend reviewing your Retention Filter configuration and estimated span volume after upgrading.

**Migrating from v6:**

- Follow the [v6 → v7 migration guide](https://github.com/DataDog/documentation/blob/8ed5928d4cf04351f6ec6f6e8d605267def58351/content/en/real_user_monitoring/guide/browser-sdk-upgrade.md) in the Datadog documentation.
- For automated assistance, use the [`upgrade-browser-sdk-v7` Claude Code skill](https://github.com/datadog-labs/agent-skills/blob/main/dd-browser-sdk/upgrade-v7/SKILL.md) available in datadog-labs.

**Public Changes:**

- 💥 remove fake resource timing for document resources ([#4406](https://github.com/DataDog/browser-sdk/pull/4406))
- 💥 add `session_renewal` view loading type for session-renewed views ([#4478](https://github.com/DataDog/browser-sdk/pull/4478))
- 💥 always collect early requests ([#4285](https://github.com/DataDog/browser-sdk/pull/4285))
- 💥 replace DurationVitalReference with vitalKey option in start/stopDurationVital ([#4403](https://github.com/DataDog/browser-sdk/pull/4403))
- 💥 Rename chunk files to include "datadog" prefix for cross-bundler naming ([#4391](https://github.com/DataDog/browser-sdk/pull/4391))
- 💥 Remove deprecated `strategy` from plugin API ([#4382](https://github.com/DataDog/browser-sdk/pull/4382))
- 💥 [RUM-8693] Decouple forwardErrorsToLogs from console.error log capture ([#4356](https://github.com/DataDog/browser-sdk/pull/4356))
- 💥 remove trackBfcacheViews and track bfcache restores by default ([#4228](https://github.com/DataDog/browser-sdk/pull/4228))
- 💥 default privacy settings to improve privacy out of the box ([#4279](https://github.com/DataDog/browser-sdk/pull/4279))
- 💥 Remove FID (First Input Delay) tracking ([#4223](https://github.com/DataDog/browser-sdk/pull/4223))
- 💥 [RUM-970] do not collect network errors for aborted requests ([#4225](https://github.com/DataDog/browser-sdk/pull/4225))
- 💥 [RUM-14058] Use tree walker for action name computation ([#3972](https://github.com/DataDog/browser-sdk/pull/3972))
- 💥 enable propagateTraceBaggage by default ([#4226](https://github.com/DataDog/browser-sdk/pull/4226))
- 💥 use ESM dynamic imports for CDN async chunks ([#4217](https://github.com/DataDog/browser-sdk/pull/4217))
- 💥 drop old-browser compatibility code for ES2020 baseline ([#4428](https://github.com/DataDog/browser-sdk/pull/4428))
- 💥 remove internalAnalyticsSubdomain and INTAKE_SITE_FED_STAGING ([#4354](https://github.com/DataDog/browser-sdk/pull/4354))
- 💥 remove betaTrackActionsInShadowDom and make shadow DOM action tracking the default ([#4355](https://github.com/DataDog/browser-sdk/pull/4355))
- 💥 Remove deprecated allowFallbackToLocalStorage option ([#4329](https://github.com/DataDog/browser-sdk/pull/4329))
- 💥 [RUM-11273] Remove usePciIntake option ([#4335](https://github.com/DataDog/browser-sdk/pull/4335))
- 💥 Remove old cookie migration ([#4198](https://github.com/DataDog/browser-sdk/pull/4198))
- 💥 Remove betaEncodeCookieOptions and always encode cookie options ([#4195](https://github.com/DataDog/browser-sdk/pull/4195))
- ✨ [RUM-15280] Expose DEFAULT_TRACKED_RESOURCE_HEADERS on RumPublicApi ([#4523](https://github.com/DataDog/browser-sdk/pull/4523))
- ✨ Make nuxt package public ([#4520](https://github.com/DataDog/browser-sdk/pull/4520))
- ✨ [PANA-6624] Enable the new session replay serialization algorithm by default ([#4507](https://github.com/DataDog/browser-sdk/pull/4507))
- ✨ Rename session store key to `_dd_s_v2` with legacy migration ([#4459](https://github.com/DataDog/browser-sdk/pull/4459))
- ✨ make all sampling decisions deterministic ([#4194](https://github.com/DataDog/browser-sdk/pull/4194))
- 🐛 [PANA-7217] Limit the size of the string table in session replay recordings ([#4544](https://github.com/DataDog/browser-sdk/pull/4544))
- 🐛 don't adopt another tab's session when it replaces ours directly ([#4537](https://github.com/DataDog/browser-sdk/pull/4537))
- 🐛 fix session lifetime bugs for long-lived pages and multi-tab scenarios ([#4531](https://github.com/DataDog/browser-sdk/pull/4531))
- 🐛 fix regexp for cookie parsing ([#4527](https://github.com/DataDog/browser-sdk/pull/4527))
- 🐛 Prevent cross-tab session adoption after expiry ([#4475](https://github.com/DataDog/browser-sdk/pull/4475))
- 🐛 make sure we never send data for very old sessions ([#4462](https://github.com/DataDog/browser-sdk/pull/4462))
- 🐛 Ignore cookie observable updates missing the c marker ([#4437](https://github.com/DataDog/browser-sdk/pull/4437))
- 🐛 Add telemetry debug for Cookie Store API set failures ([#4432](https://github.com/DataDog/browser-sdk/pull/4432))
- 🐛 Fix InvalidStateError when tracing buffered XHR requests ([#4423](https://github.com/DataDog/browser-sdk/pull/4423))
- 📝 Add Claude Code skill for v6 to v7 SDK migration ([#4486](https://github.com/DataDog/browser-sdk/pull/4486))

**Internal Changes:**

- 👷 Renovate: tweak memory ([#4539](https://github.com/DataDog/browser-sdk/pull/4539))
- 👷 Use 15-minute cache for next major canary S3 uploads ([#4476](https://github.com/DataDog/browser-sdk/pull/4476))
- 👷 bump rum-vue version to 7.0.0-alpha.0 ([#4351](https://github.com/DataDog/browser-sdk/pull/4351))
- 👷 Bump rum-nextjs version to 7.0.0-alpha.0 ([#4295](https://github.com/DataDog/browser-sdk/pull/4295))
- 🔧 use NEXT_MAJOR_BRANCH variable for canary deploy versioning ([#4407](https://github.com/DataDog/browser-sdk/pull/4407))
- 🔧 Decouple v7 SDK artifact version from package.json version ([#4401](https://github.com/DataDog/browser-sdk/pull/4401))
- 🔧 Bump @datadog/browser-rum-angular to 7.0.0-alpha.0 ([#4394](https://github.com/DataDog/browser-sdk/pull/4394))
- 🔧 fix root package.json version ([#4286](https://github.com/DataDog/browser-sdk/pull/4286))
- 🤖 bring v7 upgrade skill to `main` ([#4541](https://github.com/DataDog/browser-sdk/pull/4541))
- ♻️ Replace BoundedBuffer with BufferedObservable and track dropped data via telemetry ([#4489](https://github.com/DataDog/browser-sdk/pull/4489))
- 📈 Add telemetry metric for session manager init duration ([#4488](https://github.com/DataDog/browser-sdk/pull/4488))
- ♻️ Route fetch, XHR, and console through bufferedDataObservable ([#4470](https://github.com/DataDog/browser-sdk/pull/4470))
- ♻️ Refactor startSessionManager to return a Promise instead of using a callback ([#4438](https://github.com/DataDog/browser-sdk/pull/4438))
- ♻️ decouple session change notification from state reading ([#4457](https://github.com/DataDog/browser-sdk/pull/4457))
- 🔍 add cookie value and debug context to session renewal event ([#4433](https://github.com/DataDog/browser-sdk/pull/4433))
- ♻️ Rewrite SessionManager with reactive strategy interface ([#4348](https://github.com/DataDog/browser-sdk/pull/4348))
- ♻️ Simplify session managers by removing product-specific wrappers ([#4204](https://github.com/DataDog/browser-sdk/pull/4204))
- ♻️ Make session manager injectable and isolate for v7 rewrite ([#4157](https://github.com/DataDog/browser-sdk/pull/4157))
- ♻️ Async session manager ([#4131](https://github.com/DataDog/browser-sdk/pull/4131))

## v6.33.0

**Public Changes:**

- ✨ Add tab.id to all RUM and Logs events ([#4184](https://github.com/DataDog/browser-sdk/pull/4184))
- ✨ Allow more granularity on trackResourceHeaders ([#4421](https://github.com/DataDog/browser-sdk/pull/4421))
- ✨ Add TanStack Router integration to browser-rum-react ([#4414](https://github.com/DataDog/browser-sdk/pull/4414))
- ✨ feat: enable INP subparts collection by default ([#4371](https://github.com/DataDog/browser-sdk/pull/4371))
- 🐛 Handle null deadline in taskQueue requestIdleCallback ([#4497](https://github.com/DataDog/browser-sdk/pull/4497))
- 🐛 [PANA-6774] Make the new data format compatible with existing mobile SDKs ([#4441](https://github.com/DataDog/browser-sdk/pull/4441))
- 🐛 Fix false duplicate test name reports on browser restart ([#4439](https://github.com/DataDog/browser-sdk/pull/4439))
- 🐛 [PANA-6683] Prevent MASK_UNLESS_ALLOWLISTED from unmasking form element children ([#4409](https://github.com/DataDog/browser-sdk/pull/4409))
- 🐛 Fix yarn.lock modifications on test apps rebuild ([#4387](https://github.com/DataDog/browser-sdk/pull/4387))
- 🐛 [RUM-15239] Fix penultimate batch lost on unload when batch is near size limit ([#4385](https://github.com/DataDog/browser-sdk/pull/4385))
- 🐛 [PANA-6683] Never serialize descendants of hidden or ignored elements ([#4408](https://github.com/DataDog/browser-sdk/pull/4408))
- 📝 Add README for rum-nuxt package ([#4506](https://github.com/DataDog/browser-sdk/pull/4506))

**Internal Changes:**

- 👷 Update dependency vite to v7.3.2 [SECURITY] ([#4487](https://github.com/DataDog/browser-sdk/pull/4487))
- 👷 Ensure test apps use peerDependencies for @datadog/\* packages ([#4491](https://github.com/DataDog/browser-sdk/pull/4491))
- 👷 Remove safari mobile from browsers.conf ([#4467](https://github.com/DataDog/browser-sdk/pull/4467))
- 🔧 Add dd-devflow[bot] to CLA allowlist ([#4440](https://github.com/DataDog/browser-sdk/pull/4440))
- Revert "🔧 disable renovate ([#4381](https://github.com/DataDog/browser-sdk/pull/4381))" ([#4427](https://github.com/DataDog/browser-sdk/pull/4427))
- 🎨 [PANA-6846] Make whitespace consistent between different E2E setups ([#4450](https://github.com/DataDog/browser-sdk/pull/4450))
- 🎨 [PANA-6776] Separate session replay test helpers and update CODEOWNERS ([#4435](https://github.com/DataDog/browser-sdk/pull/4435))
- 🎨 [PANA-6682] Add independent tests for serializeNodeAsChange ([#4410](https://github.com/DataDog/browser-sdk/pull/4410))
- ✅ improve E2E test reliability on BrowserStack ([#4494](https://github.com/DataDog/browser-sdk/pull/4494))
- ✅ Create basePlugin tests ([#4395](https://github.com/DataDog/browser-sdk/pull/4395))
- ✅ [PANA-6831] Support the Change data format in E2E tests ([#4447](https://github.com/DataDog/browser-sdk/pull/4447))
- ✅ [PANA-6863] Increase timeout for session replay serialization tests ([#4456](https://github.com/DataDog/browser-sdk/pull/4456))
- ✅ Fix NextJS flaky tests, cleanup Firefox skip. ([#4426](https://github.com/DataDog/browser-sdk/pull/4426))
- ✅ remove unit tests spam ([#4419](https://github.com/DataDog/browser-sdk/pull/4419))
- [RUM-15273] 🔊 Add telemetry for trackResourceHeaders ([#4492](https://github.com/DataDog/browser-sdk/pull/4492))
- Remove shadow reviewer workflow ([#4517](https://github.com/DataDog/browser-sdk/pull/4517))
- Fix TanStack Router lint resolution in test app ([#4513](https://github.com/DataDog/browser-sdk/pull/4513))
- ⚗️ Add Nuxt error tracking ([#4477](https://github.com/DataDog/browser-sdk/pull/4477))
- ⬆️ upgrade dependencies ([#4490](https://github.com/DataDog/browser-sdk/pull/4490))
- RUM-15488: add US2_FED intake site ([#4495](https://github.com/DataDog/browser-sdk/pull/4495))
- [PANA-6266] Remove ExperimentalFlag composed_path_selector 🚩 ([#4396](https://github.com/DataDog/browser-sdk/pull/4396))
- ⚗️ Add Nuxt plugin with router tracking ([#4424](https://github.com/DataDog/browser-sdk/pull/4424))
- Fix shadow reviewer cross-references and depth limits ([#4455](https://github.com/DataDog/browser-sdk/pull/4455))
- Add shadow reviewer workflow ([#4430](https://github.com/DataDog/browser-sdk/pull/4430))
- 🧹 Cleanup session manager telemetry ([#4434](https://github.com/DataDog/browser-sdk/pull/4434))
- ⬆️ [PANA-6792] Bump replay sandbox version to support data format changes ([#4442](https://github.com/DataDog/browser-sdk/pull/4442))
- 🚧 [PANA-6774] Update FullSnapshotRecord definition from rum-events-format ([#4436](https://github.com/DataDog/browser-sdk/pull/4436))
- 🔥 remove lerna ([#4412](https://github.com/DataDog/browser-sdk/pull/4412))
- ⚗️ [RUM-15226] Capture network headers ([#4372](https://github.com/DataDog/browser-sdk/pull/4372))
- 🧹 Sync Rum-Events-Format for GraphQL ([#4417](https://github.com/DataDog/browser-sdk/pull/4417))

## v6.32.0

**Public Changes:**

- ✨ feat: enable LCP subparts collection by default ([#4368](https://github.com/DataDog/browser-sdk/pull/4368))
- ✨[RUM-15126] Allow updates of `error.handling_stack` ([#4357](https://github.com/DataDog/browser-sdk/pull/4357))
- ✨ add vuePlugin and addVueError ([#4327](https://github.com/DataDog/browser-sdk/pull/4327))
- ✨ NextJS- addNextjsError component ([#4343](https://github.com/DataDog/browser-sdk/pull/4343))
- ✨ scaffold @datadog/browser-rum-vue package ([#4325](https://github.com/DataDog/browser-sdk/pull/4325))
- 🐛 Fix changelog legend after doc move to docs/DEVELOPMENT.md ([#4400](https://github.com/DataDog/browser-sdk/pull/4400))
- 🐛 Skip new view on query-param-only changes in Angular router ([#4392](https://github.com/DataDog/browser-sdk/pull/4392))
- 🐛 [RUM-11614][URL polyfill] Handle null iframe.contentWindow ([#4361](https://github.com/DataDog/browser-sdk/pull/4361))

**Internal Changes:**

- 👷 replace lerna publish with yarn npm publish ([#4276](https://github.com/DataDog/browser-sdk/pull/4276))
- 👷 [e2e] group ignored browser log tags by matched pattern ([#4389](https://github.com/DataDog/browser-sdk/pull/4389))
- 👷📝 Move some internal doc inside the repo ([#4362](https://github.com/DataDog/browser-sdk/pull/4362))
- 👷[Renovate] Bump node max memory ([#4374](https://github.com/DataDog/browser-sdk/pull/4374))
- 👷 Fix TypeScript 6.x compatibility check deprecation errors ([#4373](https://github.com/DataDog/browser-sdk/pull/4373))
- 👷 NextJS- Make NextJS plugin private ([#4346](https://github.com/DataDog/browser-sdk/pull/4346))
- 👷 add dev-server CLI + manual-testing skill ([#4337](https://github.com/DataDog/browser-sdk/pull/4337))
- 👷 fix missing yarn.lock entries for rum-vue dependencies ([#4347](https://github.com/DataDog/browser-sdk/pull/4347))
- 🔧 Add Vue documentation and make package public ([#4402](https://github.com/DataDog/browser-sdk/pull/4402))
- 🔧 Add Next.js documentation and make package public ([#4384](https://github.com/DataDog/browser-sdk/pull/4384))
- 🔧 report unused eslint-disable directives as errors ([#4398](https://github.com/DataDog/browser-sdk/pull/4398))
- 🔧 update repository.datadog.yml integration branch config ([#4390](https://github.com/DataDog/browser-sdk/pull/4390))
- 🔧 Prepare @datadog/browser-rum-angular for beta release ([#4386](https://github.com/DataDog/browser-sdk/pull/4386))
- 🔧 disable renovate ([#4381](https://github.com/DataDog/browser-sdk/pull/4381))
- 🔧 add prepack script to all packages to build before packing ([#4366](https://github.com/DataDog/browser-sdk/pull/4366))
- 🔧 make rum-vue package private until it's ready ([#4350](https://github.com/DataDog/browser-sdk/pull/4350))
- 🎨 [PANA-6657] Make session replay team CODEOWNERS of recorder e2e tests ([#4388](https://github.com/DataDog/browser-sdk/pull/4388))
- 🎨 [PANA-6365] Fix type definition for RumMutationRecord ([#4306](https://github.com/DataDog/browser-sdk/pull/4306))
- ✅ allow running e2e tests offline ([#4336](https://github.com/DataDog/browser-sdk/pull/4336))
- ♻️ substitute Vue Router catch-all pattern with actual path ([#4393](https://github.com/DataDog/browser-sdk/pull/4393))
- [PANA-6072] follow up review #4211 ([#4367](https://github.com/DataDog/browser-sdk/pull/4367))
- Update CODEOWNERS ([#4363](https://github.com/DataDog/browser-sdk/pull/4363))
- ♻️ set global context in e2e worker setup ([#4380](https://github.com/DataDog/browser-sdk/pull/4380))
- 🔥 [PANA-6634] Remove support for FrustrationRecords ([#4370](https://github.com/DataDog/browser-sdk/pull/4370))
- ♻️ inline `lazyLoadRecorder` into `postStartStrategy` using `mockable()` ([#4326](https://github.com/DataDog/browser-sdk/pull/4326))
- ⚗️ Angular- Add error handling integration ([#4358](https://github.com/DataDog/browser-sdk/pull/4358))
- ⚗️ add Vue Router v4 view tracking ([#4328](https://github.com/DataDog/browser-sdk/pull/4328))
- ⚗ NextJS- add nextjs error boundary component ([#4352](https://github.com/DataDog/browser-sdk/pull/4352))
- ⚗️ Add Angular Router integration ([#4315](https://github.com/DataDog/browser-sdk/pull/4315))
- ⚗️ Refactor nextjs plugin ([#4365](https://github.com/DataDog/browser-sdk/pull/4365))
- [PANA-6072] add composedPathSelector to click actions target behind FF ([#4211](https://github.com/DataDog/browser-sdk/pull/4211))
- ♻️ refactor build-test-apps script with CLI arg support ([#4359](https://github.com/DataDog/browser-sdk/pull/4359))
- ⬆️ update rum-events-format ([#4349](https://github.com/DataDog/browser-sdk/pull/4349))
- 🔥 remove flagging package ([#4342](https://github.com/DataDog/browser-sdk/pull/4342)) [FLAGGING]
- ♻️ React- Replace addEvent for AddError, Export Error Boundary ([#4317](https://github.com/DataDog/browser-sdk/pull/4317))

## v6.31.0

**Public Changes:**

- ✨ [RUM-14619] Add setViewLoadingTime() public API ([#4180](https://github.com/DataDog/browser-sdk/pull/4180)) [FLAGGING]
- ✨[RUM-14826] Add source code context to feature operations ([#4297](https://github.com/DataDog/browser-sdk/pull/4297))
- ✨ [RUM-6798] Capture resource content type ([#4270](https://github.com/DataDog/browser-sdk/pull/4270))
- ✨ NextJS Pages Router Integration ([#4290](https://github.com/DataDog/browser-sdk/pull/4290))
- ✨ [PANA-6283] Support incremental mutation Change records ([#4287](https://github.com/DataDog/browser-sdk/pull/4287))
- ✨ [RUM-14736] Add size to ResourceStopOptions ([#4296](https://github.com/DataDog/browser-sdk/pull/4296))
- ✨ NextJS App Router Integration ([#4254](https://github.com/DataDog/browser-sdk/pull/4254))
- ✨ Add url option to startView API ([#4199](https://github.com/DataDog/browser-sdk/pull/4199))
- ✨ Add action and vital metadata to profiles ([#4148](https://github.com/DataDog/browser-sdk/pull/4148)) [FLAGGING]
- 🐛 fix queueMicrotask to avoid binding to globalObject ([#4320](https://github.com/DataDog/browser-sdk/pull/4320)) [FLAGGING]
- [RUM-13793] 🐛 Skip potential sanitize updates on unaltered fields ([#4298](https://github.com/DataDog/browser-sdk/pull/4298)) [FLAGGING]
- 🐛 [RUM Profiler] Fix long tasks query using wrong clock for duration computation ([#4227](https://github.com/DataDog/browser-sdk/pull/4227))
- 🐛 retry transient 503 errors in telemetry error checking ([#4273](https://github.com/DataDog/browser-sdk/pull/4273))
- 🐛 [PANA-6258] More robustly prevent serialization of <style> children ([#4283](https://github.com/DataDog/browser-sdk/pull/4283))
- 🐛 [devext] fix replay tab broken with SDK v7 cookies ([#4280](https://github.com/DataDog/browser-sdk/pull/4280))
- 🐛 filter non-directory entries in packagesDirectoryNames ([#4271](https://github.com/DataDog/browser-sdk/pull/4271))

**Internal Changes:**

- 👷 Update dependency undici to v7.24.0 [SECURITY] ([#4338](https://github.com/DataDog/browser-sdk/pull/4338))
- 👷 Sign CI Docker image with ddsign ([#4313](https://github.com/DataDog/browser-sdk/pull/4313))
- 👷 Add ci.browser-sdk to CLA allowlist ([#4312](https://github.com/DataDog/browser-sdk/pull/4312))
- 👷 Bump chrome to 146.0.7680.71-1 ([#4311](https://github.com/DataDog/browser-sdk/pull/4311))
- 👷 Bump next from 15.3.3 to 15.5.10 ([#4292](https://github.com/DataDog/browser-sdk/pull/4292))
- 👷 remove usages of "lerna" in `yarn release` ([#4275](https://github.com/DataDog/browser-sdk/pull/4275))
- 🔧 Fix octo-sts pull_request policy subject pattern ([#4310](https://github.com/DataDog/browser-sdk/pull/4310))
- 🎨 Rename mockedLocationHref to locationHref ([#4288](https://github.com/DataDog/browser-sdk/pull/4288))
- ✅ [RUM-14696] Improve microfrontend e2e test - plugin + module federation ([#4220](https://github.com/DataDog/browser-sdk/pull/4220))
- 🔊 add debug context to "Too many requests" telemetry ([#4278](https://github.com/DataDog/browser-sdk/pull/4278)) [FLAGGING]
- ♻️ NextJS- Rename test app and update e2e tests. ([#4316](https://github.com/DataDog/browser-sdk/pull/4316))
- ⬆️ [PANA-6354] Update replay sandbox version in extension to support Change records ([#4305](https://github.com/DataDog/browser-sdk/pull/4305))
- [PROF-13923] Upload source maps to org2 on every deployment ([#4282](https://github.com/DataDog/browser-sdk/pull/4282))
- Bump rollup from 4.57.1 to 4.59.0 in /test/apps/react-heavy-spa ([#4293](https://github.com/DataDog/browser-sdk/pull/4293))
- 🚧 [PANA-6282] Add USE_INCREMENTAL_CHANGE_RECORDS feature flag ([#4284](https://github.com/DataDog/browser-sdk/pull/4284)) [FLAGGING]
- ♻️ [PANA-6193] Add an Observer for DOM serializations ([#4277](https://github.com/DataDog/browser-sdk/pull/4277))
- ♻️ [PANA-5947] Convert Change records to V1 records using a VDOM ([#4165](https://github.com/DataDog/browser-sdk/pull/4165))

## v6.30.1

**Internal Changes:**

- 👷 upgrade minimatch to 10.2.4 to fix npm publish packaging issue ([#4267](https://github.com/DataDog/browser-sdk/pull/4267))

## v6.30.0

**Public Changes:**

- ✨[MFE] Source code context event enrichment ([#4255](https://github.com/DataDog/browser-sdk/pull/4255)) [FLAGGING]
- 🐛 fix LogsEventDomainContext fallback to undefined instead of never ([#4264](https://github.com/DataDog/browser-sdk/pull/4264))
- 🐛 fix stale closure bug in watchCookieFallback ([#4259](https://github.com/DataDog/browser-sdk/pull/4259))

**Internal Changes:**

- 🧹 remove unused eslint-disable directives from generated type files ([#4260](https://github.com/DataDog/browser-sdk/pull/4260)) [FLAGGING]

## v6.29.0

**Public Changes:**

- ✨ support per-value synthetics globals/cookies with a unified context object ([#4236](https://github.com/DataDog/browser-sdk/pull/4236)) [FLAGGING]
- ✨ Compute session tracking type in developer extension for SDK v7 support ([#4202](https://github.com/DataDog/browser-sdk/pull/4202))

**Internal Changes:**

- ⚗✨ [RUM-14736] Add type to ResourceStopOptions ([#4232](https://github.com/DataDog/browser-sdk/pull/4232))
- 👷 Update dependency minimatch to v10.2.3 [SECURITY] ([#4257](https://github.com/DataDog/browser-sdk/pull/4257))
- 👷 Update all non-major dependencies ([#4256](https://github.com/DataDog/browser-sdk/pull/4256))
- ⚗️feat: collect INP sub-parts RUM-14310 ([#4158](https://github.com/DataDog/browser-sdk/pull/4158)) [FLAGGING]

## v6.28.1

**Public Changes:**

- 🐛 Compute duration from timestamps in event tracker ([#4233](https://github.com/DataDog/browser-sdk/pull/4233))
- 🐛 [RUM Profiler] Fix stateReason not updated on stop and cleanup tasks accumulation ([#4171](https://github.com/DataDog/browser-sdk/pull/4171))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#4186](https://github.com/DataDog/browser-sdk/pull/4186)) [FLAGGING]
- 👷 Update dependency eslint-plugin-unicorn to v63 ([#4221](https://github.com/DataDog/browser-sdk/pull/4221))
- 👷 Update dependency @playwright/test to v1.58.2 ([#4187](https://github.com/DataDog/browser-sdk/pull/4187))
- ⚗️ [RUM-13259] Add shadow DOM support for action selectors ([#4097](https://github.com/DataDog/browser-sdk/pull/4097))

## v6.28.0

**Public Changes:**

- ✨ `localStorage` strategy for remote configuration ([#4071](https://github.com/DataDog/browser-sdk/pull/4071))
- ✨ [RUM-13680] Add support for GraphQL GET requests with query params (APQ) ([#4125](https://github.com/DataDog/browser-sdk/pull/4125))
- 🐛 Regenerate anonymousId when session cookie is altered without preserving aid ([#4203](https://github.com/DataDog/browser-sdk/pull/4203)) [FLAGGING]
- 🐛 [RUM-5645] Avoid fetch keepAlive ([#4192](https://github.com/DataDog/browser-sdk/pull/4192)) [FLAGGING]
- ⚡️ rebuild worker only when needed ([#4170](https://github.com/DataDog/browser-sdk/pull/4170))
- 📝 Add critical patterns documentation to AGENTS.md ([#4183](https://github.com/DataDog/browser-sdk/pull/4183))
- ⚗ [RUM-11393] Add Start/StopResource API ([#4110](https://github.com/DataDog/browser-sdk/pull/4110)) [FLAGGING]

**Internal Changes:**

- 👷 Skip BrowserStack tests on next major branch ([#4215](https://github.com/DataDog/browser-sdk/pull/4215))
- 👷 use dynamic port for dev server to avoid conflicts ([#4218](https://github.com/DataDog/browser-sdk/pull/4218))
- 👷 Load BrowserStack credentials from .env file ([#4189](https://github.com/DataDog/browser-sdk/pull/4189))
- 👷 Skip check-staging-merge for PRs targeting next major version branch ([#4181](https://github.com/DataDog/browser-sdk/pull/4181))
- 🔧 disable ADMS ([#4191](https://github.com/DataDog/browser-sdk/pull/4191))
- ✅ fix mockCookies flaky interception on Safari 12.1.2 ([#4214](https://github.com/DataDog/browser-sdk/pull/4214)) [FLAGGING]
- ✅ Fix flaky remote configuration E2E tests ([#4210](https://github.com/DataDog/browser-sdk/pull/4210))
- ✅ fix flaky tests related to experimental features ([#4207](https://github.com/DataDog/browser-sdk/pull/4207)) [FLAGGING]
- ✅ Introduce a new way to mock values in unit tests ([#4129](https://github.com/DataDog/browser-sdk/pull/4129)) [FLAGGING]
- ♻️ [PANA-5982] Make the serialization code more configurable and testable ([#4185](https://github.com/DataDog/browser-sdk/pull/4185))
- ♻️ move long task contexts to profiler ([#4046](https://github.com/DataDog/browser-sdk/pull/4046))
- [RUM/PROF] Add profiling context to actions and vitals' \_dd field ([#4200](https://github.com/DataDog/browser-sdk/pull/4200))
- ♻️ [PANA-5948] Make some small improvements to ItemId management ([#4164](https://github.com/DataDog/browser-sdk/pull/4164))
- ♻️ Refactor e2e service worker setup into a composable builder pattern ([#4162](https://github.com/DataDog/browser-sdk/pull/4162))

## v6.27.1

**Public Changes:**

- 🐛 Changed tracked action to accept ClocksState ([#4177](https://github.com/DataDog/browser-sdk/pull/4177))
- 🐛 [RUM Profiler] Fix profiler stuck in "stopped" mode when session expires ([#4152](https://github.com/DataDog/browser-sdk/pull/4152))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#4150](https://github.com/DataDog/browser-sdk/pull/4150)) [FLAGGING]
- 👷 Show actual scenario file locations in E2E test output ([#4166](https://github.com/DataDog/browser-sdk/pull/4166))
- 👷 Update dependency @playwright/test to v1.58.1 ([#4151](https://github.com/DataDog/browser-sdk/pull/4151))
- 👷 Update build process in developer-extension ([#4153](https://github.com/DataDog/browser-sdk/pull/4153))
- 👷 allow gh-worker-dd-devflow bots to bypass CLA check ([#4161](https://github.com/DataDog/browser-sdk/pull/4161))
- ✅ fix flaky test ([#4168](https://github.com/DataDog/browser-sdk/pull/4168)) [FLAGGING]
- ✅ improve unit test setup ([#4149](https://github.com/DataDog/browser-sdk/pull/4149)) [FLAGGING]
- ♻️ [PANA-5945] Support child list InsertionCursors ([#4163](https://github.com/DataDog/browser-sdk/pull/4163))

## v6.27.0

**Public Changes:**

- ✨ [RUM-11654] Add in-memory session persistence option ([#4124](https://github.com/DataDog/browser-sdk/pull/4124)) [FLAGGING]
- ✨ [RUM-14142] Add source code context to vitals and manual view ([#4137](https://github.com/DataDog/browser-sdk/pull/4137)) [FLAGGING]
- 🐛 [RUM-13741] Fix sibling uniqueness check for elements in DocumentFragment ([#4115](https://github.com/DataDog/browser-sdk/pull/4115))
- ⚗️ [RUM-13818] Collect LCP subparts ([#4104](https://github.com/DataDog/browser-sdk/pull/4104)) [FLAGGING]

**Internal Changes:**

- 👷 fix code coverage upload ([#4155](https://github.com/DataDog/browser-sdk/pull/4155))
- 👷 Fix source maps upload for versioned canary builds ([#4146](https://github.com/DataDog/browser-sdk/pull/4146))
- 👷 Lock file maintenance ([#4141](https://github.com/DataDog/browser-sdk/pull/4141))
- 👷 Update all non-major dependencies ([#4138](https://github.com/DataDog/browser-sdk/pull/4138))
- 👷 skip BrowserStack tests for non-code changes ([#4136](https://github.com/DataDog/browser-sdk/pull/4136))
- 👷 Update dependency @playwright/test to v1.58.0 ([#4139](https://github.com/DataDog/browser-sdk/pull/4139))
- 👷 Bump slack-notifier version ([#4142](https://github.com/DataDog/browser-sdk/pull/4142))
- 👷 Use RUM Profiling Schema from RUM-Events-Format ([#4080](https://github.com/DataDog/browser-sdk/pull/4080))
- 👷 set NEXT_MAJOR_BRANCH to v7 ([#4132](https://github.com/DataDog/browser-sdk/pull/4132))
- 🔧 Use hardcoded v7 instead of $NEXT_MAJOR_BRANCH variable ([#4135](https://github.com/DataDog/browser-sdk/pull/4135))
- 🔧 Add integration-branch config for v7 ([#4134](https://github.com/DataDog/browser-sdk/pull/4134))
- 🔧 Ignore Claude Code local files ([#4130](https://github.com/DataDog/browser-sdk/pull/4130))
- ci: Removing usage of legacy runners ([#4106](https://github.com/DataDog/browser-sdk/pull/4106))
- ♻️ move telemetry to pre-start step ([#4107](https://github.com/DataDog/browser-sdk/pull/4107)) [FLAGGING]

## v6.26.0

**Public Changes:**

- ⚡️ Use native fetch to avoid Zone.js change detection in Angular apps ([#4117](https://github.com/DataDog/browser-sdk/pull/4117)) [FLAGGING]
- 🐛 Support stylesheet serialization in Safari iOS 16.x ([#4126](https://github.com/DataDog/browser-sdk/pull/4126))
- ⚗️ [RUM-11393] Add Start/StopAction API ([#4038](https://github.com/DataDog/browser-sdk/pull/4038))
- ⚗️ [MFE] Source code context event enrichment ([#3926](https://github.com/DataDog/browser-sdk/pull/3926))
- 📝 Add comprehensive AGENTS.md for Browser SDK, scripts, and E2E testing ([#4109](https://github.com/DataDog/browser-sdk/pull/4109))
- 📝 Add new command for revising AGENTS.md with session learnings ([#4112](https://github.com/DataDog/browser-sdk/pull/4112))

**Internal Changes:**

- 🔊 extend or remove expired telemetry debug ([#4102](https://github.com/DataDog/browser-sdk/pull/4102))
- ♻️ Update rum-events-format ([#4114](https://github.com/DataDog/browser-sdk/pull/4114))
- 👷 Bump iOS version ([#4119](https://github.com/DataDog/browser-sdk/pull/4119))
- 👷 improve check-schemas script ([#4123](https://github.com/DataDog/browser-sdk/pull/4123))
- 👷 Update all non-major dependencies ([#4116](https://github.com/DataDog/browser-sdk/pull/4116))
- 👷 Handle function values for configuration in developer extension ([#4042](https://github.com/DataDog/browser-sdk/pull/4042))
- 👷 Update react-router monorepo to v7 (major) ([#4100](https://github.com/DataDog/browser-sdk/pull/4100))
- 👷 Update dependency recharts to v3 ([#4075](https://github.com/DataDog/browser-sdk/pull/4075))
- 👷 Update dependency eslint-plugin-jsdoc to v62 ([#4098](https://github.com/DataDog/browser-sdk/pull/4098))
- 👷 Update react monorepo to v19 ([#4101](https://github.com/DataDog/browser-sdk/pull/4101))
- 👷 Update all non-major dependencies ([#4099](https://github.com/DataDog/browser-sdk/pull/4099))
- 👷 Fix deployment gate timing to ensure 30-minute duration ([#4096](https://github.com/DataDog/browser-sdk/pull/4096))

## v6.25.4

**Public Changes:**

- 🐛 [PANA-5375] Treat Change records as full snapshots when appropriate ([#4078](https://github.com/DataDog/browser-sdk/pull/4078)) [FLAGGING]
- 🐛 [RUM-13693] make sure click actions are sent on page exit ([#4070](https://github.com/DataDog/browser-sdk/pull/4070))

**Internal Changes:**

- 👷 manage checkTelemetryError connexion pool ([#4094](https://github.com/DataDog/browser-sdk/pull/4094))
- 👷 Update dependency globals to v17 ([#4074](https://github.com/DataDog/browser-sdk/pull/4074))
- 👷 Update dependency vite to v7 ([#4076](https://github.com/DataDog/browser-sdk/pull/4076))
- 👷 Update all non-major dependencies ([#4073](https://github.com/DataDog/browser-sdk/pull/4073))
- 👷 do not rely on hardcoded list of DCs ([#4037](https://github.com/DataDog/browser-sdk/pull/4037))
- 👷 Update dependency react-router to v7.12.0 [SECURITY] ([#4065](https://github.com/DataDog/browser-sdk/pull/4065))
- 👷 handle rate limiting in checkTelemetryErrors ([#4069](https://github.com/DataDog/browser-sdk/pull/4069))
- 👷 Update Node.js to v25 ([#3940](https://github.com/DataDog/browser-sdk/pull/3940))
- 👷 Update dependency react-window to v2 ([#4052](https://github.com/DataDog/browser-sdk/pull/4052))
- 🔧 Update deploy-\*.yml to use arch:amd64 runner ([#4086](https://github.com/DataDog/browser-sdk/pull/4086))
- 🔧 fix deploy auto notification job dependency ([#4084](https://github.com/DataDog/browser-sdk/pull/4084))
- ⚗️ [PANA-3971] Add a more compact experimental DOM mutation encoding ([#4060](https://github.com/DataDog/browser-sdk/pull/4060))
- ⚗️ [PANA-5359] Support change records in the developer extension ([#4072](https://github.com/DataDog/browser-sdk/pull/4072))
- ⚗️ [RUM-13259]Track action names in shadow dom ([#4044](https://github.com/DataDog/browser-sdk/pull/4044))
- 📈 [PANA-5371] Add telemetry to help evaluate new DOM mutation encoding ([#4077](https://github.com/DataDog/browser-sdk/pull/4077))

## v6.25.3

**Public Changes:**

- 🐛 fix reading cookies containing special characters ([#4066](https://github.com/DataDog/browser-sdk/pull/4066)) [FLAGGING]
- 🐛 Fix developer extension crash due to missing build variable ([#4061](https://github.com/DataDog/browser-sdk/pull/4061)) [FLAGGING]
- 🐛 [RUM-13615] fix remote config tracing options support ([#4062](https://github.com/DataDog/browser-sdk/pull/4062)) [FLAGGING]

**Internal Changes:**

- 👷 do not rely on monitors for deployment gate ([#3973](https://github.com/DataDog/browser-sdk/pull/3973))
- 👷 Update dependency @vitejs/plugin-react to v5 ([#4032](https://github.com/DataDog/browser-sdk/pull/4032))
- 👷 Update dependency @playwright/test to v1.57.0 ([#4005](https://github.com/DataDog/browser-sdk/pull/4005))
- 👷 Update all non-major dependencies ([#4031](https://github.com/DataDog/browser-sdk/pull/4031)) [FLAGGING]

## v6.25.2

**Public Changes:**

- 🐛 Fix profiling <-> long task association regression ([#4045](https://github.com/DataDog/browser-sdk/pull/4045))
- 🐛 Fix flaky long task <-> action correlation ([#4050](https://github.com/DataDog/browser-sdk/pull/4050))

**Internal Changes:**

- ✨[PANA-5288] Update rum-events-format to pull in BrowserChangeRecord ([#4035](https://github.com/DataDog/browser-sdk/pull/4035)) [FLAGGING]
- Revert "👷 disable deploy-prod-canary during the freeze ([#4053](https://github.com/DataDog/browser-sdk/pull/4053))" ([#4058](https://github.com/DataDog/browser-sdk/pull/4058))
- 👷 disable deploy-prod-canary during the freeze ([#4053](https://github.com/DataDog/browser-sdk/pull/4053))
- 👷 update the token to AWS after renewing it ([#4048](https://github.com/DataDog/browser-sdk/pull/4048))
- 🎨 [PANA-5260] Consolidate recorder object id tracking code ([#4049](https://github.com/DataDog/browser-sdk/pull/4049))
- 🔊 add debug logs to npm publishing command ([#4047](https://github.com/DataDog/browser-sdk/pull/4047))

## v6.25.1

**Public Changes:**

- ✨[PANA-5156] Expose better session replay internal API ([#4018](https://github.com/DataDog/browser-sdk/pull/4018))
- 🐛 Fix action <-> long task correlation
- 🐛 clear chain after finalize ([#4027](https://github.com/DataDog/browser-sdk/pull/4027))
- 🐛 fix developer extension packaging ([#4024](https://github.com/DataDog/browser-sdk/pull/4024))

**Internal Changes:**

- 👷 improve static analysis ([#4030](https://github.com/DataDog/browser-sdk/pull/4030))
- 👷 when webpack has errors, print stats and fail the script ([#4029](https://github.com/DataDog/browser-sdk/pull/4029))
- 👷 Lock file maintenance ([#4017](https://github.com/DataDog/browser-sdk/pull/4017))
- 👷 Other strategy to handle test app lockfiles with renovate ([#4028](https://github.com/DataDog/browser-sdk/pull/4028))
- 👷 Enable more renovate flags... ([#4023](https://github.com/DataDog/browser-sdk/pull/4023))
- 👷 add a script to easily create an access token ([#4020](https://github.com/DataDog/browser-sdk/pull/4020))
- 👷 Ensure that renovate do a full install ([#4021](https://github.com/DataDog/browser-sdk/pull/4021))
- 👷 Ensure to have tarballs built at install ([#4019](https://github.com/DataDog/browser-sdk/pull/4019))
- 👷: migrate config renovate.json ([#4016](https://github.com/DataDog/browser-sdk/pull/4016))
- 👷 Update dependency vite to v5.4.21 [SECURITY] ([#4015](https://github.com/DataDog/browser-sdk/pull/4015))
- 👷 Configure test apps dependencies ([#4014](https://github.com/DataDog/browser-sdk/pull/4014))
- 🎨 [PANA-5053] Separate DOM and virtual attribute serialization ([#3998](https://github.com/DataDog/browser-sdk/pull/3998))
- 🎨 [PANA-5222] Make CODEOWNERS more accurate for recording code ([#4034](https://github.com/DataDog/browser-sdk/pull/4034))
- Update errors_count field to error_count ([#4039](https://github.com/DataDog/browser-sdk/pull/4039))
- ♻️ [PANA-5123] Assign node ids in preorder when serializing ([#4002](https://github.com/DataDog/browser-sdk/pull/4002))
- ♻️ [PANA-5105] Serialize all DOM attribute values as strings ([#3999](https://github.com/DataDog/browser-sdk/pull/3999))
- ♻️ Replace longTaskRegistry by longTaskContexts ([#4013](https://github.com/DataDog/browser-sdk/pull/4013))
- Add flagEvaluationEndpointBuilder to TransportConfiguration interface. ([#4025](https://github.com/DataDog/browser-sdk/pull/4025)) [FLAGGING]
- [RUM Browser Profiler] stop profiler when session expires ([#4011](https://github.com/DataDog/browser-sdk/pull/4011))

## v6.25.0

**Public Changes:**

- ✨ add logs to service worker extension ([#3987](https://github.com/DataDog/browser-sdk/pull/3987))
- ✨ add support for persisted GraphQL Queries ([#3979](https://github.com/DataDog/browser-sdk/pull/3979))
- ✨ extend masking cases to include aria-label and name ([#3961](https://github.com/DataDog/browser-sdk/pull/3961))
- 🐛 add support for arbitrary Error causes ([#3860](https://github.com/DataDog/browser-sdk/pull/3860)) [FLAGGING]

**Internal Changes:**

- 👷 Update dependency vite to v5.4.21 [SECURITY] ([#4010](https://github.com/DataDog/browser-sdk/pull/4010))
- 👷 Include test apps in renovate scan ([#4009](https://github.com/DataDog/browser-sdk/pull/4009))
- 👷 restore canary deployment ([#4008](https://github.com/DataDog/browser-sdk/pull/4008))
- 👷 Update all non-major dependencies ([#3980](https://github.com/DataDog/browser-sdk/pull/3980)) [FLAGGING]
- 👷 configure renovate to not create PRs before stable ([#4006](https://github.com/DataDog/browser-sdk/pull/4006))
- 👷 Exclude renovate from CLA Assistant check ([#4007](https://github.com/DataDog/browser-sdk/pull/4007))
- 👷 extend monitor date ([#3990](https://github.com/DataDog/browser-sdk/pull/3990)) [FLAGGING]
- 👷 Update actions/checkout action to v6 ([#3989](https://github.com/DataDog/browser-sdk/pull/3989))
- 👷 disable deploy-prod-canary during the freeze ([#3984](https://github.com/DataDog/browser-sdk/pull/3984))
- 👷 fix temporal dead zone ([#3974](https://github.com/DataDog/browser-sdk/pull/3974))
- 👷 check package.json files for each PR ([#3970](https://github.com/DataDog/browser-sdk/pull/3970))
- 👷 [EX-1236] Add support for flagevaluation track. ([#3976](https://github.com/DataDog/browser-sdk/pull/3976)) [FLAGGING]
- 👷 Add CLA bot GitHub action ([#3995](https://github.com/DataDog/browser-sdk/pull/3995))
- 👷 Add more complete tests for DOM attribute serialization ([#3994](https://github.com/DataDog/browser-sdk/pull/3994))
- 👷 [RUM-12600] Refine Continuous Benchmarking ([#3977](https://github.com/DataDog/browser-sdk/pull/3977))
- 🔧 migrate the developer-extension to wxt ([#3962](https://github.com/DataDog/browser-sdk/pull/3962))
- 🎨 [PANA-4929] Add the concept of serialization transactions and reorganize state ([#3982](https://github.com/DataDog/browser-sdk/pull/3982))
- 🎨 [PANA-4976] Separate emission of replay records and serialization stats ([#3978](https://github.com/DataDog/browser-sdk/pull/3978))
- ♻️ separate RUM event collection ([#3985](https://github.com/DataDog/browser-sdk/pull/3985))
- 🔥 remove the `performances/` script ([#3986](https://github.com/DataDog/browser-sdk/pull/3986))
- 🔉 add \_dd.configuration.trace_sample_rate ([#3946](https://github.com/DataDog/browser-sdk/pull/3946))

## v6.24.1

**Public Changes:**

- 🐛 [RUM-12503] Add mask-unless-allowlisted privacy level support for standard attr ([#3907](https://github.com/DataDog/browser-sdk/pull/3907))

**Internal Changes:**

- 👷 fix temporal dead zone ([#3974](https://github.com/DataDog/browser-sdk/pull/3974))
- 👷 check package.json files for each PR ([#3970](https://github.com/DataDog/browser-sdk/pull/3970))
- 👷 handle undefined api key for source-maps upload to new DC ([#3971](https://github.com/DataDog/browser-sdk/pull/3971))
- 👷 Update actions/setup-node action to v6 ([#3930](https://github.com/DataDog/browser-sdk/pull/3930))
- 👷 remove version number from private packages ([#3969](https://github.com/DataDog/browser-sdk/pull/3969))
- 👷 fix prtest00 site ([#3967](https://github.com/DataDog/browser-sdk/pull/3967)) [FLAGGING]
- 👷 Update dependency @playwright/test to v1.56.1 ([#3917](https://github.com/DataDog/browser-sdk/pull/3917))
- 👷 Update dependency eslint-plugin-unicorn to v62 ([#3941](https://github.com/DataDog/browser-sdk/pull/3941))
- 👷 Update all non-major dependencies ([#3954](https://github.com/DataDog/browser-sdk/pull/3954))
- 👷 Reduce packages boilerplate a bit more ([#3957](https://github.com/DataDog/browser-sdk/pull/3957)) [FLAGGING]
- 👷 fix: Add name field to e2e package.json ([#3959](https://github.com/DataDog/browser-sdk/pull/3959))
- ♻️ refactor new datacenter workflow ([#3964](https://github.com/DataDog/browser-sdk/pull/3964))
- 👷 Fix gitignore ([#3963](https://github.com/DataDog/browser-sdk/pull/3963))
- 👷 Add Continuous Benchmarking ([#3927](https://github.com/DataDog/browser-sdk/pull/3927))
- ♻️ remove constants from the `Configuration` object ([#3960](https://github.com/DataDog/browser-sdk/pull/3960)) [FLAGGING]

## v6.24.0

**Public Changes:**

- ✨[RUM-12672] Allow graphql variables field to be modifiable in beforeSend ([#3949](https://github.com/DataDog/browser-sdk/pull/3949))
- ✨ [RUM-12133] Track GraphQl Response ([#3921](https://github.com/DataDog/browser-sdk/pull/3921)) [FLAGGING]
- 📝 [DOCS-12292] Improve Vital API documentation ([#3945](https://github.com/DataDog/browser-sdk/pull/3945))

**Internal Changes:**

- 👷 reduce build boilerplate ([#3938](https://github.com/DataDog/browser-sdk/pull/3938)) [FLAGGING]
- 👷 remove glob dependency in favor of native glob from node:fs ([#3950](https://github.com/DataDog/browser-sdk/pull/3950))
- 👷 Lock file maintenance ([#3942](https://github.com/DataDog/browser-sdk/pull/3942))
- 👷 fix MODULE_TYPELESS_PACKAGE_JSON warning ([#3906](https://github.com/DataDog/browser-sdk/pull/3906)) [FLAGGING]
- 👷 Update all non-major dependencies ([#3908](https://github.com/DataDog/browser-sdk/pull/3908)) [FLAGGING]
- 🔧 factorize typedoc category order ([#3947](https://github.com/DataDog/browser-sdk/pull/3947))
- 🔧 Improve manual deploy job ([#3934](https://github.com/DataDog/browser-sdk/pull/3934))
- 🔧 Bump chrome-webstore-upload from 4.0.0 to 4.0.3 ([#3933](https://github.com/DataDog/browser-sdk/pull/3933))
- ⚗️ Add beta feature for encoding cookie options ([#3951](https://github.com/DataDog/browser-sdk/pull/3951)) [FLAGGING]
- 🧹 Refactor Puppeteer imports to use named import 'launch' . ([#3953](https://github.com/DataDog/browser-sdk/pull/3953))
- fix telemetry errors ([#3952](https://github.com/DataDog/browser-sdk/pull/3952)) [FLAGGING]
- Added 'import/enforce-node-protocol-usage' ([#3943](https://github.com/DataDog/browser-sdk/pull/3943))

## v6.23.0

**Public Changes:**

- 🐛 [RUM-11850] Remove anonymous Id when consent is not granted ([#3883](https://github.com/DataDog/browser-sdk/pull/3883)) [FLAGGING]
- 📝 improve API documentation ([#3894](https://github.com/DataDog/browser-sdk/pull/3894))

**Internal Changes:**

- ⚗️ [RUM-5645] Add a ff to avoid using "fetch keepalive" ([#3640](https://github.com/DataDog/browser-sdk/pull/3640)) [FLAGGING]
- 👷 Add check to skip private packages in update-peer-dependency-versions script ([#3929](https://github.com/DataDog/browser-sdk/pull/3929))
- 👷 Lock file maintenance ([#3931](https://github.com/DataDog/browser-sdk/pull/3931))
- 👷 Remove version field from package.json in flagging and performances packages ([#3928](https://github.com/DataDog/browser-sdk/pull/3928)) [FLAGGING]
- 👷 fix check-release script to ignore sub-packages ([#3925](https://github.com/DataDog/browser-sdk/pull/3925))
- 👷 Update github/codeql-action action to v4 ([#3919](https://github.com/DataDog/browser-sdk/pull/3919))
- 👷 Update dependency eslint-plugin-jsdoc to v61 ([#3918](https://github.com/DataDog/browser-sdk/pull/3918))
- 👷 Update dependency chrome-webstore-upload to v4 ([#3920](https://github.com/DataDog/browser-sdk/pull/3920))
- 👷 Lock file maintenance ([#3909](https://github.com/DataDog/browser-sdk/pull/3909))
- 👷 Update all non-major dependencies ([#3896](https://github.com/DataDog/browser-sdk/pull/3896))
- ✅ fix flaky test ([#3902](https://github.com/DataDog/browser-sdk/pull/3902))
- 🏷️ update rum-events-format ([#3923](https://github.com/DataDog/browser-sdk/pull/3923)) [FLAGGING]
- ⚗️ encode cookie options in cookie value ([#3905](https://github.com/DataDog/browser-sdk/pull/3905)) [FLAGGING]

## v6.22.0

**Public Changes:**

- ✨ enable rum profiler compression when possible ([#3861](https://github.com/DataDog/browser-sdk/pull/3861)) [FLAGGING]
- ✨ [RUM-11434] add support for GraphQL request ([#3891](https://github.com/DataDog/browser-sdk/pull/3891)) [FLAGGING]
- 🐛 Fix react-router peer dependency ([#3892](https://github.com/DataDog/browser-sdk/pull/3892))
- 🔥 enforce allowedTrackingOrigin config when initializing the SDK from an extension ([#3885](https://github.com/DataDog/browser-sdk/pull/3885)) [FLAGGING]

**Internal Changes:**

- 👷 Lock file maintenance ([#3899](https://github.com/DataDog/browser-sdk/pull/3899))
- 👷 Update dependency @playwright/test to v1.55.1 ([#3897](https://github.com/DataDog/browser-sdk/pull/3897))
- 👷 Update dependency lerna to v9 ([#3898](https://github.com/DataDog/browser-sdk/pull/3898))
- 👷 Update dependency @playwright/test to v1.55.0 ([#3798](https://github.com/DataDog/browser-sdk/pull/3798))
- 👷 Update all non-major dependencies ([#3878](https://github.com/DataDog/browser-sdk/pull/3878))
- 👷 Update dependency eslint-plugin-jsdoc to v60 ([#3880](https://github.com/DataDog/browser-sdk/pull/3880))
- 👷 Lock file maintenance ([#3881](https://github.com/DataDog/browser-sdk/pull/3881))
- 🎨 [PANA-4398] Convert SerializeOptions#parentNodePrivacyLevel into a normal function argument ([#3893](https://github.com/DataDog/browser-sdk/pull/3893))
- 🎨 [PANA-4372] Explicitly scope serialization state ([#3887](https://github.com/DataDog/browser-sdk/pull/3887))
- 🎨 [PANA-4378] Eliminate need for getTextContent's ignoreWhiteSpace option ([#3889](https://github.com/DataDog/browser-sdk/pull/3889))
- 🔊 delay the session cookie debug telemetry date ([#3895](https://github.com/DataDog/browser-sdk/pull/3895)) [FLAGGING]
- update description ([#3900](https://github.com/DataDog/browser-sdk/pull/3900)) [FLAGGING]
- Remove ff for graphql tracking ([#3886](https://github.com/DataDog/browser-sdk/pull/3886)) [FLAGGING]
- 👥 [PANA-4375] Transfer replay code to session-replay-sdk team in CODEOWNERS ([#3888](https://github.com/DataDog/browser-sdk/pull/3888))

## v6.21.2

**Public Changes:**

- 🐛 [RUM-11596] fix cookie domain within pages with empty location ([#3866](https://github.com/DataDog/browser-sdk/pull/3866)) [FLAGGING]
- 🐛 add missing ddtags to telemetry events ([#3873](https://github.com/DataDog/browser-sdk/pull/3873)) [FLAGGING]
- 🐛[RUM-11247] Pass down error stack to isAllowedTrackingOrigins ([#3824](https://github.com/DataDog/browser-sdk/pull/3824)) [FLAGGING]
- 🐛 improve condition to worker flag ([#3870](https://github.com/DataDog/browser-sdk/pull/3870)) [FLAGGING]

**Internal Changes:**

- 👷 Pr comment markdown table alignment ([#3876](https://github.com/DataDog/browser-sdk/pull/3876))
- [devext] fix `yarn dev` command ([#3872](https://github.com/DataDog/browser-sdk/pull/3872))

## v6.21.1

**Public Changes:**

- 📝 adjust Public Api and Init configuration categories ([#3855](https://github.com/DataDog/browser-sdk/pull/3855)) [FLAGGING]

**Internal Changes:**

- 👷[RUM-11488] enforce specifying an expiration date for temporary telemetry ([#3825](https://github.com/DataDog/browser-sdk/pull/3825)) [FLAGGING]
- 👷 Lock file maintenance ([#3864](https://github.com/DataDog/browser-sdk/pull/3864))
- 👷🐛[performance] fix reporting on main branch ([#3868](https://github.com/DataDog/browser-sdk/pull/3868))
- 👷 [mob-session] make `test-performances` more resilient ([#3862](https://github.com/DataDog/browser-sdk/pull/3862))
- 👷 Update dependency lerna to v8.2.4 ([#3863](https://github.com/DataDog/browser-sdk/pull/3863))
- 👷🐛 fix `create-github-release` ([#3857](https://github.com/DataDog/browser-sdk/pull/3857))
- 🔧 ignore internal Docker package ([#3865](https://github.com/DataDog/browser-sdk/pull/3865))
- 🔊 [RUM-11233] collect remote configuration metrics ([#3779](https://github.com/DataDog/browser-sdk/pull/3779)) [FLAGGING]
- Remove extra url data collected in telemetry ([#3867](https://github.com/DataDog/browser-sdk/pull/3867)) [FLAGGING]

## v6.21.0

**Public Changes:**

- ✨ [RUM-9181] Service Worker support for Logs ([#3769](https://github.com/DataDog/browser-sdk/pull/3769)) [FLAGGING]
- ✨ [RUM-10146] implement `trackEarlyRequests` ([#3846](https://github.com/DataDog/browser-sdk/pull/3846)) [FLAGGING]

**Internal Changes:**

- 👷 when a request fails, display the response error ([#3853](https://github.com/DataDog/browser-sdk/pull/3853))
- 👷 [Performance script] fix regression on size increase warnings ([#3845](https://github.com/DataDog/browser-sdk/pull/3845))
- 🔧 configure renovate to wait 1 week before upgrading dependencies ([#3850](https://github.com/DataDog/browser-sdk/pull/3850))
- 👷 [RUM Profiler] send view names as event attributes ([#3851](https://github.com/DataDog/browser-sdk/pull/3851))
- 🐛 [PANA-4236] Fix flaky startRecorderInitTelemetry test ([#3852](https://github.com/DataDog/browser-sdk/pull/3852))

## v6.20.0

**Public Changes:**

- ✨ [RUM-11701] Add unity as a source override ([#3838](https://github.com/DataDog/browser-sdk/pull/3838)) [FLAGGING]
- ✨⚗️[RUM-11398] Add feature operation step vital APIs ([#3804](https://github.com/DataDog/browser-sdk/pull/3804)) [FLAGGING]
- ✨[RUM-10962][Remote config] support js strategy ([#3766](https://github.com/DataDog/browser-sdk/pull/3766))

**Internal Changes:**

- 👷 Update dependency eslint-plugin-jsdoc to v57 ([#3842](https://github.com/DataDog/browser-sdk/pull/3842))
- 👷 Update all non-major dependencies ([#3840](https://github.com/DataDog/browser-sdk/pull/3840))
- 👷 Lock file maintenance ([#3843](https://github.com/DataDog/browser-sdk/pull/3843))
- 👷 Lock file maintenance ([#3831](https://github.com/DataDog/browser-sdk/pull/3831))
- 👷 Update dependency eslint-plugin-unicorn to v61 ([#3830](https://github.com/DataDog/browser-sdk/pull/3830))
- 👷 Update actions/upload-pages-artifact action to v4 ([#3829](https://github.com/DataDog/browser-sdk/pull/3829))
- 👷 Update actions/stale action to v10 ([#3828](https://github.com/DataDog/browser-sdk/pull/3828))
- 👷 Update actions/setup-node action to v5 ([#3827](https://github.com/DataDog/browser-sdk/pull/3827))
- 👷 Update all non-major dependencies ([#3826](https://github.com/DataDog/browser-sdk/pull/3826))
- 👷 Fix Octo release policy ([#3821](https://github.com/DataDog/browser-sdk/pull/3821))
- ✅ fix flaky test ([#3837](https://github.com/DataDog/browser-sdk/pull/3837)) [FLAGGING]
- ✅ improve format validation error output ([#3834](https://github.com/DataDog/browser-sdk/pull/3834))
- 🔊 add telemetry for unexpected session id changes ([#3815](https://github.com/DataDog/browser-sdk/pull/3815)) [FLAGGING]
- 🏷️ update rum-events-format ([#3847](https://github.com/DataDog/browser-sdk/pull/3847)) [FLAGGING]
- ⚗️ [RUM-11434] GraphQL support ([#3805](https://github.com/DataDog/browser-sdk/pull/3805)) [FLAGGING]
- ♻️ improve browser extension e2e tests ([#3823](https://github.com/DataDog/browser-sdk/pull/3823))
- 🚨 add a lint rule to forbid `declare global` usage ([#3836](https://github.com/DataDog/browser-sdk/pull/3836))
- 🔉 report missing configuration options ([#3832](https://github.com/DataDog/browser-sdk/pull/3832)) [FLAGGING]
- ci: bump slack-notifier to v3-sdm ([#3809](https://github.com/DataDog/browser-sdk/pull/3809))
- [RUM-10415] [alt] add privacy allowlist support treewalker ([#3803](https://github.com/DataDog/browser-sdk/pull/3803)) [FLAGGING]

## v6.19.0

**Public Changes:**

- ✨[RUM-10962][Remote config] support dynamic options ([#3743](https://github.com/DataDog/browser-sdk/pull/3743))
- 🐛 [PANA-3960] Allow more queued request data for better session replay reliability ([#3807](https://github.com/DataDog/browser-sdk/pull/3807)) [FLAGGING]
- 🐛 [RUM-11439] Fix deflate encoder sending data twice in some cases ([#3806](https://github.com/DataDog/browser-sdk/pull/3806))

**Internal Changes:**

- ✨ [RUM-10044] Support for overriding the source ([#3659](https://github.com/DataDog/browser-sdk/pull/3659)) [FLAGGING]
- 🐛 Fix playwright version in BrowserStack to match package.json ([#3810](https://github.com/DataDog/browser-sdk/pull/3810))
- 👷 Lock file maintenance ([#3785](https://github.com/DataDog/browser-sdk/pull/3785))
- 👷 Update all non-major dependencies ([#3782](https://github.com/DataDog/browser-sdk/pull/3782)) [FLAGGING]
- 👷 Update actions/checkout action to v5 ([#3783](https://github.com/DataDog/browser-sdk/pull/3783))
- 👷 Update dependency eslint-plugin-jsdoc to v54 ([#3784](https://github.com/DataDog/browser-sdk/pull/3784))
- 👷 Fix create-github-release job ([#3799](https://github.com/DataDog/browser-sdk/pull/3799))
- 🔧 👷 convert webpack configuration files to TS, improve overall TS config ([#3797](https://github.com/DataDog/browser-sdk/pull/3797)) [FLAGGING]
- 🔊[RUM-11233] add `remote_configuration_id` to configuration telemetry ([#3778](https://github.com/DataDog/browser-sdk/pull/3778)) [FLAGGING]

## v6.18.1

**Public Changes:**

- 🐛 Support error.dd_context for addReactError API ([#3791](https://github.com/DataDog/browser-sdk/pull/3791))

**Internal Changes:**

- ✨⚗️ [RUM-10146] implement early request collection ([#3740](https://github.com/DataDog/browser-sdk/pull/3740)) [FLAGGING]
- 👷 [RUM-11361] Replace github PAT by using dd octo ([#3725](https://github.com/DataDog/browser-sdk/pull/3725))
- 👷 [RUM-11361] Fix read octo policy ([#3789](https://github.com/DataDog/browser-sdk/pull/3789))
- 👷 [RUM-11361] Add octo policies ([#3787](https://github.com/DataDog/browser-sdk/pull/3787))
- 👷‍♀️ [RUM-11139] Improve textual content extraction for action names ([#3759](https://github.com/DataDog/browser-sdk/pull/3759)) [FLAGGING]
- 👷 add `consistent-type-specifier-style: 'prefer-top-level'` eslint rule ([#3780](https://github.com/DataDog/browser-sdk/pull/3780))
- 👷 Lock file maintenance ([#3772](https://github.com/DataDog/browser-sdk/pull/3772))
- 🔧 Rename state.yml to stale.yml ([#3781](https://github.com/DataDog/browser-sdk/pull/3781))
- 🎨 [PANA-3877] Consolidate sample rates for replay telemetry ([#3795](https://github.com/DataDog/browser-sdk/pull/3795))
- ✅ [RUM-10146] mock global performance buffer when mocking PerformanceObserver ([#3752](https://github.com/DataDog/browser-sdk/pull/3752))
- 🔊[PANA-3819] Add telemetry for recorder initialization ([#3793](https://github.com/DataDog/browser-sdk/pull/3793))
- 🔊[PANA-3818] Add telemetry for DOM serialization performance ([#3792](https://github.com/DataDog/browser-sdk/pull/3792))
- 🔊[PANA-3817] Add telemetry for initial view metrics ([#3788](https://github.com/DataDog/browser-sdk/pull/3788))
- ⚡♻️ simplify replica ([#3552](https://github.com/DataDog/browser-sdk/pull/3552)) [FLAGGING]
- ♻️ use exclicit resource management for octo tokens ([#3790](https://github.com/DataDog/browser-sdk/pull/3790))
- Pin GitHub Actions ([#3786](https://github.com/DataDog/browser-sdk/pull/3786))

## v6.18.0

**Public Changes:**

- ✨[RUM-10960][Remote config] add support for new static fields ([#3731](https://github.com/DataDog/browser-sdk/pull/3731))
- 🐛 [RUM-REACT] Fix react V7 import and add E2E test ([#3758](https://github.com/DataDog/browser-sdk/pull/3758))
- 🐛 [RUM Profiler] Fix discrepancy on view-id correlation ([#3776](https://github.com/DataDog/browser-sdk/pull/3776))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#3771](https://github.com/DataDog/browser-sdk/pull/3771))
- 👷 remove watch_cookie_without_lock experimental feature flag ([#3773](https://github.com/DataDog/browser-sdk/pull/3773)) [FLAGGING]
- 👷 Bump chrome to 139.0.7258.66-1 ([#3764](https://github.com/DataDog/browser-sdk/pull/3764))
- 👷 Update all non-major dependencies ([#3753](https://github.com/DataDog/browser-sdk/pull/3753)) [FLAGGING]
- 🔊 Add Url Extension Telemetry ([#3768](https://github.com/DataDog/browser-sdk/pull/3768)) [FLAGGING]

## v6.17.0

**Public Changes:**

- ✨ don't write lock to cookie for read only operation ([#3728](https://github.com/DataDog/browser-sdk/pull/3728)) [FLAGGING]
- ✨ [FFL-450] Add support for exposures track ([#3738](https://github.com/DataDog/browser-sdk/pull/3738)) [FLAGGING]
- ✨[RUM-10825] Add hot-reload to developer-extension ([#3687](https://github.com/DataDog/browser-sdk/pull/3687))
- 📝 Reference the api reference ([#3739](https://github.com/DataDog/browser-sdk/pull/3739))
- 📝 Typedoc setup and theme ([#3676](https://github.com/DataDog/browser-sdk/pull/3676))

**Internal Changes:**

- 👷 Update dependency eslint-plugin-jsdoc to v52 ([#3755](https://github.com/DataDog/browser-sdk/pull/3755))
- 👷 Lock file maintenance ([#3757](https://github.com/DataDog/browser-sdk/pull/3757))
- 👷 Allow `merge-into-stating` CI job to fail ([#3750](https://github.com/DataDog/browser-sdk/pull/3750))
- 👷 🏷️ `scripts/` TS migration ([#3732](https://github.com/DataDog/browser-sdk/pull/3732)) [FLAGGING]
- 👷 add a stale issue workflow ([#3707](https://github.com/DataDog/browser-sdk/pull/3707))
- 👷 Update dependency eslint-plugin-unicorn to v60 ([#3734](https://github.com/DataDog/browser-sdk/pull/3734))
- 👷 Update all non-major dependencies ([#3704](https://github.com/DataDog/browser-sdk/pull/3704)) [FLAGGING]
- 👷add back html coverage ([#3741](https://github.com/DataDog/browser-sdk/pull/3741))
- 👷 Update actions/configure-pages action to v5 ([#3733](https://github.com/DataDog/browser-sdk/pull/3733))
- 👷 hide tag sanitization console warning in unit tests ([#3736](https://github.com/DataDog/browser-sdk/pull/3736))
- 👷 Update dependency webpack-cli to v6 ([#3735](https://github.com/DataDog/browser-sdk/pull/3735))
- 👷 Lock file maintenance ([#3705](https://github.com/DataDog/browser-sdk/pull/3705))
- 👷 First deploy for api reference + fix yaml ([#3727](https://github.com/DataDog/browser-sdk/pull/3727))
- 👷 fix coverage report directory ([#3737](https://github.com/DataDog/browser-sdk/pull/3737))
- Revert "👷 hide tag sanitization console warning in unit tests" [FLAGGING]
- 👷 hide tag sanitization console warning in unit tests [FLAGGING]
- 👷 upload code coverage report to datadog ([#3710](https://github.com/DataDog/browser-sdk/pull/3710))
- 👷 Add more telemetry debug for cookie configuration ([#3709](https://github.com/DataDog/browser-sdk/pull/3709)) [FLAGGING]
- ✅ [Remote config] add a remote config e2e scenario ([#3721](https://github.com/DataDog/browser-sdk/pull/3721))
- 🔊 [RUM-11144] Apply telemetry context to early telemetry message ([#3745](https://github.com/DataDog/browser-sdk/pull/3745)) [FLAGGING]
- ⚗ [PANA-3411] Add telemetry for session replay reliability ([#3688](https://github.com/DataDog/browser-sdk/pull/3688)) [FLAGGING]
- ♻️ use fetch to retrieve remote configuration ([#3723](https://github.com/DataDog/browser-sdk/pull/3723)) [FLAGGING]
- ♻️ Move customer context from assembly to collection ([#3681](https://github.com/DataDog/browser-sdk/pull/3681))

## v6.16.0

**Public Changes:**

- Revert "✨ don't write lock to cookie for read only operation ([#3652](https://github.com/DataDog/browser-sdk/pull/3652))" ([#3719](https://github.com/DataDog/browser-sdk/pull/3719)) [FLAGGING]
- ✨ [RUM-8313] Remove URL polyfill and retrieve native URL constructor ([#3682](https://github.com/DataDog/browser-sdk/pull/3682)) [FLAGGING]

**Internal Changes:**

- 👷 bump playwright to match browserStack version ([#3714](https://github.com/DataDog/browser-sdk/pull/3714))
- Add telemetry to isUnsupportedExtensionEnvironment warning ([#3717](https://github.com/DataDog/browser-sdk/pull/3717)) [FLAGGING]
- Bump OS and device version, and fix the spec ([#3716](https://github.com/DataDog/browser-sdk/pull/3716))

## v6.15.0

**Public Changes:**

- ✨ [PANA-3449] Apply separate event limits for different kinds of telemetry ([#3692](https://github.com/DataDog/browser-sdk/pull/3692)) [FLAGGING]
- ✨ [RUM-10006] add tagging capabilities to loggers in the Logs SDK ([#3616](https://github.com/DataDog/browser-sdk/pull/3616)) [FLAGGING]
- 🐛 prevent log reporting after consent revocation ([#3680](https://github.com/DataDog/browser-sdk/pull/3680)) [FLAGGING]
- 📝 [RUM-10899] Add API reference using typedoc ([#3677](https://github.com/DataDog/browser-sdk/pull/3677)) [FLAGGING]

**Internal Changes:**

- 👷 reduce the number of concurrent workers used by playwright ([#3706](https://github.com/DataDog/browser-sdk/pull/3706))
- 👷 simplify test apps build ([#3702](https://github.com/DataDog/browser-sdk/pull/3702))
- 👷 use SIGKILL instead of SIGTERM to kill child jobs ([#3699](https://github.com/DataDog/browser-sdk/pull/3699))
- 👷 use our own `deepClone` method instead of `structuredClone` ([#3700](https://github.com/DataDog/browser-sdk/pull/3700))
- 👷 Add cookie options to telemetry debug ([#3693](https://github.com/DataDog/browser-sdk/pull/3693)) [FLAGGING]
- ♻️ [Remote config] use types from JSON schema ([#3694](https://github.com/DataDog/browser-sdk/pull/3694)) [FLAGGING]
- Bump device version in unit tests ([#3703](https://github.com/DataDog/browser-sdk/pull/3703))
- [RUM Profiler] fix unit test, remove RegExp lookbehind ([#3701](https://github.com/DataDog/browser-sdk/pull/3701))

## v6.14.0

**Public Changes:**

- ✨ [RUM-10145] collect errors on module evaluation ([#3622](https://github.com/DataDog/browser-sdk/pull/3622)) [FLAGGING]
- ✨ don't write lock to cookie for read only operation ([#3652](https://github.com/DataDog/browser-sdk/pull/3652)) [FLAGGING]
- ✨ [RUM-10223] Add locale and timezone data to view event ([#3598](https://github.com/DataDog/browser-sdk/pull/3598)) [FLAGGING]
- 🐛 Allow service and version to be modifiable for long_task and vital events ([#3691](https://github.com/DataDog/browser-sdk/pull/3691))
- 🐛 [PANA-3447] Don't send customer data telemetry for any batch with no RUM events ([#3689](https://github.com/DataDog/browser-sdk/pull/3689))
- 🏷️ add ap2 site to TypeScript types ([#3672](https://github.com/DataDog/browser-sdk/pull/3672)) [FLAGGING]

**Internal Changes:**

- 👷 simplify test apps build ([#3702](https://github.com/DataDog/browser-sdk/pull/3702))
- 👷 use SIGKILL instead of SIGTERM to kill child jobs ([#3699](https://github.com/DataDog/browser-sdk/pull/3699))
- 👷 use our own `deepClone` method instead of `structuredClone` ([#3700](https://github.com/DataDog/browser-sdk/pull/3700))
- 👷 Add cookie options to telemetry debug ([#3693](https://github.com/DataDog/browser-sdk/pull/3693)) [FLAGGING]
- 👷 Update all non-major dependencies ([#3673](https://github.com/DataDog/browser-sdk/pull/3673)) [FLAGGING]
- 👷 Lock file maintenance ([#3675](https://github.com/DataDog/browser-sdk/pull/3675))
- 👷 fix `yarn test` and `yarn test:unit:watch` commands ([#3684](https://github.com/DataDog/browser-sdk/pull/3684))
- 👷 fix `yarn test` and `yarn test:unit:watch` commands ([#3683](https://github.com/DataDog/browser-sdk/pull/3683))
- 👷 Update Node.js to v24 ([#3522](https://github.com/DataDog/browser-sdk/pull/3522)) [FLAGGING]
- 👷‍♀️ [devx] Add cursor rules to improve testing experience ([#3662](https://github.com/DataDog/browser-sdk/pull/3662))
- 👷 add `--spec` option to `yarn test:unit` ([#3678](https://github.com/DataDog/browser-sdk/pull/3678))
- 👷 add `step-7_` prefix to `create-github-release` ci job ([#3668](https://github.com/DataDog/browser-sdk/pull/3668))
- 👷 ignore @playwright/test updates ([#3666](https://github.com/DataDog/browser-sdk/pull/3666))
- ♻️ [Remote config] use types from JSON schema ([#3694](https://github.com/DataDog/browser-sdk/pull/3694)) [FLAGGING]
- Bump device version in unit tests ([#3703](https://github.com/DataDog/browser-sdk/pull/3703))
- [RUM Profiler] fix unit test, remove RegExp lookbehind ([#3701](https://github.com/DataDog/browser-sdk/pull/3701))
- ♻️ [RUM-10900] Introduce assemble telemetry hook ([#3685](https://github.com/DataDog/browser-sdk/pull/3685)) [FLAGGING]
- ♻️ Enforce using interface over type ([#3686](https://github.com/DataDog/browser-sdk/pull/3686)) [FLAGGING]
- [RUM Profiler] add default view names to profiles ([#3669](https://github.com/DataDog/browser-sdk/pull/3669))

## v6.13.0

**Public Changes:**

- 🐛 [RUM-146] Modify label behavior in dead click logic ([#3642](https://github.com/DataDog/browser-sdk/pull/3642))
- ✨ [RUM Profiler] Sticky sampling based on session ([#3661](https://github.com/DataDog/browser-sdk/pull/3661))

**Internal Changes:**

- 👷 [RUM-9918] add a node version check ([#3663](https://github.com/DataDog/browser-sdk/pull/3663))
- 👷 Update dependency eslint-plugin-jsdoc to v51 ([#3636](https://github.com/DataDog/browser-sdk/pull/3636))
- 👷 Update actions/checkout action to v4 ([#3565](https://github.com/DataDog/browser-sdk/pull/3565))
- 👷 Lock file maintenance ([#3540](https://github.com/DataDog/browser-sdk/pull/3540))
- 👷 Update all non-major dependencies ([#3635](https://github.com/DataDog/browser-sdk/pull/3635))
- 👷 [RUM-9218] Adjust E2E setup to use cross-origin URLs for loading CDN bundles ([#3657](https://github.com/DataDog/browser-sdk/pull/3657))
- 👷 Bump chrome to 138.0.7204.49-1 ([#3658](https://github.com/DataDog/browser-sdk/pull/3658))
- ♻️ [RUM-10005] Exposes `addEvent` instead of `strategy` to plugins ([#3567](https://github.com/DataDog/browser-sdk/pull/3567)) [FLAGGING]
- ♻️ [RUM-10407] Use hooks for Logs SDK to decouple session ([#3643](https://github.com/DataDog/browser-sdk/pull/3643))
- 👷 [RUM Profiler] Add `_dd.profiling` context to Long Task and View events ([#3583](https://github.com/DataDog/browser-sdk/pull/3583))

## v6.12.3

**Plublic Changes:**

- 🐛fix: skip unwanted stackframe on custom errors for faulty browsers ([#3555](https://github.com/DataDog/browser-sdk/pull/3555)) [FLAGGING]
- 🐛🍒 [RUM-10101] Persist session cookie to one year when opt-in anonymous user tracking ([#3559](https://github.com/DataDog/browser-sdk/pull/3559)) ([#3654](https://github.com/DataDog/browser-sdk/pull/3654)) [FLAGGING]

## v6.12.2

**Public Changes:**

- 🐛 ignore init() if Synthetics will inject its own instance of RUM ([#3649](https://github.com/DataDog/browser-sdk/pull/3649))

**Internal Changes:**

- 👷 reduce playwright workers to improve reliability ([#3650](https://github.com/DataDog/browser-sdk/pull/3650))
- 🔊 add cookie data in debug logs ([#3647](https://github.com/DataDog/browser-sdk/pull/3647)) [FLAGGING]

## v6.12.1

**Public Changes:**

- 🐛 [RUM-10366] mitigate cookie dead lock ([#3637](https://github.com/DataDog/browser-sdk/pull/3637))

**Internal Changes:**

- 🔧 create a GitHub release when deploying ([#3644](https://github.com/DataDog/browser-sdk/pull/3644))
- ♻️ [RUM-10311] Use hooks for Logs SDK to decouple user ([#3620](https://github.com/DataDog/browser-sdk/pull/3620)) [FLAGGING]

## v6.12.0

**Public Changes:**

- ✨[RUM Profiler] remove profiling experimental flag ([#3639](https://github.com/DataDog/browser-sdk/pull/3639)) [FLAGGING]

**Internal Changes:**

- 👷 fix typecheck issue + increase base tsconfig coverage ([#3625](https://github.com/DataDog/browser-sdk/pull/3625))
- 🔊 [IR-39238] Add session diagnostic telemetry and improve configuration timing ([#3629](https://github.com/DataDog/browser-sdk/pull/3629)) [FLAGGING]
- ♻️ [RUM-10074] Use createTest in developer extensions tests ([#3628](https://github.com/DataDog/browser-sdk/pull/3628))
- Update changelog-to-confluence: Update secret names, name of page being published ([#3631](https://github.com/DataDog/browser-sdk/pull/3631))

## v6.11.0

**Public Changes:**

- ✨ [RUM-7213] DOM mutation ignoring ([#3606](https://github.com/DataDog/browser-sdk/pull/3606)) [FLAGGING]

**Internal Changes:**

- 👷 Update all non-major dependencies ([#3615](https://github.com/DataDog/browser-sdk/pull/3615))
- 👷 Configure devflow integration branch ([#3619](https://github.com/DataDog/browser-sdk/pull/3619))
- 👷[RUM-9996] move ap2 deployment to minor dcs ([#3601](https://github.com/DataDog/browser-sdk/pull/3601))
- 👷 fix update-branch script success condition ([#3612](https://github.com/DataDog/browser-sdk/pull/3612))
- 👌 [RUM-10290] Remove built extensions from ignored in eslint.config ([#3609](https://github.com/DataDog/browser-sdk/pull/3609))
- 👷 [Events] Add `_dd.sdk_name` to common context ([#3611](https://github.com/DataDog/browser-sdk/pull/3611)) [FLAGGING]
- 🔈 [RUM-10284] collect telemetry before starting the session manager ([#3602](https://github.com/DataDog/browser-sdk/pull/3602)) [FLAGGING]

## v6.10.1

**Public Changes:**

- Revert "🐛 [RUM-10101] Persist session cookie to one year when opt-in anonymous user tracking ([#3559](https://github.com/DataDog/browser-sdk/pull/3559))" ([#3608](https://github.com/DataDog/browser-sdk/pull/3608)) [FLAGGING]

**Internal Changes:**

- 👷release: do not try to update lockfiles of ignore app ([#3600](https://github.com/DataDog/browser-sdk/pull/3600))
- ♻️ [RUM-10256] Use hooks for Logs SDK to decouple global context ([#3594](https://github.com/DataDog/browser-sdk/pull/3594)) [FLAGGING]

## v6.10.0

**Public Changes:**

- ✨[RUM-9915] add `allowedTrackingOrigins` for Extensions ([#3517](https://github.com/DataDog/browser-sdk/pull/3517)) [FLAGGING]

**Internal Changes:**

- 👷 move testing extensions folder ([#3595](https://github.com/DataDog/browser-sdk/pull/3595))
- 👷 [RUM-9996] configure ap2 monitor check + sourcemap upload
- 👷 Update all non-major dependencies ([#3589](https://github.com/DataDog/browser-sdk/pull/3589))
- 🔧 update yarn version to 4.9.1 in package.json ([#3591](https://github.com/DataDog/browser-sdk/pull/3591))
- ♻️ [RUM-10238] Use hooks for Logs SDK to decouple account ([#3590](https://github.com/DataDog/browser-sdk/pull/3590)) [FLAGGING]
- ⚗ Interim integration instructions/script for unpublished flagging npm package. ([#3585](https://github.com/DataDog/browser-sdk/pull/3585)) [FLAGGING]

## v6.9.0

**Public Changes:**

- ✨ use error.dd_context when logging an error ([#3562](https://github.com/DataDog/browser-sdk/pull/3562))
- ✨[RUM-260] Support bfcache restore for web vitals ([#3527](https://github.com/DataDog/browser-sdk/pull/3527)) [FLAGGING]
- 🐛 [RUM-10002] Verify the document was not hidden while loading ([#3573](https://github.com/DataDog/browser-sdk/pull/3573))
- 🐛 [RUM-9987] Bump attribute data url limit to 1Mb ([#3551](https://github.com/DataDog/browser-sdk/pull/3551))
- 🔥 🐛 fix Next.js 12 + swcMinify compatibility ([#3577](https://github.com/DataDog/browser-sdk/pull/3577)) [FLAGGING]
- 📝 update bundle list ([#3572](https://github.com/DataDog/browser-sdk/pull/3572))

**Internal Changes:**

- 👷 Bump chrome to 137.0.7151.55-1 ([#3578](https://github.com/DataDog/browser-sdk/pull/3578))
- ✅ Automatic mock clock cleanup ([#3581](https://github.com/DataDog/browser-sdk/pull/3581)) [FLAGGING]
- ✅ Fix usage of non-existent configuration options in remoteConfiguration.spec.ts ([#3576](https://github.com/DataDog/browser-sdk/pull/3576))
- 🐛 [RUM Profiler] Simplify & fix logic for Long Task registry ([#3569](https://github.com/DataDog/browser-sdk/pull/3569))

## v6.8.0

**Public Changes:**

- ✨ [RUM-10010] Send the user, account and session using the trace baggage header ([#3547](https://github.com/DataDog/browser-sdk/pull/3547)) [FLAGGING]
- 🐛 [RUM-10101] Persist session cookie to one year when opt-in anonymous user tracking ([#3559](https://github.com/DataDog/browser-sdk/pull/3559)) [FLAGGING]
- 🐛 [devext] synchronize network rules on extension start ([#3560](https://github.com/DataDog/browser-sdk/pull/3560))
- ⚡️ [RUM-10104] avoid polling the cookie for `ciVisibilityContext` ([#3561](https://github.com/DataDog/browser-sdk/pull/3561)) [FLAGGING]

**Internal Changes:**

- 👷 [FFL-23] Create datadog-flagging package ([#3553](https://github.com/DataDog/browser-sdk/pull/3553)) [FLAGGING]
- 👷️ [RUM-9996] fix internal source maps upload for root upload type ([#3544](https://github.com/DataDog/browser-sdk/pull/3544))
- 👷 Update all non-major dependencies ([#3539](https://github.com/DataDog/browser-sdk/pull/3539))
- 🔧 add flagging path to tsconfig ([#3566](https://github.com/DataDog/browser-sdk/pull/3566))
- 🔧 apply sourcemaps to unit tests common chunk ([#3545](https://github.com/DataDog/browser-sdk/pull/3545))
- Add Workflow: Changelog To Confluence ([#3546](https://github.com/DataDog/browser-sdk/pull/3546))
- ♻️ [RUM-9990] Use hooks for Logs SDK to decouple rumInternalContext ([#3537](https://github.com/DataDog/browser-sdk/pull/3537)) [FLAGGING]
- ⚗ [RUM-7213] DOM mutation ignoring ([#3276](https://github.com/DataDog/browser-sdk/pull/3276)) [FLAGGING]

## v6.7.0

**Public Changes:**

- ✨ Allow overriding service and version for views events in beforeSend ([#3530](https://github.com/DataDog/browser-sdk/pull/3530))
- ✨ Add developer extension support for replay sandbox local development ([#3511](https://github.com/DataDog/browser-sdk/pull/3511))
- 🐛 [RUM-9738] quickfix switchToAbsoluteUrl ([#3518](https://github.com/DataDog/browser-sdk/pull/3518))
- 📝 mention missing `compressIntakeRequests` support in rum-slim readme ([#3531](https://github.com/DataDog/browser-sdk/pull/3531))

**Internal Changes:**

- 👷️[RUM-9996] Support deployment for ap2 datacenter ([#3538](https://github.com/DataDog/browser-sdk/pull/3538))
- 👷 Lock file maintenance ([#3526](https://github.com/DataDog/browser-sdk/pull/3526))
- 👷️enable renovate `lockFileMaintenance` ([#3525](https://github.com/DataDog/browser-sdk/pull/3525))
- 👷️Bump nx resolution ([#3523](https://github.com/DataDog/browser-sdk/pull/3523))
- 👷 Update mantine monorepo to v8 ([#3521](https://github.com/DataDog/browser-sdk/pull/3521))
- 👷 Update all non-major dependencies ([#3520](https://github.com/DataDog/browser-sdk/pull/3520))
- 👷 Update all non-major dependencies ([#3515](https://github.com/DataDog/browser-sdk/pull/3515))
- 👷 Update dependency eslint-plugin-unicorn to v59 ([#3504](https://github.com/DataDog/browser-sdk/pull/3504))
- 👷 Update all non-major dependencies ([#3503](https://github.com/DataDog/browser-sdk/pull/3503))
- 🔧 [RUM-9766] include bundle chunks in NPM packages ([#3513](https://github.com/DataDog/browser-sdk/pull/3513))
- Add dd trusted to extension visibilityChange events ([#3536](https://github.com/DataDog/browser-sdk/pull/3536))
- ♻️ [RUM-9614] Decouple default context from assembly using hooks ([#3498](https://github.com/DataDog/browser-sdk/pull/3498))
- [RUM Profiler] Use clocks for start/end time ([#3510](https://github.com/DataDog/browser-sdk/pull/3510))
- ⚗ Add experimental feature flag to enable intake request tracking ([#3509](https://github.com/DataDog/browser-sdk/pull/3509))
- Bump replay sandbox to 0.119.0 ([#3508](https://github.com/DataDog/browser-sdk/pull/3508))
- ♻️ [RUM-9667] refactor stack trace computation ([#3499](https://github.com/DataDog/browser-sdk/pull/3499))

## v6.6.4

**Public Changes:**

- ✨ Add publicPath configuration to webpack setups ([#3488](https://github.com/DataDog/browser-sdk/pull/3488))
- ✨ Allow to retrieve records in the developer-extension Replay tab ([#3482](https://github.com/DataDog/browser-sdk/pull/3482))
- ✨ [RUM-9302] Page state consolidation ([#3454](https://github.com/DataDog/browser-sdk/pull/3454))
- 🐛 [devext] fix "Use development bundle on NPM setup" ([#3502](https://github.com/DataDog/browser-sdk/pull/3502))
- 🐛 [RUM-9465] Add support for parsing Safari Wasm stack trace ([#3481](https://github.com/DataDog/browser-sdk/pull/3481))
- 🐛 Add profiler chunk URL to redirect rules and constants ([#3485](https://github.com/DataDog/browser-sdk/pull/3485))
- 🐛 Improve context properties sanitization ([#3475](https://github.com/DataDog/browser-sdk/pull/3475))

**Internal Changes:**

- 👷️scripts: extract test:e2e:init ([#3501](https://github.com/DataDog/browser-sdk/pull/3501))
- 👷 Update PR template ([#3490](https://github.com/DataDog/browser-sdk/pull/3490))
- 👷 Update dependency express to v5 ([#3473](https://github.com/DataDog/browser-sdk/pull/3473))
- 👷 Update all non-major dependencies ([#3495](https://github.com/DataDog/browser-sdk/pull/3495))
- 👷 Update all non-major dependencies ([#3472](https://github.com/DataDog/browser-sdk/pull/3472))
- 👷 Enable timestamps for GitLab CI logs in configuration ([#3462](https://github.com/DataDog/browser-sdk/pull/3462))
- 👷 Update chunk name formatting to use underscore instead of dash ([#3483](https://github.com/DataDog/browser-sdk/pull/3483))
- 👷 use dash instead of dot for joining chunk name in size stats ([#3474](https://github.com/DataDog/browser-sdk/pull/3474))
- 👷 [RUM-9370] Remove unused code ([#3470](https://github.com/DataDog/browser-sdk/pull/3470))
- 👷 add lazy loaded bundles sizes ([#3468](https://github.com/DataDog/browser-sdk/pull/3468))
- ✅ hide unexpected unit test logs ([#3486](https://github.com/DataDog/browser-sdk/pull/3486))
- ⚗️️✨️[RUM-9672] trace baggage: rename `usr` to `user` ([#3505](https://github.com/DataDog/browser-sdk/pull/3505))
- ♻️ [RUM-9549] Decouple the session context from assembly using hooks ([#3489](https://github.com/DataDog/browser-sdk/pull/3489))
- 🔥 Remove url missing telemetry ([#3497](https://github.com/DataDog/browser-sdk/pull/3497))
- ♻️trackCumulativeLayoutShift: Return the source with the biggest impacting area
- ♻️ Decouple the connectivity context from assembly using hooks ([#3494](https://github.com/DataDog/browser-sdk/pull/3494))
- ♻️ Decouple the display context from assembly using hooks ([#3493](https://github.com/DataDog/browser-sdk/pull/3493))
- [RUM-8527] remove react doc ([#3487](https://github.com/DataDog/browser-sdk/pull/3487))
- ⚗️ ✨ [RUM-8365] Propagate session id in `baggage` header ([#3430](https://github.com/DataDog/browser-sdk/pull/3430))
- ♻️ [RUM-8767] Use assembly hooks for global, user and account context ([#3457](https://github.com/DataDog/browser-sdk/pull/3457))

## v6.6.3

**Public Changes:**

- 🐛 Add missing original error for beforeSend context ([#3442](https://github.com/DataDog/browser-sdk/pull/3442))
- ⚡️ Remove customer data track for perf and bundle size ([#3393](https://github.com/DataDog/browser-sdk/pull/3393))

**Internal Changes:**

- 👷 Filter out package.json files from test/apps directory in release check script ([#3466](https://github.com/DataDog/browser-sdk/pull/3466))
- 👷 [RUM-8159] E2E test for the react integration ([#3428](https://github.com/DataDog/browser-sdk/pull/3428))
- 👷 Bump chrome to 135.0.7049.52-1 ([#3458](https://github.com/DataDog/browser-sdk/pull/3458))
- 👷 [RUM-259] update test/app to use local tarballs ([#3335](https://github.com/DataDog/browser-sdk/pull/3335))
- 👷 Update dependency eslint-plugin-unicorn to v58 ([#3452](https://github.com/DataDog/browser-sdk/pull/3452))
- 👷 Update all non-major dependencies ([#3451](https://github.com/DataDog/browser-sdk/pull/3451))
- use baggage for user.id / account.id forwarding ([#3445](https://github.com/DataDog/browser-sdk/pull/3445))
- Lazy load profiler error handling + simplify profilerAPI ([#3460](https://github.com/DataDog/browser-sdk/pull/3460))
- 🐛 Update .npmignore to include react-router 7 ([#3464](https://github.com/DataDog/browser-sdk/pull/3464))
- [RUM Profiler] Fix collection of profiles after visibility change ([#3459](https://github.com/DataDog/browser-sdk/pull/3459))
- ♻️ Refactor cookieObservable to not rely on cookieStore ([#3456](https://github.com/DataDog/browser-sdk/pull/3456))
- [RUM Profiler] Improvements around Views and Long Tasks ([#3450](https://github.com/DataDog/browser-sdk/pull/3450))
- ♻️ [RUM-9126] Decouple common contexts from rumPublicApi ([#3432](https://github.com/DataDog/browser-sdk/pull/3432))

## v6.6.2

**Public Changes:**

- 🐛 fix TypeScript 4 compatibility ([#3448](https://github.com/DataDog/browser-sdk/pull/3448))
- 🐛 [RUM-99] don't stop RUM/Replay on beforeunload ([#3406](https://github.com/DataDog/browser-sdk/pull/3406))

**Internal Changes:**

- ✨ Update TypeScript configuration for e2e tests to include 'noEmit' option ([#3437](https://github.com/DataDog/browser-sdk/pull/3437))
- 👷 Update all non-major dependencies ([#3438](https://github.com/DataDog/browser-sdk/pull/3438))
- 👌 [RUM-99] don't set views as inactive when the page is exiting ([#3446](https://github.com/DataDog/browser-sdk/pull/3446))

## v6.6.1

**Public Changes:**

- Revert "⚡️ use `import()` for lazy loading chunks ([#3399](https://github.com/DataDog/browser-sdk/pull/3399))" ([#3440](https://github.com/DataDog/browser-sdk/pull/3440))
- 📝 [RUM-7705] Add js doc about option that need to be aligned ([#3410](https://github.com/DataDog/browser-sdk/pull/3410))

## v6.6.0

**Public Changes:**

- ✨ [RUM-7387] Add user id and account id to trace header ([#3395](https://github.com/DataDog/browser-sdk/pull/3395))
- 🐛 [RUM-8606] Track First Hidden before init ([#3391](https://github.com/DataDog/browser-sdk/pull/3391))
- 🐛 [devex] fix non-string log message ([#3426](https://github.com/DataDog/browser-sdk/pull/3426))
- ⚡️ use `import()` for lazy loading chunks ([#3399](https://github.com/DataDog/browser-sdk/pull/3399))
- ⚡️ [RUM-8664] do not update customer data when value does not changes ([#3384](https://github.com/DataDog/browser-sdk/pull/3384))

**Internal Changes:**

- 👷 [RUM-105] use local dev server for local e2e tests ([#3420](https://github.com/DataDog/browser-sdk/pull/3420))
- 👷 Enable the Terser 'unsafe' option ([#3418](https://github.com/DataDog/browser-sdk/pull/3418))
- 👷 Update all non-major dependencies ([#3408](https://github.com/DataDog/browser-sdk/pull/3408))
- 👷 Enable Terser's unsafe_methods option ([#3416](https://github.com/DataDog/browser-sdk/pull/3416))
- 👷 Use four Terser passes ([#3414](https://github.com/DataDog/browser-sdk/pull/3414))
- 👷 Bump chrome to 134.0.6998.35-1 with signed commit ([#3392](https://github.com/DataDog/browser-sdk/pull/3392))
- 🔧 Update GitLab CI configuration to exclude current staging branch from performance tests ([#3425](https://github.com/DataDog/browser-sdk/pull/3425))
- ♻️ [RUM-8795] Replace XHR with Fetch for HTTP requests ([#3417](https://github.com/DataDog/browser-sdk/pull/3417))
- ⚗️[RUM Profiler] Integrate Profiler into SDK ([#3340](https://github.com/DataDog/browser-sdk/pull/3340))
- 🚨 [RUM-8945] add a rule to make sure we don't import dev deps in prod files ([#3412](https://github.com/DataDog/browser-sdk/pull/3412))

## v6.5.1

**Public Changes:**

- 🐛 fix `@datadog/browser-rum-react/react-router-vX` import ([#3405](https://github.com/DataDog/browser-sdk/pull/3405))
- 🐛 [RUM-8429] Report an error when lazy loading the recorder module fails ([#3326](https://github.com/DataDog/browser-sdk/pull/3326))

**Internal Changes:**

- 👷 Update dependency copy-webpack-plugin to v13 ([#3387](https://github.com/DataDog/browser-sdk/pull/3387))
- 👷 filter out "Layout was forced..." console warning in e2e tests on Firefox ([#3397](https://github.com/DataDog/browser-sdk/pull/3397))
- 🔧 update volta config ([#3403](https://github.com/DataDog/browser-sdk/pull/3403))
- docs: add missing JSDoc comment for beforeSend configuration option ([#3404](https://github.com/DataDog/browser-sdk/pull/3404))

## v6.5.0

**Public Changes:**

- ✨ [RUM-8622] introduce session-consistent trace sample rate ([#3381](https://github.com/DataDog/browser-sdk/pull/3381))
- 🐛 [RUM-8744] CLS tracking: provide cls `devicePixelRatio` to adjust cls rect scale ([#3389](https://github.com/DataDog/browser-sdk/pull/3389))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#3386](https://github.com/DataDog/browser-sdk/pull/3386))
- 👷 fix tags to match the test optimisation configuration attributes ([#3337](https://github.com/DataDog/browser-sdk/pull/3337))
- ✅ Clean logs in unit tests ([#3390](https://github.com/DataDog/browser-sdk/pull/3390))
- Bump serialize-javascript from 6.0.1 to 6.0.2 in /test/app ([#3383](https://github.com/DataDog/browser-sdk/pull/3383))
- ♻️ [RUM-8716] Use assembly hook for page states ([#3362](https://github.com/DataDog/browser-sdk/pull/3362))

## v6.4.0

**Public Changes:**

- ✨ [RUM-5500] React-router v7 support ([#3299](https://github.com/DataDog/browser-sdk/pull/3299))
- ✨ [RUM-7459] Collect error context from a custom Error field ([#3320](https://github.com/DataDog/browser-sdk/pull/3320))
- ✨ [RUM-7958] Deprecate setUser without required Id ([#3262](https://github.com/DataDog/browser-sdk/pull/3262))
- ✨ [RUM-7019] Add setAccount API and account in RUM events ([#3242](https://github.com/DataDog/browser-sdk/pull/3242))
- 🐛 Fix empty string for resource url in LCP ([#3378](https://github.com/DataDog/browser-sdk/pull/3378))
- 🐛 [extension] fix Vital events rendering ([#3366](https://github.com/DataDog/browser-sdk/pull/3366))

**Internal Changes:**

- 👷 remove webdriverio dependency ([#3373](https://github.com/DataDog/browser-sdk/pull/3373))
- 👷 remove unused global jasmine types ([#3374](https://github.com/DataDog/browser-sdk/pull/3374))
- 👷 Update all non-major dependencies ([#3367](https://github.com/DataDog/browser-sdk/pull/3367))
- 👷 Update dependency globals to v16 ([#3370](https://github.com/DataDog/browser-sdk/pull/3370))
- 👷 Update Node.js to v23 ([#3368](https://github.com/DataDog/browser-sdk/pull/3368))
- 👷 Update dependency eslint-plugin-unicorn to v57 ([#3369](https://github.com/DataDog/browser-sdk/pull/3369))
- 👷 format rum event format validation errors ([#3363](https://github.com/DataDog/browser-sdk/pull/3363))
- 👷 Update dependency ajv to v8 ([#3348](https://github.com/DataDog/browser-sdk/pull/3348))
- 👷 only connect to background script when the extension is actually loaded ([#3350](https://github.com/DataDog/browser-sdk/pull/3350))
- 👷 Update dependency emoji-name-map to v2 ([#3344](https://github.com/DataDog/browser-sdk/pull/3344))
- 👷 Update all non-major dependencies ([#3332](https://github.com/DataDog/browser-sdk/pull/3332))
- 👷 Update react monorepo to v19 (major) ([#3201](https://github.com/DataDog/browser-sdk/pull/3201))
- ✅ Change flush sync into act ([#3364](https://github.com/DataDog/browser-sdk/pull/3364))
- ⚗️✨ [RUM-8622] session consistent trace sampling ([#3352](https://github.com/DataDog/browser-sdk/pull/3352))
- Define an error type and message for handling stacks ([#3359](https://github.com/DataDog/browser-sdk/pull/3359))
- ♻️ [RUM-8649] Use assembly hook for feature flags ([#3353](https://github.com/DataDog/browser-sdk/pull/3353))
- ♻️ refactor npm scripts ([#3345](https://github.com/DataDog/browser-sdk/pull/3345))
- ♻️ use playwright for e2e ([#3159](https://github.com/DataDog/browser-sdk/pull/3159))
- Add modifiable field path for lcp resource_url ([#3346](https://github.com/DataDog/browser-sdk/pull/3346))
- ♻️ Use window.crypto instead of getCrypto wrapper
- 🔥 remove some workarounds related to unsupported browsers ([#3336](https://github.com/DataDog/browser-sdk/pull/3336))
- Add flag to always publish all pacakages ([#3343](https://github.com/DataDog/browser-sdk/pull/3343))
- ♻️ [RUM-8340] Use assembly hook for ci and synthetics contexts ([#3310](https://github.com/DataDog/browser-sdk/pull/3310))
- ♻️ [RUM-8319] Use assembly hook for action ([#3305](https://github.com/DataDog/browser-sdk/pull/3305))

## v6.3.0

**Public Changes:**

- ✨ Allow to modify source_url and invoker properties in LoAF script attributions ([#3325](https://github.com/DataDog/browser-sdk/pull/3325))
- ✨ GA remote configuration ([#3329](https://github.com/DataDog/browser-sdk/pull/3329))
- ✨ [RUM-4908] Add `only` Link to Facet List in Developer Extension ([#2830](https://github.com/DataDog/browser-sdk/pull/2830))
- 🐛 [RUM-8428] Make developer extension compatible with lazy loaded recorder module ([#3324](https://github.com/DataDog/browser-sdk/pull/3324))
- 🐛 Fix missing URL context ([#3323](https://github.com/DataDog/browser-sdk/pull/3323))

**Internal Changes:**

- 👷‍♀️ [RUM-8295] Change anonymous id format to uuid ([#3306](https://github.com/DataDog/browser-sdk/pull/3306))
- 👷 Update all non-major dependencies ([#3300](https://github.com/DataDog/browser-sdk/pull/3300))
- 👷 Bump chrome to 133.0.6943.53-1 ([#3321](https://github.com/DataDog/browser-sdk/pull/3321))
- 🔧✅ enable splitChunk for tests again ([#3308](https://github.com/DataDog/browser-sdk/pull/3308))
- 👷‍♀️ Remove ff for action name masking ([#3334](https://github.com/DataDog/browser-sdk/pull/3334))
- ♻️ [RUM-8123] Introduce a hook to assemble events ([#3330](https://github.com/DataDog/browser-sdk/pull/3330))
- ♻️ Custom sanitizer for Context Manager ([#3290](https://github.com/DataDog/browser-sdk/pull/3290))
- 🔥 Remove RumContext type ([#3319](https://github.com/DataDog/browser-sdk/pull/3319))

## v6.2.1

**Public Changes:**

- 🐛 [RUM-7694] - Keep more ReplayStats history to avoid wrongly marking views as having no replay ([#3318](https://github.com/DataDog/browser-sdk/pull/3318))

## v6.2.0

**Public Changes:**

- ✨ [RUM-6563] Attribute ressource URL to LCP ([#3154](https://github.com/DataDog/browser-sdk/pull/3154))
- 🐛 [RUM-8353] Throttle view context update ([#3314](https://github.com/DataDog/browser-sdk/pull/3314))
- 🐛 fix document resource duration ([#3307](https://github.com/DataDog/browser-sdk/pull/3307))

**Internal Changes:**

- ✅ fix failing skipped test ([#3309](https://github.com/DataDog/browser-sdk/pull/3309))
- 🔊 Revert hooks and add missing URL context telemetry ([#3313](https://github.com/DataDog/browser-sdk/pull/3313))
- 🔊 Add telemetry on missing URL context ([#3304](https://github.com/DataDog/browser-sdk/pull/3304))
- ⚗️Update RC to support new format and URL
- 🚨 enforce consistent type export ([#3302](https://github.com/DataDog/browser-sdk/pull/3302))
- ♻️ [RUM-8123] Introduce a hook to assemble events ([#3289](https://github.com/DataDog/browser-sdk/pull/3289))

## v6.1.0

**Public Changes:**

- ✨ Report original error from `addReactError` instead of fake rendering error ([#3293](https://github.com/DataDog/browser-sdk/pull/3293))
- ✨ [RUM-6581] Add an init parameter to chose feature flags event collection ([#3283](https://github.com/DataDog/browser-sdk/pull/3283))
- ✨ Capture previous and current rects in CLS attribution data ([#3269](https://github.com/DataDog/browser-sdk/pull/3269))
- ✨ [RUM-7572] Add get api of view specific context ([#3266](https://github.com/DataDog/browser-sdk/pull/3266))
- ✨ [RUM-6567] Generate new web vitals attribution fields ([#3251](https://github.com/DataDog/browser-sdk/pull/3251))
- 🐛 Prevent collecting the webpack ChunkLoadError ([#3280](https://github.com/DataDog/browser-sdk/pull/3280))
- ⚡️ [RUM-7650] GA delaying the viewport dimension collection ([#3248](https://github.com/DataDog/browser-sdk/pull/3248))

**Internal Changes:**

- 👷‍♀️ [RUM-7963] Add anonymous user id e2e test and cleanup ([#3268](https://github.com/DataDog/browser-sdk/pull/3268))
- 👷 fix eslint error on UNSTABLE_ReactComponentTracker case ([#3298](https://github.com/DataDog/browser-sdk/pull/3298))
- 👷 Bump chrome to 132.0.6834.110-1 ([#3296](https://github.com/DataDog/browser-sdk/pull/3296))
- 👷 various tiny fixes ([#3291](https://github.com/DataDog/browser-sdk/pull/3291))
- 👷 Update all non-major dependencies ([#3292](https://github.com/DataDog/browser-sdk/pull/3292))
- 👷 upload source maps for next major canary ([#3288](https://github.com/DataDog/browser-sdk/pull/3288))
- 👷 Update all non-major dependencies ([#3246](https://github.com/DataDog/browser-sdk/pull/3246))
- 👷 Update dependency puppeteer to v24 ([#3275](https://github.com/DataDog/browser-sdk/pull/3275))
- 👷: migrate renovate config ([#3279](https://github.com/DataDog/browser-sdk/pull/3279))
- ✅ Add e2e test for telemetry usage ([#3222](https://github.com/DataDog/browser-sdk/pull/3222))
- ✅ mitigate e2e protocol latency ([#3295](https://github.com/DataDog/browser-sdk/pull/3295))
- ✅ don't rely on segment counts on e2e tests ([#3278](https://github.com/DataDog/browser-sdk/pull/3278))
- ✅ clear identifier implementation cache between tests ([#3282](https://github.com/DataDog/browser-sdk/pull/3282))
- [React RUM] Add a ReactComponentTracker component ([#3086](https://github.com/DataDog/browser-sdk/pull/3086))
- ⬆️ Update eslint to v9 / flat config ([#3259](https://github.com/DataDog/browser-sdk/pull/3259))

## v6.0.0

See our [upgrade guide](https://docs.datadoghq.com/real_user_monitoring/guide/browser-sdk-upgrade/#from-v5-to-v6) for a comprehensive list of breaking changes introduced by this major version.

**Public Changes:**

- 💥 [RUM-7704] Remove anonymous user feature flag for v6 ([#3216](https://github.com/DataDog/browser-sdk/pull/3216))
- 💥 default traceContextInjection to sampled ([#3212](https://github.com/DataDog/browser-sdk/pull/3212))
- 💥 new default for track\* initialization options ([#3190](https://github.com/DataDog/browser-sdk/pull/3190))
- 💥 [RUM-6816] remove sendLogsAfterSessionExpiration ([#3183](https://github.com/DataDog/browser-sdk/pull/3183))
- 💥 [RUM 6075] Save anonymous id in session cookie ([#2985](https://github.com/DataDog/browser-sdk/pull/2985))
- 💥 remove useCrossSiteSessionCookie option ([#3179](https://github.com/DataDog/browser-sdk/pull/3179))
- 💥 remove Object.\* Polyfills ([#2908](https://github.com/DataDog/browser-sdk/pull/2908))
- 💥 remove some polyfills ([#2857](https://github.com/DataDog/browser-sdk/pull/2857))
- 💥 build using ES2018 target ([#2882](https://github.com/DataDog/browser-sdk/pull/2882))
- 💥 Collect long animation frames as long task events ([#3272](https://github.com/DataDog/browser-sdk/pull/3272))
- 💥 [RUM-175] sanitize RegExp and Event ([#3188](https://github.com/DataDog/browser-sdk/pull/3188))
- 💥 [RUM-6814] strongly type site parameter ([#3161](https://github.com/DataDog/browser-sdk/pull/3161))
- 💥 [RUM-1919] Add tracestate header when using tracecontext propagator ([#3163](https://github.com/DataDog/browser-sdk/pull/3163))
- 🐛 Prevent collecting the webpack ChunkLoadError ([#3280](https://github.com/DataDog/browser-sdk/pull/3280))
- ⚡️ [RUM-6813] Lazy load session replay ([#3152](https://github.com/DataDog/browser-sdk/pull/3152))

**Internal Changes:**

- 👷 [RUM-5282] Remove ie11 tests ([#2856](https://github.com/DataDog/browser-sdk/pull/2856))
- 👷 do not rename bundle file when name does not change ([#3273](https://github.com/DataDog/browser-sdk/pull/3273))
- 👷 skip merge-into-next-major-job if branch don't exist ([#3270](https://github.com/DataDog/browser-sdk/pull/3270))
- 👷 enable check staging merge ([#3264](https://github.com/DataDog/browser-sdk/pull/3264))
- 👷 fix comment about performance.timing.navigationStart ([#3180](https://github.com/DataDog/browser-sdk/pull/3180))
- 👷 fix comment on browser support for unicode character escape ([#3177](https://github.com/DataDog/browser-sdk/pull/3177))
- 👷 [RUM-6366] disable browserStack tests ([#3089](https://github.com/DataDog/browser-sdk/pull/3089))
- 👷 fix next major deploy job config ([#2988](https://github.com/DataDog/browser-sdk/pull/2988))
- 👷 add canary deploy job for next major ([#2938](https://github.com/DataDog/browser-sdk/pull/2938))
- 🧪 Update browser matrix for tests ([#2884](https://github.com/DataDog/browser-sdk/pull/2884))
- ✅ fix session store e2e to account for anonymous id ([#3265](https://github.com/DataDog/browser-sdk/pull/3265))
- ✅ Make tests robust to an instrumentMethod that does not always rewrap ([#3231](https://github.com/DataDog/browser-sdk/pull/3231))
- ✅ [RUM-6813] Use promise in `collectAsyncCalls` instead of a callback ([#3168](https://github.com/DataDog/browser-sdk/pull/3168))

## v5.35.0

**Public Changes:**

- ✨ [RUM-5001] introduce a `sessionPersistence` config option to force using local storage ([#3244](https://github.com/DataDog/browser-sdk/pull/3244))
- feat: support custom schema on Electron ([#3204](https://github.com/DataDog/browser-sdk/pull/3204))

**Internal Changes:**

- Revert "👷 freeze canary deploy ([#3238](https://github.com/DataDog/browser-sdk/pull/3238))" ([#3252](https://github.com/DataDog/browser-sdk/pull/3252))
- 👷 Update all non-major dependencies ([#3240](https://github.com/DataDog/browser-sdk/pull/3240))
- 👷 Update dependency webpack-cli to v6 ([#3241](https://github.com/DataDog/browser-sdk/pull/3241))
- 👷 freeze canary deploy ([#3238](https://github.com/DataDog/browser-sdk/pull/3238))
- ✅ fix leak detection issues ([#3245](https://github.com/DataDog/browser-sdk/pull/3245))
- 💚 fix CI PR comment ([#3250](https://github.com/DataDog/browser-sdk/pull/3250))
- ♻️ move traceSampleRate default to config validation ([#3197](https://github.com/DataDog/browser-sdk/pull/3197))

## v5.34.1

**Public Changes:**

- 🐛 AddError should support all instances of type Error ([#3228](https://github.com/DataDog/browser-sdk/pull/3228))
- 🐛 Fix unobserve error for non-Element parameter ([#3218](https://github.com/DataDog/browser-sdk/pull/3218))

**Internal Changes:**

- ⚗️ ⚡️ [RUM-7650] Delay the viewport dimension collection ([#3209](https://github.com/DataDog/browser-sdk/pull/3209))
- 👷 Update all non-major dependencies ([#3200](https://github.com/DataDog/browser-sdk/pull/3200))
- 👷 [RUM-7634] Add deploy and source maps upload scripts tests ([#3211](https://github.com/DataDog/browser-sdk/pull/3211))
- 📦️ update typescript-eslint ([#3192](https://github.com/DataDog/browser-sdk/pull/3192))

## v5.34.0

**Public Changes:**

- 🐛 [RUM-6322] Use window.open observable ([#3215](https://github.com/DataDog/browser-sdk/pull/3215))

**Internal Changes:**

- ⚗️ ✨ [RUM-6868] implement consistent probabilistic trace sampling ([#3186](https://github.com/DataDog/browser-sdk/pull/3186))
- Test anonymous id on staging behind ff ([#3206](https://github.com/DataDog/browser-sdk/pull/3206))

## v5.33.0

**Public Changes:**

- ✨ [RUM-6182] don't start recording automatically when sample is 0 ([#3162](https://github.com/DataDog/browser-sdk/pull/3162))
- ✨ [RUM-6799] Add new delivery type property ([#3166](https://github.com/DataDog/browser-sdk/pull/3166))
- 🐛 [RUM-87] AddError should support Error instances coming from other JS contexts ([#3144](https://github.com/DataDog/browser-sdk/pull/3144))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#3157](https://github.com/DataDog/browser-sdk/pull/3157))
- ✅ [RUM-6813]Fix recorder tests ([#3191](https://github.com/DataDog/browser-sdk/pull/3191))
- ♻️ [RUM-6813] Split the recorder API module ([#3181](https://github.com/DataDog/browser-sdk/pull/3181))
- Adds a prepare script to @datadog/browser-rum-react ([#3182](https://github.com/DataDog/browser-sdk/pull/3182))

## v5.32.0

**Public Changes:**

- ✨ [RUM-7371] move React integration out of beta ([#3160](https://github.com/DataDog/browser-sdk/pull/3160))
- 🐛 [RUM-6411] RUM should not crash with puppeteer injection ([#3153](https://github.com/DataDog/browser-sdk/pull/3153))

**Internal Changes:**

- ✨ [RUM-6956] Add action name source ([#3115](https://github.com/DataDog/browser-sdk/pull/3115))

## v5.31.1

**Public Changes:**

- 🐛 skip worker timing when no worker is used ([#3147](https://github.com/DataDog/browser-sdk/pull/3147))
- ⚗️🐛 [RUM-6226] fix for empty splats ([#3142](https://github.com/DataDog/browser-sdk/pull/3142))

## v5.31.0

**Public Changes:**

- 🐛 Use EventTarget.prototype.addEventListener instead of the method ([#3137](https://github.com/DataDog/browser-sdk/pull/3137))
- [RUM-6801] Collect resource worker processing time ([#3118](https://github.com/DataDog/browser-sdk/pull/3118))
- Fix trackViewsManually JS doc comment ([#3117](https://github.com/DataDog/browser-sdk/pull/3117))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#3139](https://github.com/DataDog/browser-sdk/pull/3139))
- 👷 Bump chrome to 131.0.6778.69-1 ([#3127](https://github.com/DataDog/browser-sdk/pull/3127))
- ✅ Fix test cleanup tasks order ([#3141](https://github.com/DataDog/browser-sdk/pull/3141))

## v5.30.1

**Public Changes:**

- 🐛 [RUM-6226][rum-react] improve routes wildcard substitution ([#3105](https://github.com/DataDog/browser-sdk/pull/3105))
- ⚡️ [RUM-6929] delay resource collection ([#3102](https://github.com/DataDog/browser-sdk/pull/3102))
- Add @session.id in Logs along to @session_id ([#3125](https://github.com/DataDog/browser-sdk/pull/3125))

**Internal Changes:**

- 👷 do not include staging bump commit to changelog ([#3129](https://github.com/DataDog/browser-sdk/pull/3129))
- 👷 Update all non-major dependencies ([#3106](https://github.com/DataDog/browser-sdk/pull/3106))

## v5.30.0

**Public Changes:**

- ✨ add new privacy rule for autocomplete password value ([#3094](https://github.com/DataDog/browser-sdk/pull/3094))
- ✨[RUM-5090] Collect ressource protocol ([#3087](https://github.com/DataDog/browser-sdk/pull/3087))
- 🐛 allow untrusted event for httpRequest xhr event listeners ([#3123](https://github.com/DataDog/browser-sdk/pull/3123))

**Internal Changes:**

- 👷 [RUM-6562] Enable and rename update view name API ([#3099](https://github.com/DataDog/browser-sdk/pull/3099))
- 👷 Update all non-major dependencies ([#3082](https://github.com/DataDog/browser-sdk/pull/3082))
- 👷[IR-30972] Include older version intake urls matching ([#3059](https://github.com/DataDog/browser-sdk/pull/3059))
- 👷 disable datadog static analysis ([#3091](https://github.com/DataDog/browser-sdk/pull/3091))
- ✅👷 kill browserstack execution early ([#3096](https://github.com/DataDog/browser-sdk/pull/3096))

## v5.29.1

**Internal Changes:**

- 👷 CI - Enable yarn strategy on the repository ([#3079](https://github.com/DataDog/browser-sdk/pull/3079))
- 👷 publish chrome extension to all users ([#3084](https://github.com/DataDog/browser-sdk/pull/3084))
- 👷 CI - assign static resources for e2e-bs job ([#3080](https://github.com/DataDog/browser-sdk/pull/3080))
- 👷 Enable reduced Session Replay data batch time limit ([#3088](https://github.com/DataDog/browser-sdk/pull/3088))

## v5.29.0

**Public Changes:**

- 🐛 [RUM-6483] Investigate reducing the batch time limit for Replay ([#3077](https://github.com/DataDog/browser-sdk/pull/3077))

**Internal Changes:**

- 👷 Bump chrome to 130.0.6723.58-1 ([#3074](https://github.com/DataDog/browser-sdk/pull/3074))
- 👷 skip merge into next major on scheduled pipelines ([#3075](https://github.com/DataDog/browser-sdk/pull/3075))
- 👷 Update all non-major dependencies ([#3070](https://github.com/DataDog/browser-sdk/pull/3070))
- 👷 Update dependency eslint-plugin-unicorn to v56 ([#3071](https://github.com/DataDog/browser-sdk/pull/3071))
- 🔧 [RUM-6226] tweak rum-react dependencies ([#3054](https://github.com/DataDog/browser-sdk/pull/3054))
- ♻️ Use registerCleanupTask for mock cleanups ([#3069](https://github.com/DataDog/browser-sdk/pull/3069))
- ♻️ [RUM-5101] Use registerCleanupTask for interceptor cleanup ([#3065](https://github.com/DataDog/browser-sdk/pull/3065))
- [RUM 5088] Reduce INP Null Target ([#2950](https://github.com/DataDog/browser-sdk/pull/2950))
- ♻️ [RUM-5101] Use registerCleanupTask for fetch and report cleanups ([#3066](https://github.com/DataDog/browser-sdk/pull/3066))
- ♻️ Use registerCleanupTask for zonejs cleanup ([#3060](https://github.com/DataDog/browser-sdk/pull/3060))

## v5.28.1

**Public Changes:**

- 🐛 ignore layout shifts that happen before view start ([#3058](https://github.com/DataDog/browser-sdk/pull/3058))
- 🐛 add missing start_time field ([#3050](https://github.com/DataDog/browser-sdk/pull/3050))

**Internal Changes:**

- 👷🐛 fix generate-changelog script ([#3052](https://github.com/DataDog/browser-sdk/pull/3052))
- 👷 Update Node.js to v22 ([#3049](https://github.com/DataDog/browser-sdk/pull/3049))
- 👷 sync rum-events-format ([#3053](https://github.com/DataDog/browser-sdk/pull/3053))
- 👷 Update all non-major dependencies ([#3046](https://github.com/DataDog/browser-sdk/pull/3046))
- 👷 allow release to be merged into next major feature branch ([#3043](https://github.com/DataDog/browser-sdk/pull/3043))
- 👷 bump e2e-bs ci job timeout to 35 minutes ([#3044](https://github.com/DataDog/browser-sdk/pull/3044))
- 👷 Bump chrome to 129.0.6668.58-1 ([#3035](https://github.com/DataDog/browser-sdk/pull/3035))
- 🔊 Add SDK setup telemetry ([#3045](https://github.com/DataDog/browser-sdk/pull/3045))
- 🚨 enforce `scripts/` files conventions ([#3022](https://github.com/DataDog/browser-sdk/pull/3022))

## v5.28.0

**Public Changes:**

- ✨ replace react-router wildcard routes with their actual path name ([#3023](https://github.com/DataDog/browser-sdk/pull/3023))
- 🐛 fix to redirect v6-canary bundles urls to local dev bundles ([#3021](https://github.com/DataDog/browser-sdk/pull/3021))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#3030](https://github.com/DataDog/browser-sdk/pull/3030))
- 👷 Bump webpack from 5.76.0 to 5.94.0 in /test/app ([#3013](https://github.com/DataDog/browser-sdk/pull/3013))
- ♻️ [RUM-6278] Use performance observer for layout shift entries ([#3028](https://github.com/DataDog/browser-sdk/pull/3028))
- ✨ [RUM 4813] Remove feature flag for view specific context ([#3031](https://github.com/DataDog/browser-sdk/pull/3031))
- 🐛 fix to redirect v6-canary bundles urls to local dev bundles ([#3021](https://github.com/DataDog/browser-sdk/pull/3021))
- 👷 [RUM 6237] Add e2e test for view context API init ([#3025](https://github.com/DataDog/browser-sdk/pull/3025))
- ♻️ [RUM-6188] Use performanceObserver for first input and event entries ([#2995](https://github.com/DataDog/browser-sdk/pull/2995))
- ♻️ [RUM-6184] Use performanceObserver for paint entries ([#2991](https://github.com/DataDog/browser-sdk/pull/2991))
- ✨ Increase INITIALIZATION_TIME_OUT_DELAY ([#3017](https://github.com/DataDog/browser-sdk/pull/3017))

## v5.27.0

**Public Changes**

- ✨ Discard loading time when page is hidden ([#2965](https://github.com/DataDog/browser-sdk/pull/2965))
- 🐛 [RUM-5785] fix missing navigation timings on Safari ([#2964](https://github.com/DataDog/browser-sdk/pull/2964))
- 🐛 convert long animation frame times to nanoseconds ([#2994](https://github.com/DataDog/browser-sdk/pull/2994))
- 🐛 [RUM-94] ignore performance resource timings with negative duration ([#2958](https://github.com/DataDog/browser-sdk/pull/2958))

**Internal Changes**

- 👷 Update all non-major dependencies ([#2992](https://github.com/DataDog/browser-sdk/pull/2992))
- 👷 timeout e2e-bs ci job after 30 minutes ([#2999](https://github.com/DataDog/browser-sdk/pull/2999))
- 👷 Bump chrome to 128.0.6613.84-1 ([#2946](https://github.com/DataDog/browser-sdk/pull/2946))
- 👷 allow job 'test-performance' to fail ([#2980](https://github.com/DataDog/browser-sdk/pull/2980))
- 👷 Update all non-major dependencies ([#2975](https://github.com/DataDog/browser-sdk/pull/2975))
- 🎨 [RUM-6203] Expose experimental features in init method ([#3006](https://github.com/DataDog/browser-sdk/pull/3006))
- 🎨 [RUM-5100] Move away from testbuilder in test files - Pt 3 ([#2952](https://github.com/DataDog/browser-sdk/pull/2952))
- ✅♻️ do not mock `navigationStart` in `mockClock` ([#2979](https://github.com/DataDog/browser-sdk/pull/2979))
- ♻️ [RUM-6181] Use performanceObserver for LCP entries ([#2990](https://github.com/DataDog/browser-sdk/pull/2990))
- 🔥 cleanup unused Experimental Features ([#2996](https://github.com/DataDog/browser-sdk/pull/2996))
- ♻️ [RUM-6180] Use performanceObserver for long-task entries ([#2989](https://github.com/DataDog/browser-sdk/pull/2989))
- ⚗️✨ [RUM 5983] Add set view context apis ([#2967](https://github.com/DataDog/browser-sdk/pull/2967))

## v5.26.0

**Public Changes:**

- ✨ [RUM-5775] Make view local context writable ([#2939](https://github.com/DataDog/browser-sdk/pull/2939))
- 🐛 Allow both history and History prototype to be patched by 3rd party ([#2968](https://github.com/DataDog/browser-sdk/pull/2968))
- 🐛 [RUM-5920] Fix tags format warning ([#2947](https://github.com/DataDog/browser-sdk/pull/2947))

**Internal Changes:**

- 👷 Bump micromatch from 4.0.4 to 4.0.8 ([#2970](https://github.com/DataDog/browser-sdk/pull/2970))
- 👷 add job to merge main into next major feature branch (v6) ([#2935](https://github.com/DataDog/browser-sdk/pull/2935))
- 👷 Update all non-major dependencies ([#2962](https://github.com/DataDog/browser-sdk/pull/2962))
- Bump micromatch from 4.0.5 to 4.0.8 in /test/app ([#2971](https://github.com/DataDog/browser-sdk/pull/2971))

## v5.25.0

**Public Changes:**

- Remove custom_vitals FF ([#2957](https://github.com/DataDog/browser-sdk/pull/2957))

**Internal Changes:**

- 👷 don't print log messages twice in unit tests ([#2959](https://github.com/DataDog/browser-sdk/pull/2959))

## v5.24.0

**Public Changes:**

- ✨ [RUM-5778] Custom Vitals Collection V3 ([#2929](https://github.com/DataDog/browser-sdk/pull/2929))
- 🐛 bundle size: calculate diff from PR base instead of main ([#2910](https://github.com/DataDog/browser-sdk/pull/2910))

**Internal Changes:**

- 👷 Update dependency eslint-plugin-jsdoc to v50 ([#2932](https://github.com/DataDog/browser-sdk/pull/2932))
- 👷 Update all non-major dependencies ([#2948](https://github.com/DataDog/browser-sdk/pull/2948))
- 👷 Update all non-major dependencies ([#2941](https://github.com/DataDog/browser-sdk/pull/2941))
- 👷 use devflow to merge main into staging ([#2927](https://github.com/DataDog/browser-sdk/pull/2927))
- 👷 Update all non-major dependencies ([#2920](https://github.com/DataDog/browser-sdk/pull/2920))
- 👷 Update dependency puppeteer to v23 ([#2933](https://github.com/DataDog/browser-sdk/pull/2933))
- 👷 upgrade gitlab runner ([#2928](https://github.com/DataDog/browser-sdk/pull/2928))
- 👷 [RUM-5673] Improve `test-performance` execution time ([#2914](https://github.com/DataDog/browser-sdk/pull/2914))
- 👷 use devflow to merge main into staging ([#2917](https://github.com/DataDog/browser-sdk/pull/2917))
- 👷 Update all non-major dependencies ([#2900](https://github.com/DataDog/browser-sdk/pull/2900))
- 👷 Update dependency eslint-plugin-unicorn to v55 ([#2901](https://github.com/DataDog/browser-sdk/pull/2901))
- 👷 Update dependency @types/node to v22 ([#2902](https://github.com/DataDog/browser-sdk/pull/2902))
- 🎨 Refactor spec files and remove test setup builder ([#2913](https://github.com/DataDog/browser-sdk/pull/2913))
- 🧪 Update browser matrix for tests ([#2884](https://github.com/DataDog/browser-sdk/pull/2884))
- Revert "[RUM-5590] Add telemetry for INP null target ([#2895](https://github.com/DataDog/browser-sdk/pull/2895))" ([#2955](https://github.com/DataDog/browser-sdk/pull/2955))
- Fix history API instrumentation ([#2944](https://github.com/DataDog/browser-sdk/pull/2944))
- [RUM-5705] Collect Long Animation Frames ([#2924](https://github.com/DataDog/browser-sdk/pull/2924))
- ✨ [RUM-5712] add error.handling to logs ([#2918](https://github.com/DataDog/browser-sdk/pull/2918))
- Revert "👷 use devflow to merge main into staging ([#2917](https://github.com/DataDog/browser-sdk/pull/2917))" ([#2922](https://github.com/DataDog/browser-sdk/pull/2922))
- ♻️ remove duplicate pageStateHistory.stop() ([#2912](https://github.com/DataDog/browser-sdk/pull/2912))
- [RUM-5590] Add telemetry for INP null target ([#2895](https://github.com/DataDog/browser-sdk/pull/2895))
- Revert "👷 disable test-performance job ([#2904](https://github.com/DataDog/browser-sdk/pull/2904))" ([#2906](https://github.com/DataDog/browser-sdk/pull/2906))

## v5.23.3

**Internal Changes:**

- 👷 disable test-performance job ([#2904](https://github.com/DataDog/browser-sdk/pull/2904))

## v5.23.2

**Public Changes:**

- 🐛 fix unexpected exception when no entry type is supported in PerformanceObserver ([#2899](https://github.com/DataDog/browser-sdk/pull/2899))

## v5.23.1

**Public Changes:**

- 🐛 Fix replay visual viewport resize support ([#2891](https://github.com/DataDog/browser-sdk/pull/2891))
- 🐛 Handle non-object response and error ([#2860](https://github.com/DataDog/browser-sdk/pull/2860))
- ⚡️ Remove classes in favour of functions ([#2885](https://github.com/DataDog/browser-sdk/pull/2885))
- ⚡ Performance Friday Reduce Bundle Size ([#2875](https://github.com/DataDog/browser-sdk/pull/2875))
- ⚡️Reduce bundle size: simplify config, use const enum, remove str redundancies ([#2877](https://github.com/DataDog/browser-sdk/pull/2877))
- 📝 [RUM-152] Add packages name modified next to commit in CHANGELOG ([#2889](https://github.com/DataDog/browser-sdk/pull/2889))
- 📝 [RUM-5172] add react integration documentation ([#2873](https://github.com/DataDog/browser-sdk/pull/2873))

**Internal Changes:**

- 👷 Bump chrome to 127.0.6533.72-1 ([#2890](https://github.com/DataDog/browser-sdk/pull/2890))
- 👷 retry gitlab jobs on runner_system_failure ([#2886](https://github.com/DataDog/browser-sdk/pull/2886))
- 👷 Update all non-major dependencies ([#2881](https://github.com/DataDog/browser-sdk/pull/2881))
- 👷 Update dependency minimatch to v10 ([#2863](https://github.com/DataDog/browser-sdk/pull/2863))
- 👷 Update dependency glob to v11 ([#2862](https://github.com/DataDog/browser-sdk/pull/2862))
- ♻️ [RUM-5294] Use performanceObserver for navigation entries ([#2855](https://github.com/DataDog/browser-sdk/pull/2855))
- ⚗️ enable plugins as a beta feature ([#2872](https://github.com/DataDog/browser-sdk/pull/2872))

## v5.23.0

**Public Changes:**

- ✨ [RUM-4781] Update Custom Web Vitals API ([#2801](https://github.com/DataDog/browser-sdk/pull/2801))
- ✨ [RUM-4819] Add an experimental 'updateViewName' API ([#2808](https://github.com/DataDog/browser-sdk/pull/2808))
- 🐛 Update path for contributing and changelog file ([#2867](https://github.com/DataDog/browser-sdk/pull/2867))
- 🐛 Fix update view name api in context history ([#2853](https://github.com/DataDog/browser-sdk/pull/2853))
- 🐛 [RUM-958] Fix performance observable compatibility with old browser version ([#2850](https://github.com/DataDog/browser-sdk/pull/2850))
- 🐛 [RUM-5209] provide a span id for the initial document trace ([#2844](https://github.com/DataDog/browser-sdk/pull/2844))

**Internal Changes:**

- 👷 Update all non-major dependencies ([#2861](https://github.com/DataDog/browser-sdk/pull/2861))
- 👷 Update all non-major dependencies ([#2848](https://github.com/DataDog/browser-sdk/pull/2848))
- 👷 Update all non-major dependencies ([#2839](https://github.com/DataDog/browser-sdk/pull/2839))
- 👷 Upgrade engine.io and socket.io-adapter packages to fix ws vulnerability ([#2842](https://github.com/DataDog/browser-sdk/pull/2842))
- 🎨 Instrument fetch and XHR before trying to init consent ([#2834](https://github.com/DataDog/browser-sdk/pull/2834))
- 🧪 Ensure skipped test do not fail ([#2821](https://github.com/DataDog/browser-sdk/pull/2821))
- Update rum-react peerDependencies ([#2870](https://github.com/DataDog/browser-sdk/pull/2870))
- ♻️ Get rid of setupBuilder from simple unit tests - pt 1 ([#2858](https://github.com/DataDog/browser-sdk/pull/2858))
- ♻️ [RUM-159] Categorize changes as public or internal in the CHANGELOG ([#2851](https://github.com/DataDog/browser-sdk/pull/2851))
- ♻️ [RUM-958] Use a performance observable instead of the lifecycle ([#2818](https://github.com/DataDog/browser-sdk/pull/2818))
- ♻️ [RUM-67] Specialise type files ([#2845](https://github.com/DataDog/browser-sdk/pull/2845))
- Specialise constant files ([#2841](https://github.com/DataDog/browser-sdk/pull/2841))
- ⚗️✨ [RUM-4469] introduce an experimental React integration ([#2824](https://github.com/DataDog/browser-sdk/pull/2824))

## v5.22.0

- ✨⚗️ [RUM-4469] introduce a plugin system ([#2809](https://github.com/DataDog/browser-sdk/pull/2809))
- ✨ [RUM-4014] DD_LOGS: add handling stack in beforeSend context ([#2786](https://github.com/DataDog/browser-sdk/pull/2786))
- ✨ [RUM-3902] Add privacy control for action names ([#2707](https://github.com/DataDog/browser-sdk/pull/2707))
- 🐛 Fix developer extension crashing when dev mode enabled ([#2810](https://github.com/DataDog/browser-sdk/pull/2810))
- 🔮 [HADXVI-53] Browser SDK extension search bar improvement ([#2771](https://github.com/DataDog/browser-sdk/pull/2771))
- ⚡️ [RUM-3570] Batch the records for 16ms minimum before processing them ([#2807](https://github.com/DataDog/browser-sdk/pull/2807))
- Use the same service/version type in init() and startView() ([#2798](https://github.com/DataDog/browser-sdk/pull/2798))
- ⚗️ [RUM-4780] Remote configuration ([#2799](https://github.com/DataDog/browser-sdk/pull/2799))

## v5.21.0

- ✨ [RUM-4659] Collect INP and CLS timestamp ([#2793](https://github.com/DataDog/browser-sdk/pull/2793))
- ✨ [RUM-1310] Support all log statuses ([#2725](https://github.com/DataDog/browser-sdk/pull/2725))
- ✨ [RUM-3965] make service and version fields modifiable ([#2788](https://github.com/DataDog/browser-sdk/pull/2788))
- ✨ [RUM-3837] Force Replay recording on sampled-out sessions ([#2777](https://github.com/DataDog/browser-sdk/pull/2777))
- 🐛 [RUM-4178] Update performance difference memory ([#2794](https://github.com/DataDog/browser-sdk/pull/2794))
- ♻️ Sends the conf telemetry from preStartRum ([#2795](https://github.com/DataDog/browser-sdk/pull/2795))
- ♻️ Set the experimental feature flags as early as possible ([#2796](https://github.com/DataDog/browser-sdk/pull/2796))
- 📝 [RUM-158] Add jsdoc annotations on initConfiguration ([#2772](https://github.com/DataDog/browser-sdk/pull/2772))

## v5.20.0

- ✨ [RUM-4013] DD_RUM: add handling stack in beforeSend context ([#2730](https://github.com/DataDog/browser-sdk/pull/2730))
- ✨[RUM-4178] Report memory impact to Datadog ([#2724](https://github.com/DataDog/browser-sdk/pull/2724))
- 🐛 [RUM-98] Warn when SDK is loaded multiple times ([#2785](https://github.com/DataDog/browser-sdk/pull/2785))
- ⚡️ [RUM-4468] improve CSS selector computation performance ([#2782](https://github.com/DataDog/browser-sdk/pull/2782))
- 📝 [RUM-158] Add jsdoc to public APIs ([#2775](https://github.com/DataDog/browser-sdk/pull/2775))
- 🔥 Remove unnecessary session checks in collections ([#2769](https://github.com/DataDog/browser-sdk/pull/2769))

## v5.19.0

- 🐛 [RUM-4629] accept `null` as env/version/service ([#2781](https://github.com/DataDog/browser-sdk/pull/2781))
- 🐛 [RUM-4493] do not compute selectors for detached elements ([#2766](https://github.com/DataDog/browser-sdk/pull/2766))
- 🐛 [RUM-2720] Send logs without session id when session inactive ([#2578](https://github.com/DataDog/browser-sdk/pull/2578))
- 🐛 [RUM-1666] Don't set negative action loading time ([#2764](https://github.com/DataDog/browser-sdk/pull/2764))
- 🐛 [RUM-4434] fix timing matching for the same resource requested twice at the same time ([#2747](https://github.com/DataDog/browser-sdk/pull/2747))
- 🐛 [RUM-4436] fix detached node memory leak on CLS ([#2749](https://github.com/DataDog/browser-sdk/pull/2749))
- ✅ fix clearing cookies between tests ([#2780](https://github.com/DataDog/browser-sdk/pull/2780))
- 🔥 Cleanup experimental features ([#2768](https://github.com/DataDog/browser-sdk/pull/2768))
- ✏️ various comment fixes ([#2760](https://github.com/DataDog/browser-sdk/pull/2760))

## v5.18.0

- 🔊[RUM-4360] monitor more API usages ([#2745](https://github.com/DataDog/browser-sdk/pull/2745))
- 🔊 collect pre start telemetry ([#2755](https://github.com/DataDog/browser-sdk/pull/2755))
- 🔊 Deduplicate telemetry events ([#2746](https://github.com/DataDog/browser-sdk/pull/2746))
- 🐛 [RUM-97] Sanitize tags parameter in configuration ([#2744](https://github.com/DataDog/browser-sdk/pull/2744))

## v5.17.1

- 🐛fix deploy script ([#2742](https://github.com/DataDog/browser-sdk/pull/2742))

## v5.17.0

- ✨ [RUM-4052] Sanitize `site` parameter in configuration ([#2735](https://github.com/DataDog/browser-sdk/pull/2735))
- ✨ [RUM-4287] Enable feature flags API ([#2728](https://github.com/DataDog/browser-sdk/pull/2728))
- ✨ [RUM-3710] Update session ID handling to support cookie deletion ([#2673](https://github.com/DataDog/browser-sdk/pull/2673))
- ✨⚗️ [RUM-4179] vital: collect `computed_value` property ([#2723](https://github.com/DataDog/browser-sdk/pull/2723))
- ♻️ use browser.execute and browser.executeAsync directly ([#2700](https://github.com/DataDog/browser-sdk/pull/2700))
- ♻️ move createHandlingStack to the tools folder ([#2727](https://github.com/DataDog/browser-sdk/pull/2727))

## v5.16.0

- ✨ [RUM-3684] Capture scroll record on shadow dom elements ([#2708](https://github.com/DataDog/browser-sdk/pull/2708))
- ✨[RUM-3798] Report the cpu impact as a pr comment ([#2702](https://github.com/DataDog/browser-sdk/pull/2702))
- ✨ [RUM-162] Truncate resources URL containing data URLs ([#2690](https://github.com/DataDog/browser-sdk/pull/2690))
- 🐛[RUM-4109] Mask iframe srcdoc with privacy override ([#2714](https://github.com/DataDog/browser-sdk/pull/2714))
- ⚗ [RUM-2782] Validate resource timings more granularly

## v5.15.0

- 🐛 fix beforeSend type definition for logs ([#2686](https://github.com/DataDog/browser-sdk/pull/2686))
- 🐛 [RUM-2782] remove buggy redirect timing estimation based on fetchStart ([#2683](https://github.com/DataDog/browser-sdk/pull/2683))
- [ci-visibility] Implement driver-agnostic integration with CI Visibility ([#2639](https://github.com/DataDog/browser-sdk/pull/2639))

## v5.14.0

- ✨ [RUM-3387] forward to beforeSend context ([#2665](https://github.com/DataDog/browser-sdk/pull/2665))
- 🐛 [RUM-3581] Fix the selector computation due to properties partially supported on IE ([#2663](https://github.com/DataDog/browser-sdk/pull/2663))
- 🐛 [RUM-96] Ignore frustrations on clicks resulting in scrolls ([#2669](https://github.com/DataDog/browser-sdk/pull/2669))
- ♻️✅ Harmonize record observers ([#2659](https://github.com/DataDog/browser-sdk/pull/2659))

## v5.13.0

- ✨ [RUM-3542] Add trace context injection control in rum configuration ([#2656](https://github.com/DataDog/browser-sdk/pull/2656))
- 🐛 [RUM-3599] do not define undefined instrumented method ([#2662](https://github.com/DataDog/browser-sdk/pull/2662))
- 🐛 [RUM-3598] Ignore collecting requests to logs PCI intake as RUM resources ([#2655](https://github.com/DataDog/browser-sdk/pull/2655))
- ⚡ [RUM-2633] Optimize DOM iteration in the recorder ([#2657](https://github.com/DataDog/browser-sdk/pull/2657))

## v5.12.0

- ✨ [RUM-3546] Add support of PCI compliant intake for browser logs ([#2648](https://github.com/DataDog/browser-sdk/pull/2648))
- ✨ [RUM 3352] Extra resource event attributes to enable performance CWV troubleshooting ([#2646](https://github.com/DataDog/browser-sdk/pull/2646))
- ✨ [RUM-2885] Collect CSP disposition ([#2635](https://github.com/DataDog/browser-sdk/pull/2635))
- 🐛 [RUM-3440] Fix INP CSS selector computation
- 🐛 [RUM-3502] fix fetch(url) tracing ([#2642](https://github.com/DataDog/browser-sdk/pull/2642))
- 🔧 Enforce snake case for event type properties ([#2649](https://github.com/DataDog/browser-sdk/pull/2649))
- 🔊 [RUM-3501] add `tracking_consent` to configuration telemetry ([#2640](https://github.com/DataDog/browser-sdk/pull/2640))
- 🔧 configure renovate to deduplicate subdependencies ([#2643](https://github.com/DataDog/browser-sdk/pull/2643))

## v5.11.0

- ✨ [RUM-3349] enable the consent management API ([#2634](https://github.com/DataDog/browser-sdk/pull/2634))
- ✨ [RUM-2203] Forward replay records to the bridge ([#2470](https://github.com/DataDog/browser-sdk/pull/2470))
- 🐛 [RUM-2445] fix unexpected session renewal after expire() ([#2632](https://github.com/DataDog/browser-sdk/pull/2632))
- ⚗️ [RUM-3234] Discard outdated vitals ([#2610](https://github.com/DataDog/browser-sdk/pull/2610))

## v5.10.0

- ✨ [RUM-2902] Add error causes to context when logging an error ([#2602](https://github.com/DataDog/browser-sdk/pull/2602))
- ✨ [RUM-3151] Report bundle sizes to logs ([#2605](https://github.com/DataDog/browser-sdk/pull/2605))
- ✨ [RUM-160] Collect PerformanceResourceTiming.responseStatus ([#2587](https://github.com/DataDog/browser-sdk/pull/2587))
- 🐛 [RUM-3039] Fix missing pending mutations at view end ([#2598](https://github.com/DataDog/browser-sdk/pull/2598))
- ⚗️[RUM-3235] collect vital.name attribute ([#2609](https://github.com/DataDog/browser-sdk/pull/2609))
- ⚗️[RUM-2889] custom vitals improvements ([#2606](https://github.com/DataDog/browser-sdk/pull/2606))
- 🔧 ignore karma-webpack for now ([#2604](https://github.com/DataDog/browser-sdk/pull/2604))
- ⚗️[RUM-2889] Bootstrap custom vital APIs ([#2591](https://github.com/DataDog/browser-sdk/pull/2591))
- ⚗ ️✨ [RUM-2445] implement Tracking Consent management ([#2589](https://github.com/DataDog/browser-sdk/pull/2589))

## v5.9.0

- ✨[Developer extension] npm setup override support ([#2304](https://github.com/DataDog/browser-sdk/pull/2304))
- 🐛 Fix LCP with size < previous LCP ([#2586](https://github.com/DataDog/browser-sdk/pull/2586))
- 🐛 [RUM-2940] fix normalize URL for relative paths ([#2576](https://github.com/DataDog/browser-sdk/pull/2576))
- ♻️ register setupBuilder.cleanup as a cleanup task ([#2590](https://github.com/DataDog/browser-sdk/pull/2590))
- ♻️ [RUM-2445] split RUM and Logs public APIs modules ([#2575](https://github.com/DataDog/browser-sdk/pull/2575))
- ⚡️ [RUM-2893] optimize getNodePrivacyLevel by adding a cache ([#2579](https://github.com/DataDog/browser-sdk/pull/2579))
- ♻️ [RUM-2203] Move record logic from startRecording to the record module ([#2574](https://github.com/DataDog/browser-sdk/pull/2574))

## v5.8.0

- ✨[RUM-2729] collect connectivity data ([#2560](https://github.com/DataDog/browser-sdk/pull/2560))
- 🐛[RUM-2752] Replay: generate censored images with custom dimensions ([#2565](https://github.com/DataDog/browser-sdk/pull/2565))
- 🐛[RUM-2735] Track request with undefined/null method
- 📝 Document addTiming API relative time issue ([#2570](https://github.com/DataDog/browser-sdk/pull/2570))
- ♻️ [RUM-2445] simplify context manager sync with local storage ([#2562](https://github.com/DataDog/browser-sdk/pull/2562))
- ♻️ [RUM-2445] align rum and logs common context implementation ([#2564](https://github.com/DataDog/browser-sdk/pull/2564))
- ♻️ [RUM-2445] use recorderApi directly ([#2563](https://github.com/DataDog/browser-sdk/pull/2563))

## v5.7.0

- 🐛 [RUM-2689] fix recorder crash when restarted quickly ([#2553](https://github.com/DataDog/browser-sdk/pull/2553))
- 🔉 [RUM-253] adjust heavy customer data warning when compression is enabled ([#2529](https://github.com/DataDog/browser-sdk/pull/2529))
- ♻️ [RUMF-1436] instrument method improvements ([#2551](https://github.com/DataDog/browser-sdk/pull/2551))
- ✨⚗ [RUM-2682] writable resource.graphql field on Resource events ([#2550](https://github.com/DataDog/browser-sdk/pull/2550))
- 📝 add @datadog/browser-worker package to readme ([#2537](https://github.com/DataDog/browser-sdk/pull/2537))
- ♻️ pass the Observable instance to the onFirstSubscribe callback ([#2539](https://github.com/DataDog/browser-sdk/pull/2539))

## v5.6.0

- ✨[RUM-2436] add partitioned support for third party cookies ([#2535](https://github.com/DataDog/browser-sdk/pull/2535))
- 🔊[RUM-2324] Telemetry on other wrong LCP cases ([#2531](https://github.com/DataDog/browser-sdk/pull/2531))

## v5.5.1

- 🐛 [RUM-2280] fix duplicated mutations when using Shadow DOM ([#2527](https://github.com/DataDog/browser-sdk/pull/2527))
- 🔊[RUM-2324] Telemetry on LCP with startTime to 0 ([#2515](https://github.com/DataDog/browser-sdk/pull/2515))
- ✅ import JSON schemas dynamically in tests ([#2521](https://github.com/DataDog/browser-sdk/pull/2521))

## v5.5.0

- ✨ Expose original report events in beforeSend ([#2510](https://github.com/DataDog/browser-sdk/pull/2510))
- ✨ Developer Extension improvements ([#2516](https://github.com/DataDog/browser-sdk/pull/2516))
- ♻️ [Logs] reorganise some components ([#2519](https://github.com/DataDog/browser-sdk/pull/2519))

## v5.4.0

- ✨ [RUM-1214] Collect core web vitals target selectors ([#2506](https://github.com/DataDog/browser-sdk/pull/2506))
- ✨ [RUM-2158] Allow more flexible proxy URL ([#2502](https://github.com/DataDog/browser-sdk/pull/2502))

## v5.3.0

- ✨ [RUM-253] enable compression via the compressIntakeRequests parameter ([#2500](https://github.com/DataDog/browser-sdk/pull/2500))
- 🐛 [RUM-1561] Fix CLS selector computation on detached node ([#2480](https://github.com/DataDog/browser-sdk/pull/2480))

## v5.2.0

- 🐛 [RUM-2016] don't collect useless resources events ([#2493](https://github.com/DataDog/browser-sdk/pull/2493))
- 🐛 [RUM-1863] fix iOS webview detection ([#2486](https://github.com/DataDog/browser-sdk/pull/2486))
- ⚡️[RUM-2017] optimize cookie accesses ([#2497](https://github.com/DataDog/browser-sdk/pull/2497))
- ✅ [RUM-253] add E2E tests related to compression ([#2416](https://github.com/DataDog/browser-sdk/pull/2416))
- ⚗️✨ [RUM-253] compress RUM data ([#2400](https://github.com/DataDog/browser-sdk/pull/2400))
- 🔉 [RUM-1658] Add extra field to identify sessions recorded manually ([#2479](https://github.com/DataDog/browser-sdk/pull/2479))
- 🔊 Add CLS target selector telemetry ([#2477](https://github.com/DataDog/browser-sdk/pull/2477))

## v5.1.0

- ✨ [RUM-1215] Collect INP #2355 ([#2448](https://github.com/DataDog/browser-sdk/pull/2448))
- 🐛 Prevent console warning on Firefox on route change ([#2469](https://github.com/DataDog/browser-sdk/pull/2469))
- 🐛 [RUM-1360] Cap INP outliers ([#2466](https://github.com/DataDog/browser-sdk/pull/2466))
- ♻️ [RUM-1329] Merge tracekit into error folder ([#2450](https://github.com/DataDog/browser-sdk/pull/2450))

## v5.0.0

See our [upgrade guide](https://docs.datadoghq.com/real_user_monitoring/guide/browser-sdk-upgrade/#from-v4-to-v5) for a comprehensive list of breaking changes introduced by this major version.

- 💥 [RUMF-1589] automatically start recording ([#2275](https://github.com/DataDog/browser-sdk/pull/2275))
- 💥 [RUMF-1587] Remove `premiumSampleRate` and `replaySampleRate` ([#2256](https://github.com/DataDog/browser-sdk/pull/2256))
- 💥 [RUMF-1597] Drop plan and send sampled_for_replay ([#2293](https://github.com/DataDog/browser-sdk/pull/2293))
- 💥 [RUMF-1578] Promote track frustration as default action behaviour ([#2232](https://github.com/DataDog/browser-sdk/pull/2232))
- 💥 [RUMF-1230] Only apply main logger configuration to its own logs ([#2298](https://github.com/DataDog/browser-sdk/pull/2298))
- 💥 [RUM-1210] Add W3C tracecontext to default propagator types ([#2443](https://github.com/DataDog/browser-sdk/pull/2343))
- 💥 [RUMF-1473] Ignore untrusted event ([#2308](https://github.com/DataDog/browser-sdk/pull/2308))
- 💥 [RUMF-1564] remove intake subdomains ([#2309](https://github.com/DataDog/browser-sdk/pull/2309))
- 💥 [RUMF-1577] Stop collecting foreground periods ([#2311](https://github.com/DataDog/browser-sdk/pull/2311))
- 💥 [RUMF-1557] beforeSend domain context: use PerformanceEntry ([#2300](https://github.com/DataDog/browser-sdk/pull/2300))
- 💥 [RUMF-1556] Typings: consistent beforeSend return type ([#2303](https://github.com/DataDog/browser-sdk/pull/2303))
- 💥 [RUMF-1229] Logs: remove `error.origin` attribute ([#2294](https://github.com/DataDog/browser-sdk/pull/2294))
- 💥 [RUMF-1228] Remove console error message prefix ([#2289](https://github.com/DataDog/browser-sdk/pull/2289))
- 💥 [RUMF-1555] Rework logger context APIs ([#2285](https://github.com/DataDog/browser-sdk/pull/2285))
- 💥 [RUMF-1152] sanitize resource method names ([#2288](https://github.com/DataDog/browser-sdk/pull/2288))
- 💥 [RUMF-1555] Remove `event` in action domain context ([#2286](https://github.com/DataDog/browser-sdk/pull/2286))
- 💥 [RUMF-1588] Update default session replay behaviour ([#2257](https://github.com/DataDog/browser-sdk/pull/2257))
- 💥 [RUMF-1554] Drop some deprecated public APIs ([#2241](https://github.com/DataDog/browser-sdk/pull/2241))
- 💥 [RUMF-1554] Drop some deprecated config parameters ([#2238](https://github.com/DataDog/browser-sdk/pull/2238))
- ✨ [RUM-255] add allowUntrustedEvents config parameter ([#2347](https://github.com/DataDog/browser-sdk/pull/2347))
- 🐛 [RUMF-1499] Don't send duration for resources crossing a page frozen state ([#2271](https://github.com/DataDog/browser-sdk/pull/2271))
- 🔥 [RUMF-1555] Remove `startTime` in xhr start context ([#2287](https://github.com/DataDog/browser-sdk/pull/2287))
- ♻️ [RUMF-1555] Remove deprecated context manager APIs ([#2284](https://github.com/DataDog/browser-sdk/pull/2284))

## v4.50.1

- 🐛 [RUM-1325] fix memory leak when using shadow dom ([#2451](https://github.com/DataDog/browser-sdk/pull/2451))
- 🐛 [RUM-1325] propagate privacy defined on shadow hosts ([#2454](https://github.com/DataDog/browser-sdk/pull/2454))
- 🐛 [RUM-1196] escape CSS rules containing a colon for Safari compatibility ([#2440](https://github.com/DataDog/browser-sdk/pull/2440))
- 🐛 [RUM-1062] remove message prefix when using the console handler ([#2452](https://github.com/DataDog/browser-sdk/pull/2452))
- 🐛 [RUM-1211] fix compatibility with TS4.6/4.7 using ES2022 ([#2455](https://github.com/DataDog/browser-sdk/pull/2455))

## v4.50.0

- ✨ [RUM-1062] add a prefix to all console message displayed by the SDK ([#2432](https://github.com/DataDog/browser-sdk/pull/2432))
- ✨ [extension] add columns to the event list ([#2372](https://github.com/DataDog/browser-sdk/pull/2372))
- ✨ [extension] revamp event description and JSON viz ([#2371](https://github.com/DataDog/browser-sdk/pull/2371))
- ✨ [extension] revamp filter UI ([#2370](https://github.com/DataDog/browser-sdk/pull/2370))
- ✨ [extension] filter outdated events ([#2369](https://github.com/DataDog/browser-sdk/pull/2369))
- 🐛 [RUM-1085] Remove lock usage from Local Storage strategy ([#2435](https://github.com/DataDog/browser-sdk/pull/2435))
- ♻️ rename scroll fields ([#2439](https://github.com/DataDog/browser-sdk/pull/2439))
- 🔇 Remove cwv attribution telemetry
- ♻️ [RUM-1039] Harmonize view tests ([#2430](https://github.com/DataDog/browser-sdk/pull/2430))
- Report scroll metrics when page is resized ([#2399](https://github.com/DataDog/browser-sdk/pull/2399))
- ♻️ [RUM-253] adapt transport to send encoded data ([#2415](https://github.com/DataDog/browser-sdk/pull/2415))
- 🔊 [RUM-253] customize deflate worker failure logs ([#2414](https://github.com/DataDog/browser-sdk/pull/2414))
- ♻️ Use performance entry fixtures in tests ([#2428](https://github.com/DataDog/browser-sdk/pull/2428))
- ⚗️ [RUM-1020] Collect core web vitals target selectors ([#2418](https://github.com/DataDog/browser-sdk/pull/2418))

## v4.49.0

- ✨[RUM-265] Store contexts across pages ([#2378](https://github.com/DataDog/browser-sdk/pull/2378))
- ✨[RUM-1016] Allow to change "view.name" ([#2396](https://github.com/DataDog/browser-sdk/pull/2396))
- ✨[RUM-1013] Early exit when no configuration provided ([#2417](https://github.com/DataDog/browser-sdk/pull/2417))
- 🐛[RUM-89] Do not count discarded resources ([#2410](https://github.com/DataDog/browser-sdk/pull/2410))

## v4.48.2

- 🐛 fix dynamic style serialization ([#2397](https://github.com/DataDog/browser-sdk/pull/2397))

## v4.48.1

- 🐛 fix INP support detection ([#2405](https://github.com/DataDog/browser-sdk/pull/2405))

## v4.48.0

- ✨ [RUM-252] optimistic worker creation ([#2377](https://github.com/DataDog/browser-sdk/pull/2377))
- 🐛 do not ignore @import rules pointing to inaccessible stylesheets ([#2398](https://github.com/DataDog/browser-sdk/pull/2398))
- 🎨 [RUM-262] Move view metrics in dedicated files ([#2386](https://github.com/DataDog/browser-sdk/pull/2386))
- ♻️ [RUM-253] refactor batch creation ([#2390](https://github.com/DataDog/browser-sdk/pull/2390))
- ⚗️ [RUM-257] Collect INP ([#2355](https://github.com/DataDog/browser-sdk/pull/2355))
- ♻️ [RUM-250] introduce a DeflateEncoder ([#2376](https://github.com/DataDog/browser-sdk/pull/2376))

## v4.47.0

- ✨ [RUM-233] add workerUrl initialization parameter ([#2354](https://github.com/DataDog/browser-sdk/pull/2354))
- 🐛[RUM-142] fix the generation of some invalid selectors ([#2375](https://github.com/DataDog/browser-sdk/pull/2375))
- ✨ enable scrollmap collection ([#2374](https://github.com/DataDog/browser-sdk/pull/2374))
- 📝 [RUM-254] Document extension internally available on store ([#2368](https://github.com/DataDog/browser-sdk/pull/2368))
- ♻️ Cherry-pick some changes from v5 to limit conflicts ([#2357](https://github.com/DataDog/browser-sdk/pull/2357))

## v4.46.0

- ⚗ [RUM][REPLAY] Try to reduce the size of the replay payload ([#2348](https://github.com/DataDog/browser-sdk/pull/2348))
- ♻️ [RUM-249] update worker protocol ([#2346](https://github.com/DataDog/browser-sdk/pull/2346))
- 🔈 Add web vital attribution telemetry debug ([#2344](https://github.com/DataDog/browser-sdk/pull/2344))
- 📝 [developer-extension] Update extension instructions ([#2343](https://github.com/DataDog/browser-sdk/pull/2343))
- 🔉 [developer-extension] bootstrap monitoring ([#2337](https://github.com/DataDog/browser-sdk/pull/2337))
- 🐛 Avoid setting non-object values for contexts ([#2341](https://github.com/DataDog/browser-sdk/pull/2341))

## v4.45.0

- ✨ [RUM-235] add sample rates fields ([#2323](https://github.com/DataDog/browser-sdk/pull/2323))
- 🐛 [RUM-238] Handle tracekit multilines message parsing ([#2332](https://github.com/DataDog/browser-sdk/pull/2332))
- 🐛👷 Fix scope packages npm publication ([#2334](https://github.com/DataDog/browser-sdk/pull/2334))
- 🔉 monitor reported errors ([#2335](https://github.com/DataDog/browser-sdk/pull/2335))

## v4.44.2

- 🐛👷 [RUM-232] fix worker/string package ([#2331](https://github.com/DataDog/browser-sdk/pull/2331))

## v4.44.1

- 🐛 Fix RUM slim npm package publication ([#2325](https://github.com/DataDog/browser-sdk/pull/2325))
- 🐛 [RUM-231] Fix location.origin is "null" for file: URIs ([#2306](https://github.com/DataDog/browser-sdk/pull/2306))
- ♻️ [RUM-232] create a `@datadog/browser-worker` package ([#2319](https://github.com/DataDog/browser-sdk/pull/2319))
- 🔊 Add tracekit try parse message failing telemetry ([#2322](https://github.com/DataDog/browser-sdk/pull/2322))
- 💬 Update heavy customer data warning ([#2316](https://github.com/DataDog/browser-sdk/pull/2316))

## v4.44.0

- ✨ Collect replay privacy level in views ([#2299](https://github.com/DataDog/browser-sdk/pull/2299))
- 🐛 [RUMF-1613] fix session replay performance regression ([#2313](https://github.com/DataDog/browser-sdk/pull/2313))
- ♻️ Base foreground computation on page lifecycle states ([#2253](https://github.com/DataDog/browser-sdk/pull/2253))
- ⚗ Collect scroll metrics ([#2180](https://github.com/DataDog/browser-sdk/pull/2180))

## v4.43.0

- ✨ [RUMF-1580] Implement storage fallback ([#2261](https://github.com/DataDog/browser-sdk/pull/2261))
- ✨ [RUMF-1580] Implement Local Storage ([#2260](https://github.com/DataDog/browser-sdk/pull/2260))
- 🐛 Telemetry: do not scrub staging and canary frames ([#2273](https://github.com/DataDog/browser-sdk/pull/2273))
- ♻️ [RUMF-1580] Decouple storage mechanism ([#2259](https://github.com/DataDog/browser-sdk/pull/2259))
- ⚗️ [RUMF-1499] Don't send duration for resources crossing a page frozen state ([#2255](https://github.com/DataDog/browser-sdk/pull/2255))
- 🔊 [RUMF-1577] Collect page lifecycle states ([#2229](https://github.com/DataDog/browser-sdk/pull/2229))

## v4.42.2

- 🐛 Fix TypeError when document.cookie is empty ([#2216](https://github.com/DataDog/browser-sdk/pull/2216))
- 🐛 [RUMF-1583][recorder] do not ignore empty text node during serialization ([#2237](https://github.com/DataDog/browser-sdk/pull/2237))
- 🐛 Fix `use_excluded_activity_urls` telemetry ([#2236](https://github.com/DataDog/browser-sdk/pull/2236))
- 🐛 when bridge is present, send a final view update on page exit ([#2234](https://github.com/DataDog/browser-sdk/pull/2234))
- 📝 Update FCP browser support ([#2187](https://github.com/DataDog/browser-sdk/pull/2187))
- 👷 use a separate job to deploy US1 ([#2228](https://github.com/DataDog/browser-sdk/pull/2228))

## v4.42.1

- 🐛 fix isolatedModules support ([#2209](https://github.com/DataDog/browser-sdk/pull/2209))
- 🐛 [RUMF-1576] fix support for tools that removes console.\* references ([#2210](https://github.com/DataDog/browser-sdk/pull/2210))
- 📦👷 include webpack, typescript and @types/express in common upgrades ([#2222](https://github.com/DataDog/browser-sdk/pull/2222))
- ⚡ remove spec files from npm packages ([#2224](https://github.com/DataDog/browser-sdk/pull/2224))
- 📦 [RUMF-1532] update webpack-related dependencies ([#2212](https://github.com/DataDog/browser-sdk/pull/2212))
- 📦 update vulnerable subdependency engine.io ([#2211](https://github.com/DataDog/browser-sdk/pull/2211))

## v4.42.0

- ✨[RUMF-1573] Allow to provide custom fingerprint to RUM errors ([#2189](https://github.com/DataDog/browser-sdk/pull/2189))
- ✨[RUMF-1508] Provide stack trace for all uncaught exceptions ([#2182](https://github.com/DataDog/browser-sdk/pull/2182))
- ✨[RUMF-1573] allow to add modifiable field paths with beforeSend ([#2186](https://github.com/DataDog/browser-sdk/pull/2186))
- 🐛 Revert Errors serialization behavior ([#2197](https://github.com/DataDog/browser-sdk/pull/2197))
- ♻️ [RUMF-1508] reorganise error handling ([#2181](https://github.com/DataDog/browser-sdk/pull/2181))

## v4.41.0

- ✨ [RUMF-1470] enable sanitize for user-provided data ([#2175](https://github.com/DataDog/browser-sdk/pull/2175))

## v4.40.0

- ♻️ [RUMF-1508] refactor error types / constants ([#2179](https://github.com/DataDog/browser-sdk/pull/2179))
- ✨ [RUMF-1530] enable sending replay metadata as json ([#2177](https://github.com/DataDog/browser-sdk/pull/2177))
- ✨ [RUMF-1479] enable heatmaps collection ([#2178](https://github.com/DataDog/browser-sdk/pull/2178))
- ✨ [RUMF-1534] send a view update when session is expiring ([#2166](https://github.com/DataDog/browser-sdk/pull/2166))
- ✨ [RUMF-1534] allow (some) view updates after session expiration ([#2167](https://github.com/DataDog/browser-sdk/pull/2167))
- 🐛 Fix exception when using wrong tracing parameters ([#2173](https://github.com/DataDog/browser-sdk/pull/2173))
- 🚨 add require-await rule and remove useless async ([#2132](https://github.com/DataDog/browser-sdk/pull/2132))
- ✨ [RUMF-1530] send replay metadata as json ([#2125](https://github.com/DataDog/browser-sdk/pull/2125))
- ✨ [RUMF-1533] flush pending data on session expiration ([#2150](https://github.com/DataDog/browser-sdk/pull/2150))
- ♻️ factorize LifeCycle and simplify its types ([#2165](https://github.com/DataDog/browser-sdk/pull/2165))

## v4.39.0

- ♻️ [RUMF-1533] extract the Flush logic into a reusable component ([#2144](https://github.com/DataDog/browser-sdk/pull/2144))
- 🔥 Cleanup unnecessary flags ([#2145](https://github.com/DataDog/browser-sdk/pull/2145))
- [REPLAY] Add public function to get the link to current Replay ([#2047](https://github.com/DataDog/browser-sdk/pull/2047))
- 🐛 [RUMF-1544] Fix badly polyfilled URL ([#2141](https://github.com/DataDog/browser-sdk/pull/2141))
- Add an eslint rule to disallow the use of too generic utility file names ([#2101](https://github.com/DataDog/browser-sdk/pull/2101))
- ♻️ [RUMF-1517] split tools utils ([#2128](https://github.com/DataDog/browser-sdk/pull/2128))
- ♻️ [RUMF-1505] make sure we don't use Zone.js addEventListener ([#2129](https://github.com/DataDog/browser-sdk/pull/2129))
- 🏷️ improve addEventListener typings ([#2127](https://github.com/DataDog/browser-sdk/pull/2127))
- 🐛[RUMF-1517] Remove specHelper export in src code ([#2126](https://github.com/DataDog/browser-sdk/pull/2126))
- ♻️ rename performance utils ([#2136](https://github.com/DataDog/browser-sdk/pull/2136))
- ✨ Support snippet as a valid file url for stack trace computation ([#2077](https://github.com/DataDog/browser-sdk/pull/2077))
- ✅ Remove feature flag test warning noise

## v4.38.0

- ✨ [RUMF-1510] Warn the user when a heavy context is used ([#2120](https://github.com/DataDog/browser-sdk/pull/2120))
- ♻️ [RUMF-1517] reorganise some components ([#2124](https://github.com/DataDog/browser-sdk/pull/2124))
- 🐛 [RUMF-1470] Sanitize - Fix size computation ([#2116](https://github.com/DataDog/browser-sdk/pull/2116))
- ✅ improve async calls collection ([#2123](https://github.com/DataDog/browser-sdk/pull/2123))
- 🔊 Collect url and base on failing URL build telemetry ([#2062](https://github.com/DataDog/browser-sdk/pull/2062))
- 📝 [RUMF-1526] simplify rum package README.md ([#2122](https://github.com/DataDog/browser-sdk/pull/2122))
- 📝 [RUMF-1526] simplify logs package README.md ([#2121](https://github.com/DataDog/browser-sdk/pull/2121))
- ♻️ [RUMF-1529] use an enum for experimental features ([#2113](https://github.com/DataDog/browser-sdk/pull/2113))
- ♻️ [RUMF-1517] split rum test utils ([#2117](https://github.com/DataDog/browser-sdk/pull/2117))
- ♻️ [RUMF-1517] split core specHelper ([#2111](https://github.com/DataDog/browser-sdk/pull/2111))
- ♻️ [RUMF-1517] rework test utils ([#2118](https://github.com/DataDog/browser-sdk/pull/2118))
- ♻️ [RUMF-1517] add test index files ([#2115](https://github.com/DataDog/browser-sdk/pull/2115))
- ♻️ [RUMF-1517] split domain utils ([#2105](https://github.com/DataDog/browser-sdk/pull/2105))

## v4.37.0

- ♻️[RUMF-1517] split rum-core specHelper ([#2106](https://github.com/DataDog/browser-sdk/pull/2106))
- ♻️[RUMF-1517] split scripts utils ([#2102](https://github.com/DataDog/browser-sdk/pull/2102))
- ✨[RUMF-1500] Remove some references to legacy bundles ([#2097](https://github.com/DataDog/browser-sdk/pull/2097))
- 📝 RUMF-1497 Update logger API documentation ([#2098](https://github.com/DataDog/browser-sdk/pull/2098))
- ✨ [RUMF-1518] implement a new API to stop the RUM session ([#2064](https://github.com/DataDog/browser-sdk/pull/2064))
- 🐛 ♻️ [RUMF 1470] Fix serialization issues ([#1971](https://github.com/DataDog/browser-sdk/pull/1971))
- ♻️ [RUMF-1505] introduce a safe `setInterval` helper function ([#2044](https://github.com/DataDog/browser-sdk/pull/2044))

## v4.36.0

- ✨ [RUMF-1497] Allow logger APIs to pass an Error parameter ([#2029](https://github.com/DataDog/browser-sdk/pull/2029))
- ⚗️ [RUMF-1522] Expose addFeatureFlagEvaluation ([#2096](https://github.com/DataDog/browser-sdk/pull/2096))
- 🐛 [RUMF-1491] fix error when calling `fetch` with an unexpected value as first parameter ([#2061](https://github.com/DataDog/browser-sdk/pull/2061))

## v4.35.0

- ✨[RUMF-1500] deploy new datacenter files ([#2049](https://github.com/DataDog/browser-sdk/pull/2049))

## v4.34.3

- 🐛 Handle undefined cancel idle callback ([#2045](https://github.com/DataDog/browser-sdk/pull/2045))
- ♻️ [RUMF-1500] tweak deployment scripts ([#2046](https://github.com/DataDog/browser-sdk/pull/2046))
- ♻️ [RUMF-1505] introduce and use a safe `setTimeout` helper function ([#2032](https://github.com/DataDog/browser-sdk/pull/2032))
- ♻️ [REPLAY] Avoid casting & add proper check instead of relying on try/catch ([#2016](https://github.com/DataDog/browser-sdk/pull/2016))

## v4.34.2

- 🐛 [RUMF-1443] fix Zone.js/Angular crash when recording the session ([#2030](https://github.com/DataDog/browser-sdk/pull/2030))
- 🐛 [REPLAY] Fix serialization for checkbox & radio ([#2021](https://github.com/DataDog/browser-sdk/pull/2021))
- ⚗️ [RUMF-1484] use pagehide as unload event ([#2020](https://github.com/DataDog/browser-sdk/pull/2020))

## v4.34.1

- 🐛 [RUMF-1493] Avoid infinite loop on `form > input[name="host"]` element ([#2017](https://github.com/DataDog/browser-sdk/pull/2017))
- 🐛 [RUMF-1485] Flush event when page becomes frozen ([#2015](https://github.com/DataDog/browser-sdk/pull/2015))
- 🐛 [RUMF-1296][rumf-1293] Fix dead click computation ([#1998](https://github.com/DataDog/browser-sdk/pull/1998))

## v4.34.0

- 🐛 fix Shadow DOM support on Microsoft Edge ([#2003](https://github.com/DataDog/browser-sdk/pull/2003))
- ✨ [RUMF-1469] introduce a new `proxy` initialization parameter ([#1947](https://github.com/DataDog/browser-sdk/pull/1947))

## v4.33.0

- 🐛 fix frustration animation in session replay ([#1999](https://github.com/DataDog/browser-sdk/pull/1999))
- ✨ Add new intake strategy for ap1 ([#1997](https://github.com/DataDog/browser-sdk/pull/1997))
- Revert "🔊 add view document_count in non-view events ([#1892](https://github.com/DataDog/browser-sdk/pull/1892))" ([#1959](https://github.com/DataDog/browser-sdk/pull/1959))
- 🐛 [REPLAY] Discard mouse/touch event without x/y position ([#1993](https://github.com/DataDog/browser-sdk/pull/1993))

## v4.32.1

- 🐛[RUMF-1450] stop computing coordinates for focus/blur records ([#1985](https://github.com/DataDog/browser-sdk/pull/1985))

## v4.32.0

- 🐛 ignore contenteditable elements for dead clicks ([#1986](https://github.com/DataDog/browser-sdk/pull/1986))
- 🐛 [RUMF-1476] Fix removednodes.foreach is not a function ([#1984](https://github.com/DataDog/browser-sdk/pull/1984))
- 🐛⚗ [RUMF-1293] discard dead clicks when activity occurs on pointerdown ([#1979](https://github.com/DataDog/browser-sdk/pull/1979))
- ⬆️ fix flaky test ([#1982](https://github.com/DataDog/browser-sdk/pull/1982))
- 🔊 Enable customer data telemetry ([#1983](https://github.com/DataDog/browser-sdk/pull/1983))
- ⚗🐛 [RUMF-1296] use pointerup to trigger click actions ([#1958](https://github.com/DataDog/browser-sdk/pull/1958))
- [REPLAY] Add telemetry for shadow dom ([#1978](https://github.com/DataDog/browser-sdk/pull/1978))
- ⬆️ fix Jasmine deprecation warning on unit tests/IE ([#1974](https://github.com/DataDog/browser-sdk/pull/1974))
- 🐛[RUMF-1465] collect data for disturbed response ([#1977](https://github.com/DataDog/browser-sdk/pull/1977))
- 🔊 [REPLAY] Add telemetry for shadow DOM ([#1975](https://github.com/DataDog/browser-sdk/pull/1975))

## v4.31.0

- ✨[REPLAY] Add support for shadow dom ([#1969](https://github.com/DataDog/browser-sdk/pull/1969))
- ✨[REPLAY] Keep Href from link even when importing CSS ([#1960](https://github.com/DataDog/browser-sdk/pull/1960))
- 🐛[RUMF-1465] fix missing data when fetch instrumented by zone.js ([#1942](https://github.com/DataDog/browser-sdk/pull/1942))
- ⚗️ 🐛 reset input state at the beginning of each click ([#1968](https://github.com/DataDog/browser-sdk/pull/1968))
- ⚗️ 🔊[RUMF-1467] Collect user data telemetry ([#1941](https://github.com/DataDog/browser-sdk/pull/1941))
- ⚗️ 🔊 [RUMF-1445] Check if the page was discarded before a resource ([#1945](https://github.com/DataDog/browser-sdk/pull/1945))

## v4.30.1

- ⚗️ [REPLAY] Add support for `adoptedStyleSheets` ([#1916](https://github.com/DataDog/browser-sdk/pull/1916))
- 🔊 [RUMF-1345] Revert log first untrusted events of each type ([#1940](https://github.com/DataDog/browser-sdk/pull/1940))
- 🐛 Fix `getInitConfiguration()` behaviour ([#1893](https://github.com/DataDog/browser-sdk/pull/1893))
- ⚡ Ignore modulepreload and prefetch in link tags ([#1921](https://github.com/DataDog/browser-sdk/pull/1921))
- ⚗️🔊 Collect page lifecycle states in resources ([#1890](https://github.com/DataDog/browser-sdk/pull/1890))

## v4.30.0

- ✨[RUMF-1397] init parameter standardisation ([#1917](https://github.com/DataDog/browser-sdk/pull/1917))

## v4.29.1

- ⚗️ [REPLAY] Experiment support for shadow DOM ([#1787](https://github.com/DataDog/browser-sdk/pull/1787))
- 🔊 [RUMF-1345] add telemetry logs on untrusted events ([#1910](https://github.com/DataDog/browser-sdk/pull/1910))
- 🔊 add view document_count in non-view events ([#1892](https://github.com/DataDog/browser-sdk/pull/1892))

## v4.29.0

- 🐛 [RUMF-1435] do not retry status 0 request while online ([#1891](https://github.com/DataDog/browser-sdk/pull/1891))
- ✨ [RUMF-1236] Add support for OTel headers ([#1832](https://github.com/DataDog/browser-sdk/pull/1832))
- 🐛[RUMF-1435] don't retry opaque response ([#1877](https://github.com/DataDog/browser-sdk/pull/1877))
- ✨ [RUMF-1425] enable request retry/throttle for replay intake ([#1819](https://github.com/DataDog/browser-sdk/pull/1819))
- 🐛 [RUMF-1421] keep updating the view event counters after view end ([#1864](https://github.com/DataDog/browser-sdk/pull/1864))

## v4.28.1

- Re-release v4.28.0 to work around a NPM packaging issue

## v4.28.0

- 🐛 [RUMF-1337] Fix incorrect fetch duration ([#1875](https://github.com/DataDog/browser-sdk/pull/1875))

## v4.27.1

- 🐛 [RUMF-1449] fix Zone support when **symbol** is missing ([#1872](https://github.com/DataDog/browser-sdk/pull/1872))

## v4.27.0

- ✨Allow internal analytics subdomain ([#1863](https://github.com/DataDog/browser-sdk/pull/1863))
- 🔊 Collect computed and perf entry durations ([#1861](https://github.com/DataDog/browser-sdk/pull/1861))
- 🐛 [RUMF-1449] workaround for Firefox memory leak when using Zone.js ([#1860](https://github.com/DataDog/browser-sdk/pull/1860))
- ✨ send data from the SDK to the extension ([#1850](https://github.com/DataDog/browser-sdk/pull/1850))
- ♻️ [RUMF-1440] improve feature flag collection implementation ([#1839](https://github.com/DataDog/browser-sdk/pull/1839))

## v4.26.0

- 🐛 [RUMF-1421] improve counters by filtering child events ([#1837](https://github.com/DataDog/browser-sdk/pull/1837))
- ✨ [RUMF-1435] Add transport api on events ([#1840](https://github.com/DataDog/browser-sdk/pull/1840))
- ⚗️ [RUMF-1337] add `fetch_duration` experiment to resolve incorrect fetch duration ([#1810](https://github.com/DataDog/browser-sdk/pull/1810))
- ✨ Move extension settings to a Settings panel ([#1847](https://github.com/DataDog/browser-sdk/pull/1847))
- ✨ Clear event list on page reload for SDK extension ([#1825](https://github.com/DataDog/browser-sdk/pull/1825))
- ⬆️ [RUMF-1434] fix yarn failing to install puppeteer on M1 mac ([#1843](https://github.com/DataDog/browser-sdk/pull/1843))
- ⬆️ [RUMF-1434] fix running e2e tests on M1 macs ([#1842](https://github.com/DataDog/browser-sdk/pull/1842))
- ✨ Improve event description message in developer extension ([#1831](https://github.com/DataDog/browser-sdk/pull/1831))
- ✨ [RUMF-1396] migrate extension to manifest v3 ([#1828](https://github.com/DataDog/browser-sdk/pull/1828))

## v4.25.0

- ⚡️ ⚗ [RUMF-1438] Collect feature flags ([#1827](https://github.com/DataDog/browser-sdk/pull/1827))
- ✨ Auto Flush for SDK extension ([#1824](https://github.com/DataDog/browser-sdk/pull/1824))

## v4.24.1

- ⏪ Revert "🐛 [RUMF-1410] Allow serialization of objects with cyclic references ([#1783](https://github.com/DataDog/browser-sdk/pull/1783))" ([#1821](https://github.com/DataDog/browser-sdk/pull/1821))
- 📈[RUMF-1432] Collect trackResources and trackLongTasks configs ([#1814](https://github.com/DataDog/browser-sdk/pull/1814))
- 🗑️ [RUMF-1433] Remove Preflight request Performance Entry check ([#1813](https://github.com/DataDog/browser-sdk/pull/1813))
- ✨[RUMF-1435] Add some retry info on events ([#1817](https://github.com/DataDog/browser-sdk/pull/1817))

## v4.24.0

- ⚗️✨ [RUMF-1379] heatmaps: enable descendant combined selectors ([#1811](https://github.com/DataDog/browser-sdk/pull/1811))
- ✨ [RUMF-1409] Provide setUser and related functions for logs SDK ([#1801](https://github.com/DataDog/browser-sdk/pull/1801))
- ⚗️ ✨ [RUMF-1425] use the retry/throttle transport strategy to send segments ([#1807](https://github.com/DataDog/browser-sdk/pull/1807))
- ♻️ [RUMF-1424] factorize page exit logic ([#1805](https://github.com/DataDog/browser-sdk/pull/1805))
- 📝 Clarify log SDK usage in the readme ([#1767](https://github.com/DataDog/browser-sdk/pull/1767))

## v4.23.3

- 🐛 [REPLAY-1075] Convert relative URLS to absolute in stylesheets ([#1792](https://github.com/DataDog/browser-sdk/pull/1792))
- 🐛 [RUMF-1423] prevent unexpected behavior when our xhr are reused ([#1797](https://github.com/DataDog/browser-sdk/pull/1797))
- 🐛 [RUMF-1410] Allow serialization of objects with cyclic references ([#1783](https://github.com/DataDog/browser-sdk/pull/1783))

## v4.23.2

- 🔉[RUMF-1423] Investigation for retry issue - part 2 ([#1793](https://github.com/DataDog/browser-sdk/pull/1793))

## v4.23.1

- 🔉[RUMF-1423] Add debug log for retry issue ([#1790](https://github.com/DataDog/browser-sdk/pull/1790))

## v4.23.0

- ✨[RUMF-1377] Enable new request strategy ([#1770](https://github.com/DataDog/browser-sdk/pull/1770))
- 🐛 [RUMF-1393] don't mask attributes used to create CSS selectors ([#1737](https://github.com/DataDog/browser-sdk/pull/1737))
- ⚗ [RUMF-1379] heatmap: experiment improved selector regarding unicity ([#1741](https://github.com/DataDog/browser-sdk/pull/1741))

## v4.22.0

- ⚡️ Enable telemetry configuration ([#1780](https://github.com/DataDog/browser-sdk/pull/1780))
- 🔊 [RUMF-1416] Use service distinguish log rum telemetry configuration ([#1774](https://github.com/DataDog/browser-sdk/pull/1774))
- ✨ accept functions in allowedTracingOrigins/excludedActivityUrls arguments list ([#1775](https://github.com/DataDog/browser-sdk/pull/1775))
- ⚗️ [RUMF-1405] remove mechanism to simulate intake issue ([#1768](https://github.com/DataDog/browser-sdk/pull/1768))
- 🔊 Collect configuration telemetry event ([#1760](https://github.com/DataDog/browser-sdk/pull/1760))

## v4.21.2

- ⚗️ [RUMF-1405] add mechanism to simulate intake issue ([#1757](https://github.com/DataDog/browser-sdk/pull/1757))

## v4.21.1

- 🐛 npm publish: skip publish confirmation ([#1755](https://github.com/DataDog/browser-sdk/pull/1755))

## v4.21.0

- ✨ [RUMF-1353] Collect error causes ([#1740](https://github.com/DataDog/browser-sdk/pull/1740))
- 🐛 [RUMF-1276] handle performance entry without `toJSON` ([#1751](https://github.com/DataDog/browser-sdk/pull/1751))
- 🐛 handle undefined policy ([#1752](https://github.com/DataDog/browser-sdk/pull/1752))

## v4.20.0

- ✨ [RUMF-1391] Introduce trackResources, trackLongTasks and sessionReplaySampleRate ([#1744](https://github.com/DataDog/browser-sdk/pull/1744))
- ♻️ [RUMF-1368] use the PointerDown event target for click actions ([#1731](https://github.com/DataDog/browser-sdk/pull/1731))
- ⚗ [RUMF-1379] use experimented CSS selectors strategies by default ([#1738](https://github.com/DataDog/browser-sdk/pull/1738))

## v4.19.1

- 🐛 [RUMF-1369] Exclude error message from stacktrace parsing ([#1725](https://github.com/DataDog/browser-sdk/pull/1725))
- 🐛 [RUMF-1384] Filter abnormal TTFB values ([#1729](https://github.com/DataDog/browser-sdk/pull/1729))
- 🐛 [RUMF-1378] do not mask action name attributes ([#1721](https://github.com/DataDog/browser-sdk/pull/1721))
- ⚗️ [RUMF-1378] use stable attributes when computing heatmap selector ([#1724](https://github.com/DataDog/browser-sdk/pull/1724))
- ⚗️ [RUMF-1379] heatmaps: refine selectors pass 2 ([#1726](https://github.com/DataDog/browser-sdk/pull/1726))
- ⚗️ [RUMF-1351] tweak retry strategy ([#1723](https://github.com/DataDog/browser-sdk/pull/1723))
- ⚗️ [RUMF-1351] retry request on timeout ([#1728](https://github.com/DataDog/browser-sdk/pull/1728))

## v4.19.0

- ✨ [RUMF-1286] test for expected features before starting recording ([#1719](https://github.com/DataDog/browser-sdk/pull/1719))
- ✨ [RUMF-1371] Collect view time to first byte ([#1717](https://github.com/DataDog/browser-sdk/pull/1717))
- 📝 Fix `actionNameAttribute` broken link ([#1708](https://github.com/DataDog/browser-sdk/pull/1708))
- ⚗️🔉 [RUMF-1351] add error when reaching max events size queued for upload ([#1716](https://github.com/DataDog/browser-sdk/pull/1716))
- ⚗️🔉 [RUMF-1351] retry: add extra context to queue full log ([#1714](https://github.com/DataDog/browser-sdk/pull/1714))
- ⚗️✨[RUMF-1351] experiment request retry strategy ([#1700](https://github.com/DataDog/browser-sdk/pull/1700))

## v4.18.1

- 🐛 [RUMF-1333] fix keepalive support check ([#1712](https://github.com/DataDog/browser-sdk/pull/1712))

## v4.18.0

- ✨ [RUMF-1306] Send the tracing sample rate in rule_psr for resources ([#1669](https://github.com/DataDog/browser-sdk/pull/1669)), ([#1705](https://github.com/DataDog/browser-sdk/pull/1705))
- ✨ [RUMF-1333] Send request with fetch keepalive + fallback ([#1701](https://github.com/DataDog/browser-sdk/pull/1701)), ([#1682](https://github.com/DataDog/browser-sdk/pull/1682))
- ✨ [RUMF-1309] Implement nested CSS support ([#1699](https://github.com/DataDog/browser-sdk/pull/1699))
- 🐛 Fix instrumention of null function with 3rd party wrapper ([#1570](https://github.com/DataDog/browser-sdk/pull/1570)) ([#1697](https://github.com/DataDog/browser-sdk/pull/1697))

## v4.17.2

- 🐛 [RUMF-1344] scroll positions: remove fallback for null scrollingElement ([#1694](https://github.com/DataDog/browser-sdk/pull/1694))
- ⚗️ [RUMF-1356] selectors using stable attributes and no class names ([#1689](https://github.com/DataDog/browser-sdk/pull/1689))
- 👷 [RUMF-1357] Add a peer dependency between rum and logs packages ([#1668](https://github.com/DataDog/browser-sdk/pull/1668))

## v4.17.1

- 🐛 [RUMF-1344] try to improve document scrolling element handling ([#1688](https://github.com/DataDog/browser-sdk/pull/1688))
- ✨⚗ [RUMF-1355] add selector with stable attributes ([#1684](https://github.com/DataDog/browser-sdk/pull/1684))

## v4.17.0

- ✨ [RUMF-1315] Extend user object methods ([#1641](https://github.com/DataDog/browser-sdk/pull/1641))
- ⚡[RUMF-1344] Serialize scroll positions only for full snapshots ([#1670](https://github.com/DataDog/browser-sdk/pull/1670))
- ⚡ [RUMF-1344] Access scroll attributes only on initial full snapshot ([#1680](https://github.com/DataDog/browser-sdk/pull/1680))
- ⚗️ [RUMF-1346] heatmaps: move action event attributes ([#1667](https://github.com/DataDog/browser-sdk/pull/1667))
- 🐛 [RUMF-1239] Hide placeholder value when privacy set to mask ([#1660](https://github.com/DataDog/browser-sdk/pull/1660))
- 🐛 fix compatibility check ([#1685](https://github.com/DataDog/browser-sdk/pull/1685))

## v4.16.1

- 🐛 [RUMF-1274] track request to undefined/null URL ([#1665](https://github.com/DataDog/browser-sdk/pull/1665))

## v4.16.0

- ✨ [REPLAY-898] Recording Frustration signals (dead, error & rage clicks) for session replay ([#1632](https://github.com/DataDog/browser-sdk/pull/1632))
- 🐛 [RUMF-1310] handle extra stacktrace parsing cases ([#1647](https://github.com/DataDog/browser-sdk/pull/1647))
- 🐛 improve `jsonStringify` implementation ([#1653](https://github.com/DataDog/browser-sdk/pull/1653))
- 🔒 [RUMF-1335] fix incorrect string escape ([#1651](https://github.com/DataDog/browser-sdk/pull/1651))

## v4.15.0

- 🐛 frustration signals: track window open ([#1631](https://github.com/DataDog/browser-sdk/pull/1631))
- 🐛 [RUMF-1327] rum synthetics: fix logs session conflict ([#1629](https://github.com/DataDog/browser-sdk/pull/1629))
- 🔊 Add feature flags to telemetry events ([#1625](https://github.com/DataDog/browser-sdk/pull/1625))
- ✨[RUMF-1314] Expose a DD_LOGS.getInternalContext ([#1626](https://github.com/DataDog/browser-sdk/pull/1626))
- 🐛 [RUMF-1273] fix BUILD_MODE scope ([#1627](https://github.com/DataDog/browser-sdk/pull/1627))

## v4.14.0

- ✨ [RUMF-1211] release Frustration Signals publicly ([#1617](https://github.com/DataDog/browser-sdk/pull/1617))
- 🐛 [RUMF-1294] ignore dead clicks based on the click event target ([#1610](https://github.com/DataDog/browser-sdk/pull/1610))
- 📝 Fixing intrapage broken links ([#1613](https://github.com/DataDog/browser-sdk/pull/1613))
- 📝 Removes Extra Link ([#1612](https://github.com/DataDog/browser-sdk/pull/1612))
- 🐛 [RUMF-1297] frustration signals: track input changes ([#1603](https://github.com/DataDog/browser-sdk/pull/1603))
- 📝 DOCS-2277 Browser Monitoring Edits ([#1572](https://github.com/DataDog/browser-sdk/pull/1572))
- 🐛 [RUMF-1209] frustration signals: track selection change ([#1596](https://github.com/DataDog/browser-sdk/pull/1596))

## v4.13.0

- ✨ Enable service and version update on startView ([#1601](https://github.com/DataDog/browser-sdk/pull/1601))

## v4.12.0

- 🐛 [RUMF-1305] forbid the usage of `Date.now` ([#1600](https://github.com/DataDog/browser-sdk/pull/1600))
- 🔊 Clear batch before send to allow telemetry in httpRequest.send ([#1594](https://github.com/DataDog/browser-sdk/pull/1594))
- ⚗✨ [RUMF-1288] Collect viewport size ([#1584](https://github.com/DataDog/browser-sdk/pull/1584))

## v4.11.5

- 🐛 [RUMF-1303] stop forwarding network errors when forwardErrorsToLogs is false ([#1591](https://github.com/DataDog/browser-sdk/pull/1591))
- ♻️ Simplify RUM assembly ([#1588](https://github.com/DataDog/browser-sdk/pull/1588))

## v4.11.4

- 🏷️ adjust types to allow updating the SDK in Datadog app ([#1587](https://github.com/DataDog/browser-sdk/pull/1587))
- [RUMF-1280] collect click position ([#1566](https://github.com/DataDog/browser-sdk/pull/1566))

## v4.11.3

- ✨ improve developer extension ([#1580](https://github.com/DataDog/browser-sdk/pull/1580))
- 🐛 [RUMF-1267] remove last circular dependencies ([#1577](https://github.com/DataDog/browser-sdk/pull/1577))

## v4.11.2

- 🏷️ [RUMF-1256] adjust StyleSheetRule records to support index paths ([#1571](https://github.com/DataDog/browser-sdk/pull/1571))
- 🐛 [RUMF-1267] resolve remaining cyclic dependencies related to telemetry ([#1567](https://github.com/DataDog/browser-sdk/pull/1567))
- 📝 Browser Monitoring Edits ([#1563](https://github.com/DataDog/browser-sdk/pull/1563))

## v4.11.1

- ♻️ [RUMF-1190] cleanup telemetry ([#1560](https://github.com/DataDog/browser-sdk/pull/1560))
- ♻️ [RUMF-1267] remove circular dependencies part 1 ([#1559](https://github.com/DataDog/browser-sdk/pull/1559))
- ♻️ [RUMF-1277] rename frustration types ([#1557](https://github.com/DataDog/browser-sdk/pull/1557))

## v4.11.0

- ✨ [RUMF-1262] ignore some URLs when watching the page activity ([#1536](https://github.com/DataDog/browser-sdk/pull/1536))
- ✨ [RUMF-1191] enable telemetry on us1 site ([#1554](https://github.com/DataDog/browser-sdk/pull/1554))

## v4.10.4

- ✨ [RUMF-1191] enable telemetry on eu site ([#1551](https://github.com/DataDog/browser-sdk/pull/1551))
- ✨ [RUMF-1264] scrub customer frames from telemetry errors ([#1546](https://github.com/DataDog/browser-sdk/pull/1546))

## v4.10.3

- 🐛 Fix dependency issue ([#1549](https://github.com/DataDog/browser-sdk/pull/1549))

## v4.10.2

- ✨ rename Replay plan to Premium plan ([#1534](https://github.com/DataDog/browser-sdk/pull/1534))
- ✨ enable telemetry on us3 site ([#1544](https://github.com/DataDog/browser-sdk/pull/1544))

## v4.10.1

- ✨ enable telemetry on us5 site ([#1540](https://github.com/DataDog/browser-sdk/pull/1540))

## v4.10.0

- ✨[RUMF-1253] add `tracingSampleRate` option ([#1526](https://github.com/DataDog/browser-sdk/pull/1526))
- ⚗️✨ [RUMF-1258] stop ongoing action on view end ([#1528](https://github.com/DataDog/browser-sdk/pull/1528))
- 🐛 [RUMF-1259] support Zone.js < 0.8.6 ([#1530](https://github.com/DataDog/browser-sdk/pull/1530))
- ✨ add a button to clear events in the developer extension ([#1527](https://github.com/DataDog/browser-sdk/pull/1527))
- ⚗✨ [RUMF-1210] add a `trackFrustrations` initialization parameter ([#1524](https://github.com/DataDog/browser-sdk/pull/1524))
- ✨[RUMF-1257] prevent dual shipping of telemetry events ([#1523](https://github.com/DataDog/browser-sdk/pull/1523))
- ✨ [RUMF-1251] allow to enable telemetry by site ([#1520](https://github.com/DataDog/browser-sdk/pull/1520))

## v4.9.0

- ✨ Upgraded console logger to log the proper levels ([#1501](https://github.com/DataDog/browser-sdk/pull/1501))
- ♻️ [RUMF-1178] New logger assembly flow ([#1497](https://github.com/DataDog/browser-sdk/pull/1497))
- ⚗✨ [RUMF-1209] introduce "dead" and "error" frustration types ([#1487](https://github.com/DataDog/browser-sdk/pull/1487))
- ⚗✨ [RUMF-1209] collect rage clicks ([#1488](https://github.com/DataDog/browser-sdk/pull/1488))
- ⚗✨ [RUMF-1214] implement frustration signals counters ([#1511](https://github.com/DataDog/browser-sdk/pull/1511))

## v4.8.1

- 🐛 [RUMF-1240] fix attribute mutating to an empty value ([#1512](https://github.com/DataDog/browser-sdk/pull/1512))
- ⚗️ [RUMF-1182] add telemetry sample rate ([#1510](https://github.com/DataDog/browser-sdk/pull/1510))
- 💡 Update links to api key docs ([#1508](https://github.com/DataDog/browser-sdk/pull/1508))

## v4.8.0

- ✨ [RUMF-1192] forward Reports to Datadog ([#1506](https://github.com/DataDog/browser-sdk/pull/1506))
- ✨ [RUMF-1192] forward `console.*` logs to Datadog ([#1505](https://github.com/DataDog/browser-sdk/pull/1505))
- 📝 fix documentation for `proxyUrl` documentation ([#1503](https://github.com/DataDog/browser-sdk/pull/1503))
- ✨ [RUMF-1237] The event bridge allowed hosts should also match subdomains ([#1499](https://github.com/DataDog/browser-sdk/pull/1499))
- 📝 add `replaySampleRate` to README examples ([#1370](https://github.com/DataDog/browser-sdk/pull/1370))

## v4.7.1

- 🐛 Adjust records generated during view change so their date matches the view date ([#1486](https://github.com/DataDog/browser-sdk/pull/1486))
- ⚗✨ [RUMF-1224] remove console APIs prefix ([#1479](https://github.com/DataDog/browser-sdk/pull/1479))
- ♻️ [RUMF-1178] improve logs assembly part 2 ([#1463](https://github.com/DataDog/browser-sdk/pull/1463))
- ⚗✨ Allow update service version with start view ([#1448](https://github.com/DataDog/browser-sdk/pull/1448))
- ⚗✨ [RUMF-1208] don't discard automatic action on view creation ([#1451](https://github.com/DataDog/browser-sdk/pull/1451))
- ⚗✨ [RUMF-1207] collect concurrent actions ([#1434](https://github.com/DataDog/browser-sdk/pull/1434))
- ♻️ [RUMF-1207] collect concurrent actions groundwork - move action history closer to action collection ([#1432](https://github.com/DataDog/browser-sdk/pull/1432))

## v4.7.0

Note: The Logs Browser SDK 3.10.1 (released on December 21th, 2021) unexpectedly changed the initialization parameter `forwardErrorsToLogs` default value from `true` to `false`. This release restores the default value to `true`, so Logs Browser SDK users who don't specify this parameter will have errors forwarded as logs.

- 🐛 [RUMF-1217] restore forwardErrorsToLogs default value to `true` ([#1433](https://github.com/DataDog/browser-sdk/pull/1433))
- 🐛 [RUMF-1203] fix `stopSessionReplayRecording` instrumentation cleanup ([#1442](https://github.com/DataDog/browser-sdk/pull/1442))
- ♻️ 🐛 [RUMF-1178] fix logs displayed twice in the console ([#1425](https://github.com/DataDog/browser-sdk/pull/1425))
- 📝 Update browser config to include SDK version ([#1380](https://github.com/DataDog/browser-sdk/pull/1380))

## v4.6.1

- 🐛 fix build-env replacement in npm packages ([#1389](https://github.com/DataDog/browser-sdk/pull/1389))

## v4.6.0

- 📦 [RUMF-1162] update developer-extension ([#1379](https://github.com/DataDog/browser-sdk/pull/1379))
- 🔥 [RUMF-1198] remove problematic and useless code from the DeflateWorker ([#1378](https://github.com/DataDog/browser-sdk/pull/1378))
- ⚗️✨ [RUMF-1175] collect reports and csp violation ([#1332](https://github.com/DataDog/browser-sdk/pull/1332))
- ⚗️ [RUMF-1181] collect telemetry events ([#1374](https://github.com/DataDog/browser-sdk/pull/1374))
- 📄 Update documentation ([#1362](https://github.com/DataDog/browser-sdk/pull/1362))
- ♻️ [RUMF-1181] preliminary refactorings for telemetry events collection ([#1371](https://github.com/DataDog/browser-sdk/pull/1371))
- 🎨 Avoid template syntax when not needed ([#1372](https://github.com/DataDog/browser-sdk/pull/1372))
- 📦 [RUMF-1168] update typescript ([#1368](https://github.com/DataDog/browser-sdk/pull/1368))
- ⚡️ [RUMF-1171] prefer const enums ([#1364](https://github.com/DataDog/browser-sdk/pull/1364))
- 🔥 Clear remaining code of network error removal ([#1367](https://github.com/DataDog/browser-sdk/pull/1367))
- ⚡️ Process buffered performance entries in an idle callback ([#1337](https://github.com/DataDog/browser-sdk/pull/1337))
- ⚡️ [RUMF-1043] remove TSLib dependency ([#1347](https://github.com/DataDog/browser-sdk/pull/1347))
- ⚗️✨[RUMF-1188] add telemetry event types ([#1353](https://github.com/DataDog/browser-sdk/pull/1353))

## v4.5.0

- ⚡️ [RUMF-1115] throttle view updates by addTiming ([#1355](https://github.com/DataDog/browser-sdk/pull/1355))
- 📝 Update the configuration of the Browser Sessions ([#1322](https://github.com/DataDog/browser-sdk/pull/1322))
- ✨ [RUMF-1177] add index_in_view to segment meta ([#1342](https://github.com/DataDog/browser-sdk/pull/1342))
- ✨ [RUMF-1103] enable RUM tracking inside mobile webviews ([#1333](https://github.com/DataDog/browser-sdk/pull/1333))
- ⚗ [RUMF-1176] collect other console logs new ([#1316](https://github.com/DataDog/browser-sdk/pull/1316))

## v4.4.0

- ✨ [RUMF-1180] add `error.source_type` attribute ([#1328](https://github.com/DataDog/browser-sdk/pull/1328))
- ⚡️ [RUMF-1169] cleanup compute stack trace ([#1335](https://github.com/DataDog/browser-sdk/pull/1335))
- 🐛 [RUMF-1079] limit session inconsistencies issue on chromium browsers ([#1327](https://github.com/DataDog/browser-sdk/pull/1327))

## v4.3.0

- ✨ [RUMF-1135] expose SDK version through global variable ([#1278](https://github.com/DataDog/browser-sdk/pull/1278))
- ✨ [RUMF-1174] forward event to bridge with rum type ([#1309](https://github.com/DataDog/browser-sdk/pull/1309))
- 🐛 [RUMF-1153] fix initial view loading time computation ([#1315](https://github.com/DataDog/browser-sdk/pull/1315))
- ⚗ [RUMF-1079] restrict cookie-lock to chromium browsers ([#1283](https://github.com/DataDog/browser-sdk/pull/1283))

## v4.2.0

- ⚡️ [RUMF-1113] Notify performance entries by batch ([#1255](https://github.com/DataDog/browser-sdk/pull/1255))
- 🐛 [RUMF-1147] Implement TextEncoder().encode fallback for replay encorder ([#1269](https://github.com/DataDog/browser-sdk/pull/1269))
- ✨ [RUMF-1146] add 'source:browser' to all RUM events ([#1271](https://github.com/DataDog/browser-sdk/pull/1271))
- ⚡️ [RUMF-1111] limit the number of bytes read from the response ([#1264](https://github.com/DataDog/browser-sdk/pull/1264))
- ✨ [REPLAY-564] enable visual viewport recording ([#1247](https://github.com/DataDog/browser-sdk/pull/1247))
- 📝 add clarification to config example ([#1268](https://github.com/DataDog/browser-sdk/pull/1268))
- ⚡️ [RUMF-1111] compute response text in trackNetworkError ([#1263](https://github.com/DataDog/browser-sdk/pull/1263))
- 📝 [RUMF-1137] replace major changes description by links to the upgrade guide ([#1265](https://github.com/DataDog/browser-sdk/pull/1265))
- ⚗ [RUMF-1079] tweak max number of lock retries ([#1262](https://github.com/DataDog/browser-sdk/pull/1262))

## v4.1.0

- 🐛 [RUMF-1143] make sure to drop LCP timings if the page was previously hidden ([#1259](https://github.com/DataDog/browser-sdk/pull/1259))
- ⚗🐛 [RUMF-1079] add lock mechanism for session cookie writes ([#1230](https://github.com/DataDog/browser-sdk/pull/1230))
- ✨ [RUMF-1119] Implement dual ship for other orgs ([#1248](https://github.com/DataDog/browser-sdk/pull/1248))
- ✨ [RUMF-1109] Add event rate limiters for loggers ([#1243](https://github.com/DataDog/browser-sdk/pull/1243))
- ⚡️ [REPLAY-565] ♻️ Remove URL "relative to absolute" transformation ([#1244](https://github.com/DataDog/browser-sdk/pull/1244))

## v4.0.1

- 🐛 let the backend to most of the tags sanitization ([#1252](https://github.com/DataDog/browser-sdk/pull/1252))
- 🐛 remove child with action-names innerText instead of replacing them ([#1251](https://github.com/DataDog/browser-sdk/pull/1251))
- 📝 Add module convention to contributing ([#1240](https://github.com/DataDog/browser-sdk/pull/1240))
- ⚡️ [RUMF-1030] Decrease BoundedBuffer limitation to 500 ([#1242](https://github.com/DataDog/browser-sdk/pull/1242))

## v4.0.0

See our [upgrade guide](https://docs.datadoghq.com/real_user_monitoring/guide/browser-sdk-upgrade/#from-v3-to-v4) for a comprehensive list of breaking changes introduced by this major version.

### Changes

- 💥 improve privacy computation on a single node ([#1226](https://github.com/DataDog/browser-sdk/pull/1226))
- 💥 [RUMF-1098] move init options into their related interfaces ([#1232](https://github.com/DataDog/browser-sdk/pull/1232))
- 💥 [RUMF-1093] deprecated proxyhost option ([#1227](https://github.com/DataDog/browser-sdk/pull/1227))
- 💥 [RUMF-1124] Use the programmatic action attribute instead of innertext ([#1200](https://github.com/DataDog/browser-sdk/pull/1200))
- 💥 [RUMF-1094] remove deprecated privacy attributes ([#1224](https://github.com/DataDog/browser-sdk/pull/1224))
- 💥 [RUMF-1092] use a WeakMap to store XHR context ([#1222](https://github.com/DataDog/browser-sdk/pull/1222))
- 💥 [RUMF-1090] update minimal version to 3.8.2 ([#1219](https://github.com/DataDog/browser-sdk/pull/1219))
- 💥 [RUMF-827] sanitize tags ([#1218](https://github.com/DataDog/browser-sdk/pull/1218))
- 💥 [RUMF-1089] Cleanup legacy intake URLs ([#1214](https://github.com/DataDog/browser-sdk/pull/1214))

## v3.11.0

- ✨ [ci-visibility] Link CI Visibility and RUM ([#1192](https://github.com/DataDog/browser-sdk/pull/1192))

## v3.10.1

- ♻️ [RUMF-1097] revamp configuration - rum ([#1221](https://github.com/DataDog/browser-sdk/pull/1221))
- 🐛 [RUMF-1122] fix view updates while session is expired ([#1228](https://github.com/DataDog/browser-sdk/pull/1228))
- 🐛 Fix proxy url intake detection ([#1223](https://github.com/DataDog/browser-sdk/pull/1223))
- ♻️ [RUMF-1097] revamp configuration - logs ([#1217](https://github.com/DataDog/browser-sdk/pull/1217))

## v3.10.0

- ♻ [RUMF-1097] revamp internal configuration - core ([#1216](https://github.com/DataDog/browser-sdk/pull/1216))
- ♻️ [RUMF-1083] rework session management API ([#1197](https://github.com/DataDog/browser-sdk/pull/1197))
- ♻️ [RUMF-1083] introduce session context history ([#1187](https://github.com/DataDog/browser-sdk/pull/1187))
- ♻️ [RUMF-1083] rework session cookie cache ([#1180](https://github.com/DataDog/browser-sdk/pull/1180))

## v3.9.0

- 🐛 remove readonly from all LogsEvent properties ([#1198](https://github.com/DataDog/browser-sdk/pull/1198))
- ⚗✨ [RUMF-1085] implement the `synthetics.injected` field ([#1194](https://github.com/DataDog/browser-sdk/pull/1194))
- ⚗✨ [RUMF-1047] implement a RUM synthetics entry point ([#1188](https://github.com/DataDog/browser-sdk/pull/1188))
- ✨ [RUMF-1082] enable record-at-dom-loaded ([#1182](https://github.com/DataDog/browser-sdk/pull/1182))
- 📝 improve site parameter doc ([#1189](https://github.com/DataDog/browser-sdk/pull/1189))
- ⚗✨ [RUMF-1071] forward internal monitoring to bridge ([#1177](https://github.com/DataDog/browser-sdk/pull/1177))
- ⚗✨ [RUMF-1070] forward logs event to bridge ([#1155](https://github.com/DataDog/browser-sdk/pull/1155))
- ⚗ [RUMF-1068] Forward browser_sdk_version to mobile ([#1162](https://github.com/DataDog/browser-sdk/pull/1162))
- 📝 add details about sampling configuration ([#1186](https://github.com/DataDog/browser-sdk/pull/1186))
- ⚗✨ [RUMF-1084] ignore init if a RUM instance is or will be injected by synthetics ([#1170](https://github.com/DataDog/browser-sdk/pull/1170))

## v3.8.0

- ⚗ [RUMF-1082] start recording when the DOM is ready ([#1164](https://github.com/DataDog/browser-sdk/pull/1164))
- 🐛 [RUMF-1077] use cookies to get Synthetics context ([#1161](https://github.com/DataDog/browser-sdk/pull/1161))
- ✨ [RUMF-1074] bridge host checking ([#1157](https://github.com/DataDog/browser-sdk/pull/1157))
- ⚗[REPLAY-341] Add VisualViewport tracking (Pinch Zoom) ([#1118](https://github.com/DataDog/browser-sdk/pull/1118))

## v3.7.0

- ✨ [RUMF-1067] forward rum event to bridge ([#1148](https://github.com/DataDog/browser-sdk/pull/1148))
- 🐛 [RUMF-1062] fix support for Safari 11.0 ([#1154](https://github.com/DataDog/browser-sdk/pull/1154))
- 📄 [RUMF-1075] add missing initialization parameters ([#1152](https://github.com/DataDog/browser-sdk/pull/1152))
- 🐛 [Internal monitoring] use monitoring api key for monitoring requests ([#1147](https://github.com/DataDog/browser-sdk/pull/1147))

## v3.6.13

- 🐛 [RUMF-1060] fix failing worker detection in Firefox ([#1139](https://github.com/DataDog/browser-sdk/pull/1139))

## v3.6.12

- 🐛 Do not trace requests when the session is not tracked ([#1131](https://github.com/DataDog/browser-sdk/pull/1131))
- 🔊 [RUMF-1041] add lcp info on view events ([#1129](https://github.com/DataDog/browser-sdk/pull/1129))
- 🔇 [RUMF-1021] remove monitoring on cookie ([#1132](https://github.com/DataDog/browser-sdk/pull/1132))
- 🐛 Discard views and actions with negative loading time ([#1122](https://github.com/DataDog/browser-sdk/pull/1122))

## v3.6.11

- ♻️ [RUMF-1046] instrument method implementation ([#1117](https://github.com/DataDog/browser-sdk/pull/1117))
- 🔊 [RUMF-1021] improve cookie monitoring ([#1120](https://github.com/DataDog/browser-sdk/pull/1120))

## v3.6.10

- Revert "⚗[REPLAY-341] Add VisualViewport tracking (Pinch Zoom) ([#1089](https://github.com/DataDog/browser-sdk/pull/1089))" ([#1115](https://github.com/DataDog/browser-sdk/pull/1115))

## v3.6.9

- [RUMF-1045] rely on browser detection to check for innerText support ([#1110](https://github.com/DataDog/browser-sdk/pull/1110))
- ⚗[REPLAY-341] Add VisualViewport tracking (Pinch Zoom) ([#1089](https://github.com/DataDog/browser-sdk/pull/1089))

## v3.6.8

- 🐛 [RUMF-1040] Remove long task for lite plan ([#1103](https://github.com/DataDog/browser-sdk/pull/1103))
- ⚗ [REPLAY-465] Base tag support (feature flagged): Remove URL transformation from relative to absolute ([#1106](https://github.com/DataDog/browser-sdk/pull/1106))

## v3.6.7

- 🔊 [RUMF-1036] Add negative loading time internal monitoring ([#1095](https://github.com/DataDog/browser-sdk/pull/1095))

## v3.6.6

- 🐛 [RUMF-1021] fix regression on renew session ([#1096](https://github.com/DataDog/browser-sdk/pull/1096))

## v3.6.5

- 🐛 [RUMF-1033] request parameters into proxy url ([#1087](https://github.com/DataDog/browser-sdk/pull/1087))
- [RUMF-1034] allow passing `undefined` options to RUM and Logs init ([#1082](https://github.com/DataDog/browser-sdk/pull/1082))
- 🔊 [RUMF-1021] add extra monitoring on session type change ([#1091](https://github.com/DataDog/browser-sdk/pull/1091))

## v3.6.4

- ✨ [RUMF-1000] add a custom time parameter to `addTiming` ([#1079](https://github.com/DataDog/browser-sdk/pull/1079))
- 🐛 [RUMF-1021] clear cookie cache before expanding cookie ([#1080](https://github.com/DataDog/browser-sdk/pull/1080))

## v3.6.3

- [REPLAY-328][rumf-1035] gracefully handle recorder Worker initialisation crash ([#1068](https://github.com/DataDog/browser-sdk/pull/1068))
- 🔊 Add monitoring on session type change ([#1075](https://github.com/DataDog/browser-sdk/pull/1075))

## v3.6.2

- 🔊 Add extra monitoring info on lite session with replay ([#1072](https://github.com/DataDog/browser-sdk/pull/1072))

## v3.6.1

- ⚡ [RUMF-1022] remove `__sn` property in nodes ([#1069](https://github.com/DataDog/browser-sdk/pull/1069))
- ♻️ [RUMF-1015] use the url corresponding to the start of the event ([#1063](https://github.com/DataDog/browser-sdk/pull/1063))

## v3.6.0

- ✨ [RUMF-1028] enable privacy by default ([#1049](https://github.com/DataDog/browser-sdk/pull/1049))
- ✨ [RUMF-1020] enable intake v2 ([#1048](https://github.com/DataDog/browser-sdk/pull/1048))

## v3.5.0

- ✨ Add rate limit on actions ([#1058](https://github.com/DataDog/browser-sdk/pull/1058))
- ✨ Remove focus feature flag ([#1053](https://github.com/DataDog/browser-sdk/pull/1053))
- ✨ [RUMF-1029] remove the limit on view.loading_time ([#1054](https://github.com/DataDog/browser-sdk/pull/1054))
- ✨ Discard long FCP and LCP ([#1045](https://github.com/DataDog/browser-sdk/pull/1045))
- 📝 Add proxyUrl option documentation ([#1050](https://github.com/DataDog/browser-sdk/pull/1050))
- ⚡️Introducing new max for foreground periods ([#1032](https://github.com/DataDog/browser-sdk/pull/1032))

## v3.4.1

- 🔊 [RUMF-976] add info to monitor failing xhr fallback ([#1035](https://github.com/DataDog/browser-sdk/pull/1035))
- 🐛 MutationObserver bug fix for privacy level ([#1038](https://github.com/DataDog/browser-sdk/pull/1038))

## v3.4.0

- ForegroundContext: Remove monitoring & ignore untrusted events ([#1029](https://github.com/DataDog/browser-sdk/pull/1029))
- ✨ [RUMF-992] New CLS implementation ([#1026](https://github.com/DataDog/browser-sdk/pull/1026))

## v3.3.1

- 🐛 [RUMF-1005] Fix dd-request-id endpoint query param ([#1018](https://github.com/DataDog/browser-sdk/pull/1018))

## v3.3.0

- ✨ [RUMF-993] New proxy strategy ([#1016](https://github.com/DataDog/browser-sdk/pull/1016))
- 🐛 [RUMF-1012] fix console.error loop on npm setup ([#1027](https://github.com/DataDog/browser-sdk/pull/1027))
- 🐛 [REPLAY-371] Truncate long "data:" URIs ([#1021](https://github.com/DataDog/browser-sdk/pull/1021))

## v3.2.0

- ✨ [RUMF-994] support intake v2 ([#1013](https://github.com/DataDog/browser-sdk/pull/1013))
- ✨ [RUMF-998] introduce the initialPrivacyLevel configuration option ([#1004](https://github.com/DataDog/browser-sdk/pull/1004))
- 🐛 [RUMF-997] dont take a FullSnapshot on view creation during session renew ([#1011](https://github.com/DataDog/browser-sdk/pull/1011))
- 🐛 prevent recording to start when session renewed before onload ([#1009](https://github.com/DataDog/browser-sdk/pull/1009))
- ✨ [RUMF-996] set synthetics ids on RUM events ([#1007](https://github.com/DataDog/browser-sdk/pull/1007))

## v3.1.3

- ⚗✨[REPLAY-336] Privacy by Default ([#951](https://github.com/DataDog/browser-sdk/pull/951))
- ⚗✨ [REPLAY-379] add replay stats on view (getter edition) ([#994](https://github.com/DataDog/browser-sdk/pull/994))
- 📝 Update Readme for v3 cdn links ([#999](https://github.com/DataDog/browser-sdk/pull/999))
- 🐛[RUMF-990] restore global check to detect synthetics sessions ([#997](https://github.com/DataDog/browser-sdk/pull/997))

## v3.1.2

- ✨[RUMF-970] enable buffered PerformanceObserver ([#995](https://github.com/DataDog/browser-sdk/pull/995))
- Limit log monitoring + add more details ([#990](https://github.com/DataDog/browser-sdk/pull/990))
- 🗑️ Remove deprecated trace endpoint ([#992](https://github.com/DataDog/browser-sdk/pull/992))

## v3.1.1

- ⚗ [RUMF-970] Buffered PerformanceObserver: add fallback for older browsers ([#978](https://github.com/DataDog/browser-sdk/pull/978))
- ⚗ [RUMF-971] experiment to detect when the computer goes to sleep ([#976](https://github.com/DataDog/browser-sdk/pull/976))
- 🔊 [RUMF-971] add some context on suspicious LCP and FCP monitoring ([#979](https://github.com/DataDog/browser-sdk/pull/979))

## v3.1.0

Note: this is the first 3.x release for the Logs SDK. See migration notes in [v3.0.0](#v300).

- 📝🗑 deprecate the XHR context, to be removed in V4 ([#973](https://github.com/DataDog/browser-sdk/pull/973))
- ⚗ [RUMF-970] experiment with buffered PerformanceObserver ([#972](https://github.com/DataDog/browser-sdk/pull/972))
- 📝 [RUMF-984] update CHANGELOG for logs breaking changes ([#971](https://github.com/DataDog/browser-sdk/pull/971))
- ✨ [RUMF-974] use user-agent to detect synthetics sessions ([#969](https://github.com/DataDog/browser-sdk/pull/969))
- 💥 [RUMF-982] remove deprecated LogsUserConfiguration type ([#968](https://github.com/DataDog/browser-sdk/pull/968))
- 💥 [RUMF-981] remove deprecated logs options ([#967](https://github.com/DataDog/browser-sdk/pull/967))
- 📝 document `trackViewsManually` option ([#965](https://github.com/DataDog/browser-sdk/pull/965))

## v3.0.2

- [RUMF-972] Revert "💥 always use alternative domains for RUM ([#944](https://github.com/DataDog/browser-sdk/pull/944))" ([#963](https://github.com/DataDog/browser-sdk/pull/963))
- 📝 update CDN URLs for V3 ([#962](https://github.com/DataDog/browser-sdk/pull/962))

## v3.0.1

- 🐛 fix recording session renewal ([#955](https://github.com/DataDog/browser-sdk/pull/955))

## v3.0.0

See our [upgrade guide](https://docs.datadoghq.com/real_user_monitoring/guide/browser-sdk-upgrade/#from-v2-to-v3) for a comprehensive list of breaking changes introduced by this major version.

### Changes

- 💥 always use alternative domains for RUM ([#944](https://github.com/DataDog/browser-sdk/pull/944))
- 💥 remove deprecated rum init options ([#940](https://github.com/DataDog/browser-sdk/pull/940))
- 💥 remove deprecated types ([#942](https://github.com/DataDog/browser-sdk/pull/942))
- 💥 [RUMF-951] merge rum-recorder into rum ([#941](https://github.com/DataDog/browser-sdk/pull/941))
- 👷 [RUMF-937] create the rum-slim package ([#935](https://github.com/DataDog/browser-sdk/pull/935))
- 💥 remove deprecated RUM.addUserAction ([#939](https://github.com/DataDog/browser-sdk/pull/939))
- ✨ [RUMF-940] implement the replay sample rate option and remove resource sample rate option ([#931](https://github.com/DataDog/browser-sdk/pull/931))
- 💥 Remove addError 'source' argument ([#936](https://github.com/DataDog/browser-sdk/pull/936))

## v2.18.0

- 👷 Versioned CDN files ([#932](https://github.com/DataDog/browser-sdk/pull/932))
- 👷 Increase browser cache to 4 hours ([#933](https://github.com/DataDog/browser-sdk/pull/933))
- 🐛 ensure that test cookie is correctly deleted after the test ([#927](https://github.com/DataDog/browser-sdk/pull/927))
- 📝 add `actionNameAttribute` initialization parameter ([#923](https://github.com/DataDog/browser-sdk/pull/923))

## v2.17.0

- ✨ [RUMF-928] enable manual view tracking ([#924](https://github.com/DataDog/browser-sdk/pull/924))
- ✨ [PROF-3535] expose init configuration via `getInitConfiguration()` API ([#897](https://github.com/DataDog/browser-sdk/pull/897))

## v2.16.0

- ✨ [RUMF-932] allow context edition in logs beforeSend ([#909](https://github.com/DataDog/browser-sdk/pull/909))
- ✨ [RUMF-945] allow users to customize the attribute used to define the action name ([#919](https://github.com/DataDog/browser-sdk/pull/919))

## v2.15.1

- 🐛 fix new view segment starting with an IncrementalSnapshot ([#908](https://github.com/DataDog/browser-sdk/pull/908))
- 🐛 [REPLAY-325] add verbose error details on XHR transport failure ([#902](https://github.com/DataDog/browser-sdk/pull/902))

## v2.15.0

- ✨ [RUMF-920] keep trace id on aborted requests ([#898](https://github.com/DataDog/browser-sdk/pull/898))
- ✨ [RUMF-922] stack trace on handled calls ([#889](https://github.com/DataDog/browser-sdk/pull/889))

## v2.14.0

- 🐛 [RUMF-931] check if PerformanceEntry is defined before using it ([#891](https://github.com/DataDog/browser-sdk/pull/891))
- ✨ [RUMF-921] differentiate handled and unhandled errors ([#886](https://github.com/DataDog/browser-sdk/pull/886))
- 🐛 [RUMF-876] Improve proxy behavior for xhr reuse ([#865](https://github.com/DataDog/browser-sdk/pull/865))
- ⚗ manual view mode: create new view on renew session ([#887](https://github.com/DataDog/browser-sdk/pull/887))

## v2.13.0

- ✨ [RUMF-909] add beforeSend context ([#883](https://github.com/DataDog/browser-sdk/pull/883))
- ✨ [RUMF-909] allow event context edition in beforeSend ([#869](https://github.com/DataDog/browser-sdk/pull/869))
- 🔊[RUMF-927] monitor timings with high values ([#884](https://github.com/DataDog/browser-sdk/pull/884))
- ⚗ [RUMF-878] add trackViewsManually option (disabled) ([#867](https://github.com/DataDog/browser-sdk/pull/867))

## v2.12.1

- 🔊 monitor potential invalid date ([#880](https://github.com/DataDog/browser-sdk/pull/880))

## v2.12.0

- ⚡️ start mutation observer only when needed ([#858](https://github.com/DataDog/browser-sdk/pull/858))
- 📦 bump ws from 7.4.2 to 7.4.6 ([#875](https://github.com/DataDog/browser-sdk/pull/875))
- ✨ track foreground ([#854](https://github.com/DataDog/browser-sdk/pull/854))
- ✨ add id on rum events ([#873](https://github.com/DataDog/browser-sdk/pull/873))

## v2.11.1

- 🐛 do not break the recorder when an URL fails to parse ([#871](https://github.com/DataDog/browser-sdk/pull/871))

## v2.11.0

- 🐛 [REPLAY-312] use unpatched MutationObserver object ([#866](https://github.com/DataDog/browser-sdk/pull/866))
- 🐛 ignore full snapshots taken before "load" event ([#861](https://github.com/DataDog/browser-sdk/pull/861))
- ⚗✨ [RUMF-878] add startView API ([#850](https://github.com/DataDog/browser-sdk/pull/850))
- 🏷️ update events format ([#864](https://github.com/DataDog/browser-sdk/pull/864))
- ✨ [RUMF-913] allow masking input values ([#860](https://github.com/DataDog/browser-sdk/pull/860))

## v2.10.0

- ✨[RUMF-889] enable system clock usages ([#845](https://github.com/DataDog/browser-sdk/pull/845))

## v2.9.1

- 🐛 [logs] Fix IE11 console.log issue ([#852](https://github.com/DataDog/browser-sdk/pull/852))

## v2.9.0

- ✨[RUMF-907] Use unaltered console functions when displaying console messages ([#847](https://github.com/DataDog/browser-sdk/pull/847))
- ✨[RUMF-910] handle logs console and http simultaneously ([#844](https://github.com/DataDog/browser-sdk/pull/844))
- ⚡️ [RUMF-902] enable new mutation observer ([#842](https://github.com/DataDog/browser-sdk/pull/842))
- ✨[RUMF-908] attach current drift value to events ([#843](https://github.com/DataDog/browser-sdk/pull/843))
- ✨ Clear previously set user context ([#840](https://github.com/DataDog/browser-sdk/pull/840))
- 📝 add a warning in the RUM-recorder readme ([#838](https://github.com/DataDog/browser-sdk/pull/838))
- 📝 Restructure tables in docs page for improved readability ([#835](https://github.com/DataDog/browser-sdk/pull/835))
- 📦 [RUMF-905] update vulnerable dependencies ([#836](https://github.com/DataDog/browser-sdk/pull/836))
- ⚡️ [RUMF-896] process mutations asynchronously ([#832](https://github.com/DataDog/browser-sdk/pull/832))

## v2.8.1

- 🐛 [RUMF-870] Max errors threshold should not take into account errors excluded by beforeSend ([#828](https://github.com/DataDog/browser-sdk/pull/828))
- ✨ [RUMF-901] allow to run the 'performances' script with rum-recorder ([#818](https://github.com/DataDog/browser-sdk/pull/818))

## v2.8.0

- ⚗🐛 allow 1 ms error for matching request ([#824](https://github.com/DataDog/browser-sdk/pull/824))
- ⚗🐛 [RUMF-889] apply correction only for positive drift ([#821](https://github.com/DataDog/browser-sdk/pull/821))
- ⚗⚡️ [RUMF-902] implement a new mutation observer ([#810](https://github.com/DataDog/browser-sdk/pull/810))
- 🐛 [RUMF-900] clear parent view context when view end ([#816](https://github.com/DataDog/browser-sdk/pull/816))
- 🐛 [RUMF-900] prevent events to be sent from expired session ([#814](https://github.com/DataDog/browser-sdk/pull/814))
- ⚗🐛 [RUMF-889] fix relative time rounding ([#817](https://github.com/DataDog/browser-sdk/pull/817))
- ⚗ [RUMF-889] use preferred clock ([#809](https://github.com/DataDog/browser-sdk/pull/809))

## v2.7.4

- [RUMF-868] ignore paramaters stored in the hash ([#792](https://github.com/DataDog/browser-sdk/pull/792))
- 🐛 fallback to xhr when sendBeacon throws ([#796](https://github.com/DataDog/browser-sdk/pull/796))

## v2.7.3

- 🐛 [RUMF-886] don't start recording when 'postpone_start_recording' is enabled ([#790](https://github.com/DataDog/browser-sdk/pull/790))
- 🐛 [RUMF-882] Segments can be flushed because of the max_size limit even if the max_size isn't reached ([#787](https://github.com/DataDog/browser-sdk/pull/787))

## v2.7.2

- ✨ [RUMF-867] enable start/stop recording API ([#784](https://github.com/DataDog/browser-sdk/pull/784))
- 🐛 fix developer extension popup ([#778](https://github.com/DataDog/browser-sdk/pull/778))

## v2.7.1

- ✨ [RUMF-863] Enable console error with stack traces ([#781](https://github.com/DataDog/browser-sdk/pull/781))
- ⚗ [RUMF-869] Ensure the "Focus" records are emited in the same segment as the "FullSnapshot" ([#779](https://github.com/DataDog/browser-sdk/pull/779))

## v2.7.0

- ⚗ [RUMF-853] introduce a feature flag for aborted network errors ([#777](https://github.com/DataDog/browser-sdk/pull/777))
- ⚗ [RUMF-853] don't emit error for requests aborted by the application ([#768](https://github.com/DataDog/browser-sdk/pull/768))
- ⚗ [RUMF-867] implement stop recording ([#771](https://github.com/DataDog/browser-sdk/pull/771))
- ⚗ [RUMF-857] round CLS to 4 decimals ([#773](https://github.com/DataDog/browser-sdk/pull/773))
- 🐛 Revert negative FID monitoring and adjust to 0 ([#775](https://github.com/DataDog/browser-sdk/pull/775))
- ⚗ [RUMF-866] adjust postpone start recording ([#769](https://github.com/DataDog/browser-sdk/pull/769))

## v2.6.2

- 🐛 [RUMF-862] fix export MediaInteractions enum ([#761](https://github.com/DataDog/browser-sdk/pull/761))
- ⚗ [RUMF-863] rework console error calls containing error instances ([#762](https://github.com/DataDog/browser-sdk/pull/762))

## v2.6.1

- 🐛 [RUMF-855] discard negative first-input delays ([#758](https://github.com/DataDog/browser-sdk/pull/758))
- ⚗ performance impact summary tool ([#755](https://github.com/DataDog/browser-sdk/pull/755))

## v2.6.0

- ⚗ [RUMF-858] add monotonic batch time ([#748](https://github.com/DataDog/browser-sdk/pull/748))
- ✨ [RUM] Catch errors thrown by user callbacks ([#745](https://github.com/DataDog/browser-sdk/pull/745))
- 📝 Doc: remove resourceSampleRate ([#747](https://github.com/DataDog/browser-sdk/pull/747))

## v2.5.5

- 🐛 [REPLAY-187] flush pending records before taking a fullsnapshot ([#742](https://github.com/DataDog/browser-sdk/pull/742))
- ✨ [RUMF-854] Enable beforeSend to dismiss events ([#743](https://github.com/DataDog/browser-sdk/pull/743))
- ✅ [RUMF-815] import RRWeb integration tests ([#738](https://github.com/DataDog/browser-sdk/pull/738))
- ✨ [RUMF-847] Add onNewLocation to configuration ([#724](https://github.com/DataDog/browser-sdk/pull/724))

## v2.5.4

- 🔊 Add clock drift monitoring ([#736](https://github.com/DataDog/browser-sdk/pull/736))
- ✨ Implement a developer extension ([#686](https://github.com/DataDog/browser-sdk/pull/686))

## v2.5.3

- ⚗ Remove mutation buffer global instance ([#728](https://github.com/DataDog/browser-sdk/pull/728))
- ⚗ replay: set data-dd-privacy attribute on snapshot node if hidden ([#726](https://github.com/DataDog/browser-sdk/pull/726))
- ⚗ replay: add dd-privacy attribute for obfuscation & ignoring input ([#715](https://github.com/DataDog/browser-sdk/pull/715))

## v2.5.2

- ⚗ [RUMF-843] monitor rrweb codebase ([#721](https://github.com/DataDog/browser-sdk/pull/721))
- ⚡️ Remove unused parameters ([#723](https://github.com/DataDog/browser-sdk/pull/723))
- ⚗ [RUMF-823] monitor deflate worker ([#722](https://github.com/DataDog/browser-sdk/pull/722))
- 🐛 recorder: remove forEach polyfills ([#719](https://github.com/DataDog/browser-sdk/pull/719))

## v2.5.1

- ⚗ [RUMF-821] remove unused record types ([#717](https://github.com/DataDog/browser-sdk/pull/717))
- ⚗🐛 [RUMF-834] fix loop direction ([#714](https://github.com/DataDog/browser-sdk/pull/714))
- ⚗⚡️ [RUMF-841] remove session renew support in rum recorder ([#713](https://github.com/DataDog/browser-sdk/pull/713))
- ⚗✨ [REPLAY-149] implement ViewEnd record ([#711](https://github.com/DataDog/browser-sdk/pull/711))

## v2.5.0

- ✨ Allow logs collection on file:// URL ([#709](https://github.com/DataDog/browser-sdk/pull/709))
- 🐛[RUMF-836] sanitize unsupported characters in timing name ([#706](https://github.com/DataDog/browser-sdk/pull/706))
- rum-recorder: import rrweb-snapshot code ([#700](https://github.com/DataDog/browser-sdk/pull/700))
- [REPLAY-164] track Focus records ([#707](https://github.com/DataDog/browser-sdk/pull/707))

## v2.4.0

- ✨[RUMF-820] expose API to add custom timings to the current view ([#702](https://github.com/DataDog/browser-sdk/pull/702))
- 👷[RUMF-324] Replace TSLint with ESLint ([#681](https://github.com/DataDog/browser-sdk/pull/681))
- ♻️ Remove automatic snake case ([#699](https://github.com/DataDog/browser-sdk/pull/699))

## v2.3.1

- ✨ [RUMF-826] Allow classic intake only for us and eu ([#694](https://github.com/DataDog/browser-sdk/pull/694))
- [recorder] set 'hasReplay' to undefined by defaultb ([#697](https://github.com/DataDog/browser-sdk/pull/697))
- [RUMF-819] postpone start recording ([#688](https://github.com/DataDog/browser-sdk/pull/688))

## v2.3.0

- ✨[RUMF-802] add support for capacitor app stack traces ([#685](https://github.com/DataDog/browser-sdk/pull/685))
- 🐛[RUMF-824] support Request instances in tracing ([#684](https://github.com/DataDog/browser-sdk/pull/684))
- 🐛[RUMF-809] URL encode tags in intake requests ([#689](https://github.com/DataDog/browser-sdk/pull/689))
- ⚗[RUMF-804] implement a minimal version of the recorder ([#670](https://github.com/DataDog/browser-sdk/pull/670))

## v2.2.1

- ⚗ Implement addTiming ([#668](https://github.com/DataDog/browser-sdk/pull/668))

## v2.2.0

- 🐛 [RUMF-810] force alternate intake for us3 ([#677](https://github.com/DataDog/browser-sdk/pull/677))
- ✨ [RUMF-783] collect view.first_input_time ([#676](https://github.com/DataDog/browser-sdk/pull/676))
- ⚗ Create a rum-core package ([#673](https://github.com/DataDog/browser-sdk/pull/673))
- ⚗ [RUMF-803] import RRWeb ([#658](https://github.com/DataDog/browser-sdk/pull/658))
- ⚗ [RUMF-801] create a new package for rum-recorder ([#657](https://github.com/DataDog/browser-sdk/pull/657))

## v2.1.2

- [RUMF-807] Broaden context types in APIs ([#663](https://github.com/DataDog/browser-sdk/pull/663))
- [RUMF-807] Export types used in API ([#662](https://github.com/DataDog/browser-sdk/pull/662))

## v2.1.1

- 🐛 [CDN cache] remove stale-while-revalidate ([#665](https://github.com/DataDog/browser-sdk/pull/665))
- ✨ [RUMF-794] Add isActive attribute to view events ([#648](https://github.com/DataDog/browser-sdk/pull/648))

## v2.1.0

- ✨ [RUMF-787] implement the User API ([#638](https://github.com/DataDog/browser-sdk/pull/638))
- ✨ [RUMF-772] add beforeSend API ([#644](https://github.com/DataDog/browser-sdk/pull/644))

## v2.0.3

- 🐛 handle direct onerror calls with objects ([#659](https://github.com/DataDog/browser-sdk/pull/659))

## v2.0.2

- 🐛 sanitize error properties even when there is a valid stack ([#655](https://github.com/DataDog/browser-sdk/pull/655))

## v2.0.1

- 🐛 fix tracekit handling of exotic errors ([#651](https://github.com/DataDog/browser-sdk/pull/651))

## v2.0.0

- 💥 [RUMF-730] prefer object and type alias over enum in APIs ([#630](https://github.com/DataDog/browser-sdk/pull/630))
- 💥 [RUMF-730] use v2 events format ([#627](https://github.com/DataDog/browser-sdk/pull/627))

## v1.26.3

- 🐛⚡️ [RUMF-793] tweak the cache-control header ([#642](https://github.com/DataDog/browser-sdk/pull/642))

## v1.26.2

- ✨ [RUMF-764] Use new intake domain for US ([#616](https://github.com/DataDog/browser-sdk/pull/616))
- ✨ [RUMF-770] Disable tracing for cancelled requests ([#635](https://github.com/DataDog/browser-sdk/pull/635))

## v1.26.1

- 🐛 [RUMF-791] prevent IE11 performance entry error ([#633](https://github.com/DataDog/browser-sdk/pull/633))

## v1.26.0

- ✨ [RUMF-777] implement Cumulative Layout Shift ([#628](https://github.com/DataDog/browser-sdk/pull/628))
- ✨ [RUMF-776] implement First Input Delay ([#626](https://github.com/DataDog/browser-sdk/pull/626))
- ✨ [RUMF-775] implement Largest Contentful Paint ([#624](https://github.com/DataDog/browser-sdk/pull/624))
- ✨ [RUMF-758] keep internal context in v1 format ([#625](https://github.com/DataDog/browser-sdk/pull/625))
- ✨ [RUMF-780] implement track first hidden ([#621](https://github.com/DataDog/browser-sdk/pull/621))

## v1.25.4

- ✨ [RUMF-771] Add getLoggerGlobalContext and getRumGlobalContext ([#614](https://github.com/DataDog/browser-sdk/pull/614))
- ✨ [RUMF-762] include the context when using console handler ([#613](https://github.com/DataDog/browser-sdk/pull/613))
- Revert "⚗️[RUMF-766] add match request timing debug infos (experimental) ([#609](https://github.com/DataDog/browser-sdk/pull/609))" ([#612](https://github.com/DataDog/browser-sdk/pull/612))

## v1.25.3

- ⚗️[RUMF-766] add match request timing debug infos (experimental) ([#609](https://github.com/DataDog/browser-sdk/pull/609))

## v1.25.2

- [RUMF-766] prevent request duration override by wrong matching timing ([#604](https://github.com/DataDog/browser-sdk/pull/604))
- ♻️ [RUMF-748] cleanup add user add action events ([#602](https://github.com/DataDog/browser-sdk/pull/602))
- 🐛 Fix unit test format validation ([#598](https://github.com/DataDog/browser-sdk/pull/598))
- [RUMF-748] use RAW_RUM_EVENT_COLLECTED to compute event counts ([#596](https://github.com/DataDog/browser-sdk/pull/596))
- [RUMF-729] validate rum events in e2e ([#597](https://github.com/DataDog/browser-sdk/pull/597))

## v1.25.1

- [RUMF-756] cyclic reference support in Context ([#595](https://github.com/DataDog/browser-sdk/pull/595))
- ✨[RUMF-518] migrate internal context to v2 format (experimental) ([#593](https://github.com/DataDog/browser-sdk/pull/593))
- ✨[RUMF-740] migrate error to v2 format (experimental) ([#592](https://github.com/DataDog/browser-sdk/pull/592))
- [logs] add choose the right installation method ([#594](https://github.com/DataDog/browser-sdk/pull/594))

## v1.25.0

- ✨ [RUMF-724] implement API to capture an error ([#585](https://github.com/DataDog/browser-sdk/pull/585))
- ✨ [RUMF-739] migrate action to v2 format (experimental) ([#588](https://github.com/DataDog/browser-sdk/pull/588))
- ✨ [RUMF-738] migrate view to v2 format (experimental) ([#586](https://github.com/DataDog/browser-sdk/pull/586))
- ✨ [RUMF-737] migrate resource to v2 format (experimental) ([#584](https://github.com/DataDog/browser-sdk/pull/584))
- 🐛 [RUMF-745] fix V2 context ([#579](https://github.com/DataDog/browser-sdk/pull/579))
- 📝 Added async installation method ([#571](https://github.com/DataDog/browser-sdk/pull/571))
- 📝 DOCS-1257 Browser Log Collection ([#575](https://github.com/DataDog/browser-sdk/pull/575))

## v1.24.1

- 🐛 [RUMF-742] fix cookie creation domain when trackSessionAcrossSubdomains: true ([#573](https://github.com/DataDog/browser-sdk/pull/573))
- ✨ [RUMF-727] introduce v2 format (experimental) ([#570](https://github.com/DataDog/browser-sdk/pull/570))

## v1.24.0

- 🐛 Use the same options to test and set cookies ([#555](https://github.com/DataDog/browser-sdk/pull/555))
- ✨ [RUMF-534] implement logs.onReady and rum.onReady ([#564](https://github.com/DataDog/browser-sdk/pull/564))

## v1.23.0

- 🐛 [Core] dereference `combine` sources recursively ([#560](https://github.com/DataDog/browser-sdk/pull/560))
- ✨ [RUMF-530][rum] allow using RUM API before init ([#551](https://github.com/DataDog/browser-sdk/pull/551))

## v1.22.1

- 🐛[RUMF-716] fix invalid action name ([#557](https://github.com/DataDog/browser-sdk/pull/557))
- 🐛 consider proxy host with custom path request as intake request ([#550](https://github.com/DataDog/browser-sdk/pull/550))

## v1.22.0

- ✨ [RUMF-530][logs] allow using logs API before init ([#545](https://github.com/DataDog/browser-sdk/pull/545))

## v1.21.1

- ✨ [RUMF-709][core] support 'null' as a context value ([#546](https://github.com/DataDog/browser-sdk/pull/546))

## v1.21.0

- 🐛 [RUMF-620]: Dual-ship "service" as tag and attribute ([#543](https://github.com/DataDog/browser-sdk/pull/543))

## v1.20.1

- 🐛 [RUMF-699] allow collecting requests with the same origin as the proxy ([#537](https://github.com/DataDog/browser-sdk/pull/537))
- 🐛 include sources in NPM backage ([#535](https://github.com/DataDog/browser-sdk/pull/535))

## v1.20.0

- 🐛 fix issue when using proxy ([#530](https://github.com/DataDog/browser-sdk/pull/530))
- 🐛 [RUMF-650] exclude intake request from performance/request collection ([#528](https://github.com/DataDog/browser-sdk/pull/528))
- ✨ [RUM] add new functionality to remove global context to SDK ([#527](https://github.com/DataDog/browser-sdk/pull/527))

## v1.19.0

- 🐛 [RUMF-670] wait for the DOM to be ready before getting the trace id ([#525](https://github.com/DataDog/browser-sdk/pull/525))
- ✨ [RUMF-648] add cookie configuration options ([#523](https://github.com/DataDog/browser-sdk/pull/523))
- 🐛 [RUMF-684] fix error collection when Logs and RUM configuration diverge ([#522](https://github.com/DataDog/browser-sdk/pull/522))

## v1.18.1

- ✨ [RUMF-634] add resource id for traced request ([#515](https://github.com/DataDog/browser-sdk/pull/515))
- 🐛 [RUMF-617] fix missing headers on traced requests ([#517](https://github.com/DataDog/browser-sdk/pull/517))

## v1.18.0

- ✨ [RUMF-617] integrate tracing from rum ([#511](https://github.com/DataDog/browser-sdk/pull/511))

## v1.17.0

- 🐛 [RUMF-645] do not track intake request errors ([#506](https://github.com/DataDog/browser-sdk/pull/506))
- ✨ [RUMF-621] set view referrer to the previous view URL ([#507](https://github.com/DataDog/browser-sdk/pull/507))

## v1.16.0

- ✨ [RUMF-636] initial document trace id ([#492](https://github.com/DataDog/browser-sdk/pull/492))
- 🐛 [RUM] do not return internal context if the session is untracked ([#498](https://github.com/DataDog/browser-sdk/pull/498))

## v1.15.3

- 🐛 [RUM] fix loading measures conversion to nanoseconds ([#490](https://github.com/DataDog/browser-sdk/pull/490))

## v1.15.2

- 🐛 [RUMF-622] attach loading measures to initial view ([#479](https://github.com/DataDog/browser-sdk/pull/479))

## v1.15.1

- 🐛 [RUMF-639] xhr proxy: do not instrument xhr already opened ([#484](https://github.com/DataDog/browser-sdk/pull/484))

## v1.15.0

- ✨ [RUMF-626] use site configuration and deprecate suffixed bundle ([#476](https://github.com/DataDog/browser-sdk/pull/476))
- ✨ Update context api to include removeContext method ([#478](https://github.com/DataDog/browser-sdk/pull/478))

## v1.14.1

- [RUMF-617] Extract XHR and Fetch proxies ([#468](https://github.com/DataDog/browser-sdk/pull/468))

## v1.14.0

- ✨ [RUMF-592] support for hash navigation ([#467](https://github.com/DataDog/browser-sdk/pull/467))

## v1.13.1

- 🐛 [RUMF-625] make sure view url doesn't change ([#469](https://github.com/DataDog/browser-sdk/pull/469))

## v1.13.0

- ✨ [RUMF-605] enable event association to parent context by start date ([#460](https://github.com/DataDog/browser-sdk/pull/460))

## v1.12.10

- ✨ [RUMF-605] associate event to parent context by start date (behind flag) ([#445](https://github.com/DataDog/browser-sdk/pull/445))

## v1.12.9

- 🐛 fix current action context reset on custom action ([#444](https://github.com/DataDog/browser-sdk/pull/444))
- ♻️ [RUMF-604] introduce parentContexts to return current contexts ([#440](https://github.com/DataDog/browser-sdk/pull/440))

## v1.12.8

- ✨[RUMF-603] Introduce and use new lifecycle events ([#438](https://github.com/DataDog/browser-sdk/pull/438))

## v1.12.7

- ✨[RUMF-609] export Datacenter enum from logs and rum ([#436](https://github.com/DataDog/browser-sdk/pull/436))
- 🐛 use Datacenter enum in setup doc ([#435](https://github.com/DataDog/browser-sdk/pull/435))

## v1.12.6

- ✨[RUMF-594] specify same site attribute on cookies ([#431](https://github.com/DataDog/browser-sdk/pull/431))
- ✨[resources] resolve .ico resources as kind:image ([#428](https://github.com/DataDog/browser-sdk/pull/428))

## v1.12.5

- 🐛[RUMF-559] prevent event without sessionId ([#425](https://github.com/DataDog/browser-sdk/pull/425))

## v1.12.4

- ✨[RUMF-513] enable keep alive mechanism ([#421](https://github.com/DataDog/browser-sdk/pull/421))

## v1.12.3

- 👷[build] improve core tree-shaking ([#417](https://github.com/DataDog/browser-sdk/pull/417))
- ⚡️[RUMF-510] Improve sizeInByte calculation performance ([#413](https://github.com/DataDog/browser-sdk/pull/413))
- ✨[RUMF-513] add a session keep alive mechanism ([#394](https://github.com/DataDog/browser-sdk/pull/394))

## v1.12.2

- ✨ [RUMF-549] add an option to enable the user interaction tracking ([#414](https://github.com/DataDog/browser-sdk/pull/414))
- ✨ [RUMF-385] implement a declarative API to set the action names ([#412](https://github.com/DataDog/browser-sdk/pull/412))
- ✨ [RUMF-385] improve click action naming ([#406](https://github.com/DataDog/browser-sdk/pull/406))

## v1.12.1

- 👷 [RUM] add application id as query parameter ([#405](https://github.com/DataDog/browser-sdk/pull/405))

## v1.12.0

- 👷 Removing lodash dependencies ([#396](https://github.com/DataDog/browser-sdk/pull/396))

## v1.11.6

- ✨[RUMF-473] collect view loading time in ns and integrate the load event timing in the loading time calculation ([#401](https://github.com/DataDog/browser-sdk/pull/401))
- ✨[RUMF-373] Add View load duration and load type ([#388](https://github.com/DataDog/browser-sdk/pull/388))

## v1.11.5

- ✨[RUMF-465] collect client service, env and version ([#392](https://github.com/DataDog/browser-sdk/pull/392))

## v1.11.4

- ♻️[RUMF-471] rename version ([#382](https://github.com/DataDog/browser-sdk/pull/382))

## v1.11.3

- [RUMF-447]: Only collect first-contentful-paint if page is visible ([#361](https://github.com/DataDog/browser-sdk/pull/361))

## v1.11.2

- 🐛[RUMF-451] compute session type for each event ([#375](https://github.com/DataDog/browser-sdk/pull/375))
- 🐛 [RUM] fix angular compatibility ([#376](https://github.com/DataDog/browser-sdk/pull/376))

## v1.11.1

- 🐛 [RUM] fix view update after its end ([#373](https://github.com/DataDog/browser-sdk/pull/373))

## v1.11.0

- Change view logic to emit LifeCycle events ([#366](https://github.com/DataDog/browser-sdk/pull/366))
- [RUMF-441] Track event counts for user actions ([#358](https://github.com/DataDog/browser-sdk/pull/358))

## v1.10.0

- ✨[RUMF-430] enable new session strategy ([#360](https://github.com/DataDog/browser-sdk/pull/360))
- 🐛[RUMF-383] fix custom user action type case ([#356](https://github.com/DataDog/browser-sdk/pull/356))

## v1.9.4

- ✨[RUMF-43] add proxyHost init option ([#354](https://github.com/DataDog/browser-sdk/pull/354))
- ✨ [RUMF-438] add user action reference to the internal context ([#352](https://github.com/DataDog/browser-sdk/pull/352))

## v1.9.3

- ✨[RUMF-435] add session type on all events ([#347](https://github.com/DataDog/browser-sdk/pull/347))
- 🐛[RUMF-431] fix CSP issue with global object strategy ([#345](https://github.com/DataDog/browser-sdk/pull/345))

## v1.9.2

- ✨[RUMF-430] new session strategy (disabled) ([#343](https://github.com/DataDog/browser-sdk/pull/343))
- ✨[RUMF-383] automatic click user action collection (disabled) ([#338](https://github.com/DataDog/browser-sdk/pull/338))

## v1.9.1

- 🔥[RUMF-430] stop maintaining old cookies ([#342](https://github.com/DataDog/browser-sdk/pull/342))

## v1.9.0

- ✨[RUMF-430] new session cookie format ([#337](https://github.com/DataDog/browser-sdk/pull/337))

## v1.8.3

- 🐛 [RUMF-430] fix rollback ([#334](https://github.com/DataDog/browser-sdk/pull/334))

## v1.8.2

- 🥅[RUMF-430] handle potential session rollback ([#329](https://github.com/DataDog/browser-sdk/pull/329))

## v1.8.1

- 🐛fix feature check ([#320](https://github.com/DataDog/browser-sdk/pull/320))

## v1.8.0

- 🔊[RUMF-408] add new session check logs ([#318](https://github.com/DataDog/browser-sdk/pull/318))
- [RUMF-407] improve resource timings collection ([#315](https://github.com/DataDog/browser-sdk/pull/315))
- 🔧 improve CBT test names ([#314](https://github.com/DataDog/browser-sdk/pull/314))
- [RUMF-382] prepare support for multiple feature flags ([#312](https://github.com/DataDog/browser-sdk/pull/312))
- 🔧 update cbt chrome mobile ([#313](https://github.com/DataDog/browser-sdk/pull/313))

## v1.7.5

- ✨add an option to silent multiple Init errors ([#310](https://github.com/DataDog/browser-sdk/pull/310))

## v1.7.4

- 🐛 replace console.error by console.warn when cookies are not supported ([#307](https://github.com/DataDog/browser-sdk/pull/307))
- 🔒 upgrade vulnerable packages ([#306](https://github.com/DataDog/browser-sdk/pull/306))

## v1.7.3

- 🐛[RUMF-403] fix checkURLSupported ([#302](https://github.com/DataDog/browser-sdk/pull/302))
- ✅ add cbt error case ([#299](https://github.com/DataDog/browser-sdk/pull/299))
- [RUM] enable request with batch time by default ([#297](https://github.com/DataDog/browser-sdk/pull/297))

## v1.7.2

- 🐛[RUMF-396] try to fix view date shift ([#295](https://github.com/DataDog/browser-sdk/pull/295))

## v1.7.1

- 🐛[RUMF-320] Remove url-polyfill dependency ([#294](https://github.com/DataDog/browser-sdk/pull/294))

## v1.7.0

- ✨[RUMF-375] do not collect irrelevant timings ([#292](https://github.com/DataDog/browser-sdk/pull/292))

## v1.6.3

- 🐛[RUMF-266] xhr tracker: add fallback on event listener ([#287](https://github.com/DataDog/browser-sdk/pull/287))

## v1.6.2

- ⚗️[RUMF-371] add batch time to rum intake requests ([#285](https://github.com/DataDog/browser-sdk/pull/285))
- 🐛[RUMF-266] fix xhr incorrect status reported on late abortion ([#283](https://github.com/DataDog/browser-sdk/pull/283))

## v1.6.1

- 🐛[RUMF-330] fix intake requests exclusion ([#281](https://github.com/DataDog/browser-sdk/pull/281))

## v1.6.0

- ✨[RUMF-315] collect initial document timing ([#276](https://github.com/DataDog/browser-sdk/pull/276))
- ⬆️ Bump codecov from 3.6.1 to 3.6.5 ([#277](https://github.com/DataDog/browser-sdk/pull/277))
- ✨[RUMF-342] use startTime for events timestamp ([#275](https://github.com/DataDog/browser-sdk/pull/275))

## v1.5.0

- ✨[RUMF-264] add compatibility with server side rendering ([#273](https://github.com/DataDog/browser-sdk/pull/273))

## v1.4.2

- 🔧 add repository link for each package ([#271](https://github.com/DataDog/browser-sdk/pull/271))

## v1.4.1

- 🐛 [RUM] fix retrieving early timings ([#268](https://github.com/DataDog/browser-sdk/pull/268))

## v1.4.0

- 🔇[RUMF-257] remove logging ([#265](https://github.com/DataDog/browser-sdk/pull/265))
- 🐛 [RUMF-71] do not report negative performance timing duration ([#264](https://github.com/DataDog/browser-sdk/pull/264))
- [MRO] update Node version ([#263](https://github.com/DataDog/browser-sdk/pull/263))
- ✨ [Browser SDK][rum-291] Allow logs when cookies are disabled ([#255](https://github.com/DataDog/browser-sdk/pull/255))

## v1.3.3

- 🔊[RUMF-257] rework logging ([#261](https://github.com/DataDog/browser-sdk/pull/261))
- 🐛[RUMF-308] do not track session without id ([#260](https://github.com/DataDog/browser-sdk/pull/260))
- 📄 add check-licenses script ([#258](https://github.com/DataDog/browser-sdk/pull/258))

## v1.3.2

- 🔊 [RUMF-71] add internal logs messages when an abnormal duration is spoted ([#251](https://github.com/DataDog/browser-sdk/pull/251))

## v1.3.1

- 🔊[RUMF-257] report abnormal performance.now() ([#254](https://github.com/DataDog/browser-sdk/pull/254))
- ✅[e2e] wait for browser url loaded ([#253](https://github.com/DataDog/browser-sdk/pull/253))
- 🐛[RUMF-293][fetch] handle fetch response text error ([#252](https://github.com/DataDog/browser-sdk/pull/252))

## v1.3.0

- ✨[internal monitoring] add RUM/Logs context ([#249](https://github.com/DataDog/browser-sdk/pull/249))
- 🔊 [RUM-257] add more abnormal info ([#248](https://github.com/DataDog/browser-sdk/pull/248))

## v1.2.11

- 🔊 [RUMF-257] add extra abnormal load info ([#245](https://github.com/DataDog/browser-sdk/pull/245))
- 🔧 lower maxErrorsByMinute threshold ([#244](https://github.com/DataDog/browser-sdk/pull/244))

## v1.2.10

- 🐛[jsonStringify] do not crash on serialization error ([#242](https://github.com/DataDog/browser-sdk/pull/242))

## v1.2.9

- 🐛[init] remove deprecate prerender check ([#240](https://github.com/DataDog/browser-sdk/pull/240))

## v1.2.8

- 🏷 [TypeScript] ensure 3.0 minimal support ([#237](https://github.com/DataDog/browser-sdk/pull/237))

## v1.2.7

- ✅[e2e] cleaner tests ([#233](https://github.com/DataDog/browser-sdk/pull/233))
- 🔧[coverage] setup codecov ([#232](https://github.com/DataDog/browser-sdk/pull/232))
- 🔊[e2e] add extra logging ([#231](https://github.com/DataDog/browser-sdk/pull/231))
- 🔥[rum/logs] remove outdated attributes ([#230](https://github.com/DataDog/browser-sdk/pull/230))
- ♻️[e2e] wait request to reach server before assertions ([#229](https://github.com/DataDog/browser-sdk/pull/229))
- ⚡️[batch] limit view update events ([#228](https://github.com/DataDog/browser-sdk/pull/228))
- 🔊[e2e] output server response in logs ([#226](https://github.com/DataDog/browser-sdk/pull/226))
- 🔧[e2e cbt] add retry case ([#227](https://github.com/DataDog/browser-sdk/pull/227))
- 🔊[e2e] output test server log ([#225](https://github.com/DataDog/browser-sdk/pull/225))
- 🔧[e2e] fix local tests on chrome 79 ([#224](https://github.com/DataDog/browser-sdk/pull/224))

## v1.2.6

- [RUMF-188] add traceId to fetch calls ([#221](https://github.com/DataDog/browser-sdk/pull/221))
- 🐛 [RUMF-201] use timing.navigationStart to compute fake timings ([#217](https://github.com/DataDog/browser-sdk/pull/217))
- ✅ fix e2e cbt tests on Edge ([#222](https://github.com/DataDog/browser-sdk/pull/222))

## v1.2.5

- 🔊🐛 [RUMF-201] add internal logs for abnormal timeOrigin ([#219](https://github.com/DataDog/browser-sdk/pull/219))
- 🔧[e2e cbt] setup retry ([#218](https://github.com/DataDog/browser-sdk/pull/218))

## v1.2.4

- 🐛[types] do not globally override ts types ([#215](https://github.com/DataDog/browser-sdk/pull/215))
- [RUMF-201] add debug monitoring for navigation timing entries ([#214](https://github.com/DataDog/browser-sdk/pull/214))

## v1.2.3

- [RUMF-158] fix view id associated to different session id ([#211](https://github.com/DataDog/browser-sdk/pull/211))
- 🔧[packages] add scripts to release & publish ([#212](https://github.com/DataDog/browser-sdk/pull/212))
- :pencil:[packages] improve README.md ([#209](https://github.com/DataDog/browser-sdk/pull/209))
- 🔧[packages] force exact version ([#208](https://github.com/DataDog/browser-sdk/pull/208))
- 🚀[ci] publish npm packages on tag ([#207](https://github.com/DataDog/browser-sdk/pull/207))
- ✨[packages] allow to publish publicly ([#206](https://github.com/DataDog/browser-sdk/pull/206))

## v1.2.2

- 🔊🐛 [RUMF-201] add internal logs for buggy load event measures ([#204](https://github.com/DataDog/browser-sdk/pull/204))
- ✨[packages] use new names ([#203](https://github.com/DataDog/browser-sdk/pull/203))
- ⬆️[security] fix alert by upgrading webpack ([#202](https://github.com/DataDog/browser-sdk/pull/202))

## v1.2.1

- [e2e cbt] add android browser ([#200](https://github.com/DataDog/browser-sdk/pull/200))
- 💚[gitlab] use new project name ([#199](https://github.com/DataDog/browser-sdk/pull/199))
- 🐛[request] do not consider opaque response as error ([#197](https://github.com/DataDog/browser-sdk/pull/197))
- ✅[e2e cbt] add edge and firefox ([#196](https://github.com/DataDog/browser-sdk/pull/196))

## v1.2.0

- ✅[e2e cbt] make scenarios compatible with safari ([#195](https://github.com/DataDog/browser-sdk/pull/195))
- ✅[karma cbt] add retry for UnhandledException ([#194](https://github.com/DataDog/browser-sdk/pull/194))
- 🐛[request] do not monitor xhr.send monkey patch ([#193](https://github.com/DataDog/browser-sdk/pull/193))
- 🔥[RUM] remove deprecated count ([#192](https://github.com/DataDog/browser-sdk/pull/192))
- ✨[init] add extra checks ([#191](https://github.com/DataDog/browser-sdk/pull/191))
- 🐛[core] ensure that document.cookie is not null ([#190](https://github.com/DataDog/browser-sdk/pull/190))
- ✨[RUM] add view resource count ([#189](https://github.com/DataDog/browser-sdk/pull/189))
- ✨[RUM] do not snake case user defined contexts ([#188](https://github.com/DataDog/browser-sdk/pull/188))
- :pencil:[Readme] Remove deployment part ([#187](https://github.com/DataDog/browser-sdk/pull/187))
- Rename repository ([#186](https://github.com/DataDog/browser-sdk/pull/186))
- ✨[RUM] exclude trace intake requests ([#185](https://github.com/DataDog/browser-sdk/pull/185))
- 🐛[RUM] fix wrong url on spa last view event ([#184](https://github.com/DataDog/browser-sdk/pull/184))
- 📄[license] update third parties ([#183](https://github.com/DataDog/browser-sdk/pull/183))
- 🔧[ci] fix cbt fail on release ([#182](https://github.com/DataDog/browser-sdk/pull/182))

## v1.1.0

- 🔥[RUM] remove screen performance events ([#180](https://github.com/DataDog/browser-sdk/pull/180))
- 🐛[release] get version from lerna.json ([#179](https://github.com/DataDog/browser-sdk/pull/179))

## v1.0.0
