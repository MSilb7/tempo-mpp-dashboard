# Private cloud cohort watcher

This [scheduled module](../edge/cohorts.mjs) reads the same accepted live hours as the [hourly Worker](EDGE_USAGE.md). It has no HTTP handler, RPC client or publication path. The acquisition schedule remains the sole writer of verified hours. The private R2 bucket holds the inputs and outputs. A Mac process is unnecessary. Check the deployed schedule and latest status before claiming the service is live.

## Data flow and measurement

```mermaid
flowchart LR
  A[Accepted current.json] --> H[Verified live History shards]
  H --> C[Rolling cohort study]
  F[Private review index] --> V[Validate changed assignments]
  R[Archived discovery, receipt batches and hour facts] --> V
  V --> C
  C --> S[Private status and optional metrics]
```

Read the SHA-256 checked monthly shards, reconcile daily totals and require continuous hours and blocks. The first complete cloud UTC day starts December 16, 2026. A partial first day and the local archive are outside this study. The rolling study keeps up to 66 **completed** UTC days. The partial current day contributes to monitoring counts. Its new charges enter the study after day close. First observation is relative to that window. As the window advances, membership can change.

The [measurement definitions](PATH_ECONOMICS.md) remain fixed. Require all 66 days and resolution of every eligible movement in the study. Return exact fractions and nominal gross USD micros. Provider settlements stay separate and refund mints do not reduce gross. Use the same token registry as production. Keep coverage, unknown roles, unpriced charges and pending review work visible. Zero unclassified charges cannot establish completeness of chain discovery, people, revenue or delivery.

## Producer handoff

Only the trusted attribution owner writes the review inputs in the private archive. One writer must serialize replacements, read the current index before editing, verify its predecessor immediately before promotion and read back the promoted bytes. Keep rollback copies privately. A public service label or likely match cannot establish a customer charge. Do not send private evidence into the repository, dashboard, logs or chat.

1. Use the immutable cloud hour containing the reviewed movement. Prepare a JSON object with at (UTC hour start in epoch milliseconds) and bindings (array). Each entry contains transfer_id plus the exact role-specific fields from [reviewed-charges-v1](COHORT_ADAPTER.md#producer-contract). Use an opaque account and opaque references. The full movement digest is SHA-256 over recursively key-sorted compact UTF-8 JSON from the verified transfer. No duplicate fields or transfers. Upload the complete replacement hour to cohorts/v1/reviews/HEX.json where HEX is the lowercase SHA-256 of the exact uploaded bytes.
2. Set cohorts/v1/review.json to the complete active index. The initial format is shown below. Each hours entry is a two-element array of UTC hour start milliseconds and HEX. Keep unchanged hours. For corrections replace a hash. To withdraw the last binding in an hour remove the pair. Increment revision. Do not include hours beyond the accepted cursor. Retire expired hours when advancing the index. The review schema is a partitioned transport for the same independent evidence rules. No local watcher or file sync is involved.

```json
{"schema":"reviewed-hours-v1","synthetic":false,"role_policy":"independent-gross-v1","identity":"reviewed-account-v1","revision":"cloud-initial-v1","hours":[]}
```

3. Verify cohorts/v1/status.json against the current review and source ETags, checked UTC time, latest through boundary and movement counts. Treat stale or mismatched output as unavailable. The Worker rereads both input ETags before writing. The private state.json cache retains pseudonymous charge rows for reviewed hours. The public reader cannot resolve arbitrary keys. Do not expose the bucket or create a public review ingestion endpoint.

## Operation

Build with `node edge/build-cohorts.mjs > .local/cohorts.mjs` and check syntax and `node --test test/cohorts.test.mjs`. Deploy main.mjs to the separate tempo-cohort-watcher with only ARCHIVE bound to tempo-usage-hourly-v1, CPU limit 1000 ms, compatibility date 2026-12-01, no public routes and one five-minute schedule. Check predecessor, disabled workers.dev, schedule, binding, private bucket access and the first two ticks. To stop, clear only this Worker's schedule. Keep the feed and verified archive intact. To restore a prior module, recheck its policy and cached state format first.

One invocation processes up to one changed hour with up to 4,000 receipts in batches of 100. Empty and unchanged hours use the accepted index or cache. The role and identity policy pins, token registry and History policy invalidate cached assignments. Limit the index to 500 kB, cache and individual input shards to 4 MB, and result to 1 MB. Capacity or validation errors require review. No automated budget increases. A pending queue or missing heartbeat must never be interpreted as a zero-spend period. Monitor account-wide R2 and Worker consumption separately. Private status and cache are mutable. The archive and content-addressed review inputs retain original evidence.
