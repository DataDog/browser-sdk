---
name: manual-testing
description: Run a manual test of the current change end-to-end and output reproducible test instructions for the PR "Test instructions" section.
---

# Manual Testing

1. From the diff of the branch, list the SDK behavior that changed and the events or fields that prove it.
2. Create a temporary page `sandbox/test-<topic>.html` with only the elements that exercise the change (`sandbox/index.html` is an example). Load `/datadog-rum.js` or `/datadog-logs.js`, and always init with `proxy: '/proxy'`, so that the dev server records the events.
3. Run the flow, for example:

   ```bash
   yarn dev-server start
   yarn dev-server status # prints the URL
   yarn dev-server intake clear
   agent-browser open <dev-server-url>/test-<topic>.html
   agent-browser click '#...'
   agent-browser tab new # hides the page, which flushes the events
   yarn dev-server intake rum-actions | jq .action.target.name
   ```

   `yarn dev-server intake --help` lists the selectors. To read page state, go back to the page first: `agent-browser tab 0`, then `agent-browser eval 'window.someValue'`. If [agent-browser](https://agent-browser.dev/) is not installed, use another browser automation tool.

4. Compare the output with the expected behavior. If it differs, report that instead of writing instructions.
5. Output the test instructions for the PR: one self-contained bash snippet that also creates the page, with the exact commands you ran and the expected output.
6. Clean up: `yarn dev-server stop`, and delete the temporary page.
