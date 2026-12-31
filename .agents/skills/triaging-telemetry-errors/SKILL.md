---
name: triaging-telemetry-errors
description: Use when triaging a browser SDK telemetry error — a telemetry monitor alert, a pasted telemetry error message or Datadog log link, or a "telemetry error" Jira ticket. Sizes the error, finds its root cause in the SDK code, decides between fixing it, tracking it as a known issue or tagging it as won't do or done, and applies that decision after approval.
---

# Triaging Telemetry Errors

The SDK reports its own errors as telemetry. A Datadog log pipeline tags known issues with an issue key and a status, and index exclusion filters act on that status: needs-investigation issues are sampled, won't-do and done issues are excluded.

This repo is public, so internal details are not in it. **First read the Confluence page "Browser SDK - Telemetry errors management"** (page id `5286854796`): Datadog org, index, query conventions, pipeline processors, and the Jira fields and description format.

**Read-only until the user approves.** Show each write (Jira, pipeline, PR) before you make it.

## 1. Identify the error

Search the telemetry on the current SDK major, grouped by log pattern. Browsers word the same error differently, so find all the variants.

Then check whether it is already known: the known-issue attributes on the logs, then the categories of the pipeline, then the telemetry errors epic in Jira (ticket titles often word the error differently). If a category exists but its version pin or scope excludes the current events, find out why before you widen it. If the error is fully handled, say so and stop. If only the ticket or only the category exists, continue and add the missing part.

## 2. Size it

Count over the last 24 hours, with the same window for every split: SDK version (still on the latest release?), org (one, two or many?), browser, RUM or Logs, and worker or page (`@runtime_env.is_worker`). One message can have several causes: if a split shows separate groups, give each one its own root cause, decision and category. Also look at 7 days: weekend traffic is lower, and rare errors can be absent from 24 hours.

If every count is 0, the index quota was probably reached. Don't conclude that the error is gone.

## 3. Find the root cause

Trace the message or stack to the SDK code. Classify it: **our bug**, **customer code**, **browser limitation** or **environment limitation** (sandboxed iframe, patched globals, SSR). Mark what you could not verify as an assumption. If the error stopped in recent versions, find the fix.

## 4. Decide

| Decision                | When                                                                  | Needs                                                                   |
| ----------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Fix now**             | Our bug, with a small and safe fix                                    | A PR                                                                    |
| **Needs investigation** | The SDK can fix it, but not now                                       | A ticket and a pipeline category                                        |
| **Won't do**            | Cause **verified** outside the SDK (a single org alone is not enough) | A pipeline category; the ticket is optional                             |
| **Done**                | Already fixed in a newer version                                      | A ticket, and a pipeline category pinned to the versions before the fix |

Present the report with the drafts of the ticket and the category, and wait for approval.

## 5. Apply

**Jira**: create the ticket first, because its key is the category name. Set every field of the Confluence table, and read the ticket back: the create call may ignore some fields. If you close or reopen a ticket, its category must move to the matching processor too. When you reopen a done ticket, remove the version pin, or the new events stay untagged.

**Pipeline category**:

- Check the query first: its count is close to step 2, and a pattern sample shows no unrelated message. Prefer exact quoted messages. A generic query hides other SDK errors.
- A done query must have a version pin, so that a regression still reaches the monitors. Use the numeric SDK version attributes: on the version string, `7.9` sorts after `7.14`.
- Put specific queries before generic ones in the processor.
- **`upsert_datadog_log_pipeline` replaces the whole processor list.** Read the pipeline again right before the update, send every existing processor and category unchanged, and if it changed since your draft, show the new diff.

Never add or edit an index exclusion filter: tag the issue instead.

## 6. Verify

Wait about 3 minutes, then check that new matching logs have the expected attributes, and that the query without the tag returns nothing new. Won't-do and done logs leave the index, so for a rare error an empty result proves nothing: report it as not verified, and ask the user to check Live Tail.

## 7. Report

The error, the counts, the root cause (`path:line`), the decision, the links, and what was and was not changed.

Never copy customer names, URLs or org IDs into a PR or this repo. In Jira, org IDs are fine; customer names and URLs are not.
