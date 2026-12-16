# Hourly cloud Usage

**December 16 UTC · [Historical partitions](HISTORY.md).** History covers audited broad hours. Overview retains recent attribution. The initial local replay reconciled 18 prior broad hours and a 969-receipt gap hour. Use the new bundled reader and the two guarded pointers. Earlier static instructions are superseded.

The cloud path replaces the paused device schedules. The separate SQLMesh warehouse remains the reference for classifications, restatement and historical analysis. The Worker executes an equivalent bounded JavaScript projection. Never claim that SQLMesh itself runs in Workers.

## Ownership and limits

- One private scheduled Worker, `tempo-usage-hourly`, owns recent finalized UTC hours from December 15, 2026 at 13:00 UTC. Minute 12 targets the latest finalized hour. Minutes 27, 42 and 57 are recovery opportunities. When current or cooling down they only read the checkpoint. The earlier static comparison ends at 06:00 UTC. The seven hours in between need separate manual recovery and must never be displayed as zeros. Avoid simultaneous local and cloud dispatch on the same range. Keep all four local agents and both on-device tasks disabled.
- The only RPC destination is anonymous Tempo mainnet. The job checks chain 4217, binary-searches finalized block bounds, discovers at most six windows of 1,750 blocks, stores candidates first, then checks receipts, canonical headers, discovery logs, chain time and anchors. Unknown versions and unsupported emitters stay available for review. A unique movement uses the canonical transfer log. Unknown identities and unvalued tokens stay in counts.
- Each invocation has a shared maximum of 950 HTTP calls, 14,000 logical calls, 4,000 receipt attempts and 12 MiB of compressed writes. Batches contain at most 25 calls. Reserve before dispatch using conditional R2 writes and a 16-minute lease. A failed run resumes the same hour. HTTP 402 and anchor changes stop dispatch. Throttling stores cooldown and reduces request speed. Commit one hour per wake. Pace individual calls and batches. Honor Retry-After with jitter and at most two retries per call, four per invocation, all counted. Long waits defer to a later wake. Yield before the runtime deadline. Never skip an unfinished hour.
- The private bucket is `tempo-usage-hourly-v1`. No public bucket, Containers, D1, browser automation service or paid RPC. Storage reservations stop before 5 decimal GB of cumulative live writes (including failed reservations), reserving a further 2 GB for historical data within a 7 GB planning ceiling. A 4,000 ms CPU setting and hourly cadence target included capacity. Static requests normally bypass Workers. Only the aggregate and unmatched routes require code. Cache public JSON internally for 60 seconds per location. The account's allowances are shared with unrelated apps. This is a bounded workload, not an account-wide hard billing cap. Monitor Workers CPU/requests and R2 usage before raising any bound. Never increase a spending limit to clear a failure.

## Review and deployment

Run in a clean checkout of the tested revision. Keep generated modules, snapshots and comparison inputs in ignored storage. No secret is needed in either Worker.

```sh
python -m analytics.edge_policy .local/production-catalog > .local/policy.json
node edge/build.mjs .local/policy.json 2026-12-15T13:00:00Z > .local/hourly.mjs
node --check .local/hourly.mjs
node --test test/edge.test.mjs
python -m unittest analytics.tests.test_production
python -m analytics.edge_compare .local/production "$digest" | node edge/compare.mjs .local/policy.json
```

Use a frozen release matching the policy and warehouse for the comparison. It checks every exclusion, movement identity, token, amount, valuation and attribution key against SQLMesh, then recursively checks all aggregate cells, series and graph values. Tolerance for concentration ratios is 1e-12. Release metadata and source times come from the reference. Live data uses hourly and coarser series for up to 24 continuous hours, with optional minute arrays absent. The reference comparison exercises minute aggregation as well.

1. Verify the deployed predecessors before each upload. Use a multipart ES module upload with main module main.mjs, compatibility date 2026-12-01, ARCHIVE binding of type r2_bucket and CPU limit 4000 ms for the scheduled module. No public fetch handler. Confirm the sole cron expression is `12,27,42,57 * * * *`. Inspect control.json after propagation. Read-only checks must never trigger acquisition.
2. Confirm raw discovery, verified batch files and facts reconcile. Check the compressed release against its content hash, validate using the existing aggregate guard and run the browser suite before connecting the reader. Only current.json changes what the reader selects. An exception before promotion preserves the prior pointer. Retain every release.
3. Deploy the output of node edge/build-reader.mjs with ARCHIVE and ASSETS bindings to the existing static site after review. Preserve the seven UI assets, headers and 404 behavior. Exclude public-data.json from the static manifest so that exact route reaches the reader. Verify all eight responses with browser/verify-release.mjs and the new accepted bytes. The public handler accepts no user-provided R2 keys. No payer identities, transaction rows, role assertions, credentials or raw responses may cross this boundary.
4. Check control.json for stale next, stop, error, stats, spent and last.review. On a hold, disable the schedule and inspect the retained inputs. Do not reset counters. If release validation fails, roll back to the last verified static version once ownership is confirmed. Keep R2 private and reconcile the cursor before restarting. For catalog renewal only identical public source bytes renew automatically. Changed bytes require comparison and explicit review before the seven-day expiry. Recompile approved mappings to restate the recent window. Rebuild full history separately with SQLMesh.

Overview is bounded independently of the historical index. The previous device publisher cannot safely update a Worker with dynamic bindings.

The first scheduled attempt stopped before discovery because Workers rejected the redirect mode. The client now handles redirects manually and rejects non-success responses. The failed hour remained queued.
