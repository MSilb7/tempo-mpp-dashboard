# From verified hours to a provisional release

The initial gap below was closed by [the central warehouse](PRODUCTION_USAGE.md). Keep these first-run notes for reproducibility. Use the recurring procedure for subsequent hours.

## What worked on December 15, 2026

The operator used Node 22+, Python 3.13 with the pinned analytics environment, local DuckDB, and the anonymous Tempo endpoint on chain 4217. The code at `8268ce3` supplied the adaptive verifier. The [restart record](EVIDENCE.md#broad-restart--december-15-2026) captures the outcome. Keep real manifests, receipts, indexes, addresses, logs and local shortcuts in ignored private storage. No signing or paid fallback.

| UTC range, exclusive end | Discovered | Original warehouse receipts | Additional verified receipts | Eligible movements |
|---|---:|---:|---:|---:|
| Dec 14 20:00 – Dec 15 05:00 | 5,236 | 108 | 5,128 | 5,236 |
| Nov 18 00:00 – 01:00 | 450 | 12 | 438 | 450 |

These counts come from two independent replays. Equal transaction and payment counts here are incidental. Never add the overlapping November targeted totals. The 17:00 pilot on December 14 is separated from the 20:00 cutover by two targeted hours. December 1 through 13 have no coverage in these inputs. Missing hours cannot be shown as zero.

## Reproduce the check without dispatch

Use the verification checkout. On the operator Mac, read the ProgramArguments of the user LaunchAgent `com.tempo-mpp.free-verification`. After `run` the three paths are the verification store, hourly root and pilot root, in that order. The other LaunchAgent `com.tempo-mpp.hourly-usage` owns new discovery at minute 12. Restore all original inputs and independent budgets together if moving hosts. A fresh clone contains no private evidence.

```sh
store=.local/free-verification
history=.local/broad-history-nov18-30
agent="$HOME/Library/LaunchAgents/com.tempo-mpp.free-verification.plist"
hourly=$(plutil -extract ProgramArguments.4 raw "$agent")
pilot=$(plutil -extract ProgramArguments.5 raw "$agent")
# Between worker passes. Refreshes status but makes no network requests.
node scripts/verify-free.mjs audit "$store" "$hourly" "$pilot"
# Read-only. Supply aligned UTC bounds, ending just after the last included hour.
node scripts/broad-readiness.mjs "$hourly" "$store" 2026-12-14T20:00:00Z 2026-12-15T05:00:00Z
node scripts/broad-readiness.mjs "$history" "$history/supplement" 2026-11-18T00:00:00Z 2026-11-18T01:00:00Z
```

The second command family revalidates pinned manifests and both sets of snapshots, enforces continuous block boundaries, requires broad hourly scope, checks the original publication digest reference and receipt count, and rejects missing candidates, duplicate identities or changed artifacts. It prints aggregate counts only. Eligible movements follow [staging](../analytics/snapshots.py) and [public payment selection](../analytics/models/public_payment_facts.sql). For independent verification open each corresponding `YYYY-MM-DDTHH-warehouse/warehouse.duckdb` read-only and run `SELECT count(*) FROM raw.receipt_evidence`. This command family measures the import gap. It does not audit labels, valuations, privacy, SQLMesh outputs or completeness of the RPC source.

## How the first historical hour was acquired

1. **Check the queues.** Compare the last expected closed UTC hour against the cursor and most recent broad manifest. Inspect runner.log for completion before the following hour ends. Require no pause, cooldown, unavailable input, incomplete window, quarantine or pending hash across hours and retained. Check continuity in each range independently. The restart covered 6,750 hourly and 37,610 targeted historical transactions. The latest 402 finished 12 minutes 52 seconds after close. Wait for the shared lock and give fresh work priority.
2. **Preserve metering.** The separate historical root inherited the broad template and budgets once. The original hourly coordinator searched 1,750-block windows with at most six log calls, 12 receipt attempts and 200 campaign calls, plus a separate 72-call boundary ceiling. Leave spent counters intact. The [adaptive verifier](FREE_VERIFICATION.md#adaptive-rate-control) shares one rolling ledger, lock, pause and pacing state across fresh and supplemental historical verification. It batches at most 25 calls, reorders responses by ID, checks chain, receipts, canonical blocks, finality, UTC bounds and discovery logs, then replays each saved snapshot before indexing.
3. **Advance one hour.** The live command used was `TEMPO_BACKEND=duckdb python -m analytics.hourly_cursor --root .local/broad-history-nov18-30 --first-hour 2026-11-18T00:00:00+00:00` from the checkout with the analytics environment active. It dispatches real requests. Do not run it to inspect status. The first-hour argument remains fixed. Inspect `cursor.sqlite` with `SELECT first, next FROM cursor` first. A successful run advances one hour even when its original receipts are partial. A failed hour must resume its original coordinator. Preserve the original manifest, history index, review and all request ledgers.
4. **Reconcile overlap.** Pin the targeted parent by the UTC range in retained.json and validate its digest. Key receipts by chain and transaction hash. Remove the new hour's already verified hashes, intersect the remainder with the old manifest, its supplemental references and any reused pilot evidence. For each intersection, validate source digests, replay the raw receipt and blocks through `ingest` using all native tokens and the original finalized boundary, preserve acquisition time, then call `validateSnapshots` against the new candidate logs and segment. A matching hash alone is insufficient. Record old and new digests, never replace an existing index, reject conflicts and keep each movement by chain, transaction and canonical log index.
5. **Close the remainder.** The first hour had 450 candidates. Of 119 also present in targeted discovery, one was in the new 12. Replay supplied another 118. Only 320 more calls for receipts were needed. The worker reserved capacity before dispatch and completed those in 82 HTTP requests carrying 1,003 logical calls including integrity checks. Confirm 12 + 118 + 320 = 450, zero pending and no duplicate records. Run the independent offline check above.
6. **Preserve recoverability.** The private first-hour helpers are `replay-overlap.mjs` and `verify-shard.mjs` under the historical root. Keep them with `supplement/overlap.json`, `supplement/index.json`, snapshots, first-run.log, preflight.log, verify.log and replay.log. They were single-hour adaptations. Do not rerun the initializer on an existing store. Before advancing beyond 01:00 UTC, generalize the hour and parent selection and test restart, shared metering and overlapping scopes. A second independent rolling allowance or a duplicate targeted input in the live queue would break the safeguards.

## Shortest path to a live-ish dashboard

Use the contiguous recent broad range first. Full November history is unnecessary for a separately labeled provisional view.

1. Build a new private warehouse from immutable per-hour manifest and supplemental references. Preserve the original summaries and supplemental provenance separately. [Single-campaign import](../analytics/acquisition.py) currently binds receipts to the original manifest. [Composition](../analytics/composition.py) accepts up to eight targeted campaigns and explicitly rejects broad ones. Implement a distinct broad projection. Increasing a source limit alone cannot solve the missing receipts.
2. Reconcile candidate, verified transaction, eligible movement and excluded movement counts by hour, token and date. Rebuild SQLMesh, keep unknown clients and servers, apply only approved valuation mappings and disclose unpriced coverage. Recompute distinct addresses across the selected period. Do not add hourly distinct counts.
3. Extend [public export](../analytics/public_site.py) and the browser contract together. Require interval bounds, known gaps, freshness, explicit provisional days and suppressed comparisons across incompatible scopes. Keep the five-day release available separately. Do not connect a trend line from targeted history to broad hours.
4. Generate only minimized public aggregates. Compare to the private projection, exercise duplicate and missing input cases, validate privacy and rendered totals, retain rollback and follow the [release checklist](PUBLIC_DEPLOYMENT.md#post-merge-release-checklist). Verify hosted data after promotion. A repeating publication job needs the same checks, an atomic last-good fallback and a stale-data indicator. The two existing local jobs only collect and verify.
