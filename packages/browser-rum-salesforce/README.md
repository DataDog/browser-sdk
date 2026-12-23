# Salesforce package

Salesforce DX project for the Datadog RUM managed package (namespace `datadog`), to be listed on AgentExchange.

It contains:

- `datadogRum`: a Lightning Web Component that loads the SDK and starts RUM. Admins add it to a Lightning app's utility bar (App Manager) or to an Experience Cloud site (Experience Builder), and set the Datadog configuration through its properties.
- `datadogRumApi`: a JavaScript module that gives customer code access to the SDK (`whenDatadogRumReady`, `setBeforeSend`), because Lightning Web Security isolates `window.DD_RUM` in the package namespace.
- `datadog_rum_sdk`: the static resource with the `datadog-rum-salesforce.js` bundle. It is not committed: it is fetched from the published `@datadog/browser-rum` npm package and verified against `sdk-bundle.json`.

The intake CSP Trusted Site is not part of the package: admins add it after installing, for their Datadog site.

## Limitations

The SDK can only be initialized once per page load. If the org enables "Seamless App Switching" (User Interface settings), users can switch between Lightning apps without a page load, and RUM keeps the configuration of the app that initialized it. Use the same RUM configuration across apps that switch seamlessly, including the Application ID and action-name privacy settings. If apps need different RUM configurations, require a full page load when switching between them.

## Prepare the SDK bundle

Fetch the published `@datadog/browser-rum` bundle pinned in `sdk-bundle.json` and verify its SHA-256:

```sh
yarn salesforce:prepare-package
```

Before creating a package version (`sf package version create`), verify the bundle hash and that the working tree is clean:

```sh
yarn salesforce:prepare-package --verify
```

## Test a package version

Do this after creating a version, before promoting it:

```sh
yarn salesforce:test-package --package <04t version id>
```

The script creates a scratch org and installs the version. It then deploys the apps of `sf-lwc-app` and `sf-experience-app`, with the package instead of their init component, runs the `@salesforce-package` E2E tests (`salesforce.scenario.ts`) and deletes the org.

It needs:

- a default Dev Hub (`yarn sf org login web --set-default-dev-hub`). It does not need to be the Dev Hub of the package.
- the Salesforce credentials of `.env.example`, to copy the Experience Cloud site from the EngRUMdev sandbox
- the E2E setup (`yarn test:e2e:setup`)

## Deploy the source to a sandbox

Deploying the source (without packaging) is enough to try the component in an org:

```sh
cd packages/browser-rum-salesforce
yarn run -T sf project deploy start --target-org <alias> --source-dir force-app
```
