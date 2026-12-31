---
name: reviewing-expired-telemetry
description: Use when the scheduled "check-expired-telemetry" job fails ("Expired telemetry detected" in the ops channel), when a `monitor-until` date has passed or will pass soon, or when asked whether a telemetry debug or metrics event is still needed. Finds why the telemetry was added, checks the data against that question, decides to remove, extend, change or keep it, and opens one notebook and one PR per topic.
---

# Reviewing Expired Telemetry

Every `addTelemetryDebug` and `addTelemetryMetrics` call has a `// monitor-until: YYYY-MM-DD` (or `forever`) comment. A scheduled job fails when a date has passed. Temporary telemetry exists to answer a question: find the question, check if the data answers it, then decide. **Never remove telemetry only because its date passed.**

This repo is public, so internal details are not in it. Before you query anything, read the Confluence page **"Browser SDK - Telemetry errors management"** (page id `5286854796`): Datadog org, index, query conventions and quota.

## 1. List the expired telemetry

```bash
grep -rn "monitor-until: 20" packages --include='*.ts' --exclude-dir=node_modules
```

A date expires at 00:00 UTC on that day. Also list what expires in the next 30 days, and ask the user whether to include it.

For each entry, note the message or metric name, the context fields, when it is sent, and its sampling: metrics have their own `METRIC_SAMPLE_RATE` on top of the telemetry sample rate (`packages/browser-core/src/domain/telemetry/telemetry.ts`).

## 2. Find the question

If a previous review has a notebook (`[Expired telemetry] <topic>`), start from its question and numbers, and update that notebook instead of creating one. The reason in the current `monitor-until` comment is also newer than the first PR.

Otherwise, find the commit that added it with `git log -S'<message or enum name>' -- packages` (search all packages, because files move), then its PR, its first release, the related Jira tickets, and the open PRs that touch the same file. Write the question in one sentence, with the PR text that it comes from.

A **topic** is one question. Telemetry that answers the same question shares one notebook and one PR. Telemetry from one PR that answers different questions doesn't.

## 3. Check the data

With the Datadog MCP, on the current SDK major and over the last 7 days: the volume, the number of orgs, the values (percentiles of a metric, sums of a counter), and the split by SDK, minor version, org, browser and device. Check whether it still happens on the latest minor, and whether a dashboard, notebook or monitor uses it.

Traps:

- **One org can dominate.** Give the numbers with and without it.
- **New fields**: if a later release added the fields that you need, count only from that release, on both sides of a ratio.
- **Counts are not occurrences.** Per page, the SDK drops identical telemetry events and sends at most 15 of each kind (all debug events share one kind). Events sent many times per page are undercounted. Say so when it applies, so that low numbers don't push the decision towards removal.
- **Share of page loads**: compare with the configuration telemetry (`@type:configuration`, same SDK and versions; `@sdk_name` is missing on some events, so split by `service` instead), sent once per init and sampled at 5% by default. Divide a debug event count by the configuration count × 20, and a metric count by the configuration count × 0.2. Customers can change the 5%, so call it an estimate.
- **All counts are 0**: the index quota was probably reached. Don't conclude that the telemetry stopped.
- **Version ranges**: use the numeric `@sdk_version.*` attributes. On the version string, `7.9` sorts after `7.14`.
- The logs API has no `pc50`: use `median`.

## 4. Decide

Decide yourself: the team approves or changes the decision in the PR review. If the user wants to approve first, stop after the notebook.

| Verdict          | When                                                                    | Change                                                                  |
| ---------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Remove**       | The question is answered, and nobody acts on the signal                 | Delete the call, the code that is now unused (enum, context) and tests  |
| **Extend**       | The question is still open, or a planned change needs the data          | New date                                                                |
| **Change**       | The data can't answer the question, or it opened a new one that matters | Send only the extra fields that the open question needs, and a new date |
| **Keep forever** | Support or monitoring needs the signal without a time limit             | `monitor-until: forever`                                                |

- Extend only if the current fields can answer the question with more time, or after a planned change ships. Otherwise, change it.
- For all verdicts except Remove, put the reason in the comment, and make it something that can be checked later: a ticket, a PR or the open question.
- A new date is usually 3 to 6 months away, or the date of the planned change.

## 5. One notebook per topic

A Datadog notebook (type `report`, time span `1w`, tag `team:rum-browser`) named `[Expired telemetry] <topic>`. The first cell has, in this order: status and decision with the PR link, what the telemetry is (`path:line`, PR, first release, sampling), the question, what the data says (tables, time window), the answer in one bold sentence, the options considered and the reason for the decision, and the exact queries.

Then add graphs on the same queries for each telemetry: volume, values, and top orgs or versions. Org IDs are fine in a notebook. Leave customer names out.

## 6. One PR per topic

Read the `writing-commits-and-prs` skill. Branch each topic from `main`, with a `chore(<package scopes>)` title. The Motivation section has the question, the notebook link, the key numbers, and the decision with its reason. Link the PRs of the other topics of the same alert.

`MONITOR_UNTIL_COMMENT_EXPIRED_LEVEL=error yarn eslint <packages>` still fails on the comments of the other topics. To prove that the alert is fixed, merge all the topic branches into a local temporary branch and run it there.

Never copy customer names, URLs or org IDs into a PR or this repo: write "3 orgs".

## 7. Report

For each topic: the question, whether it was answered, the decision with its reason, and the links (notebook, PR, tickets).
