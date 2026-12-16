# Hourly history and daily analytics

Use one private R2 Standard bucket with key prefixes. An hour is a recovery unit. A UTC day is a local analytical partition. A month is the delivery unit for hourly drilldown. Never create a bucket per hour or put a payer, service or token in a partition path.

## Operating a historical pass

Use Node 22 and the pinned Python environment in the private production checkout. Keep all old local dispatchers disabled. The first non-genesis block returned by the public RPC was January 16, 2026 at 20:51 UTC. Stop at that hour. The local range ends December 15 at 13:00 UTC, exclusively. The Worker owns subsequent hours. Prioritize the latest missing hour. The scope flag is mandatory. At most one low-priority Node subprocess runs under a local file lock. Start with a small pass, then repeat with a larger time budget. The time limit applies before starting another hour. Touch .local/history-v1/PAUSE to stop after the current attempt and remove it to resume. Never delete the separate rolling reservation ledger to clear an error.

```sh
nice -n 15 .local/venv/bin/python -m analytics.archive --catalog .local/production-catalog --prior .local/production/warehouse.duckdb
nice -n 15 python3 -m analytics.archive_runner --scope broad-all-native --hours 7 --minutes 90
nice -n 15 .local/venv/bin/python -m analytics.archive --catalog .local/production-catalog --prior .local/production/warehouse.duckdb
```

Use --prior only with the reviewed frozen SQLMesh database, without concurrent writers. For a fresh start without prior data skip the first command and omit --prior. Keep the same inputs on every build. Reserve 14,000 calls and 4,000 attempts per pass before dispatch. Release unused capacity only after a normal result. Stop below 15 GiB free. A provider cooldown defers all requests to that provider. Never route around throttles or pay a challenge. Inspect runs.jsonl and the independent .local/history-budget-v1.json on a hold. Repair the underlying cause before releasing a stop. One completed hour can span several passes.

The local compiler verifies evidence digests, imports raw records into disposable DuckDB tables and evaluates the SELECT bodies of the three production SQLMesh FULL models using the same mapping functions. This is offline replay without a SQLMesh scheduler. It checks the Worker's eligible movement identities and values, rejects duplicate keys, and checks both directions of the Parquet round trip. Daily Zstandard Parquet files include the exact decimal amounts. Replaying after a reviewed policy change generates a separate version. Retain the original and reconcile changes before replacing history. An ordinary append refuses a changed policy, revised totals or missing prior coverage.

## Publishing and recovery

1. Build the scheduled script per EDGE_USAGE.md. When the history field is absent it reads up to 48 retained hours from the original start. Check the private live index and policy before connecting the reader. That initial bootstrap is bounded. A longer outage needs a reviewed offline rebuild.
2. Run `node edge/history-upload.mjs .local/history-v1/history.json ACCOUNT new stage` and execute the generated call through the authenticated Cloudflare connector. For subsequent runs replace new with the prior local digest. Stage only the validated index, never local raw data. Repeat with promote after review. Use one historical publisher. The pointer check detects stale predecessors but is not a distributed lock. Read back the index. The live writer owns a separate pointer.
3. Run `node edge/deploy-reader.mjs BUNDLE ACCOUNT PRIOR_VERSION` to generate the guarded connector call. It builds the reader with both bindings and rechecks the deployed predecessor, index and fresh aggregate immediately before upload. Preserve the current private version and reviewed UI bundle before release. Run the production bundle guard, local and hosted browser verification, and check daily sums against monthly detail. Verify private routes remain inaccessible. On failure restore the previous owned reader and historical pointer after checking version ownership. Never run the legacy static publisher.
4. The History tab combines daily totals and loads hourly detail on demand. USD is a nominal micro-dollar sum over reviewed tokens only. A verified transaction has one block and hour, so hourly distinct payment transactions are additive. Unique addresses, concentration, client and service views remain scoped to the recent Overview. Missing periods are unmeasured. The deployment cannot establish that an RPC returned every chain log.

## Storage

Raw snapshots stay compressed JSON in private hourly prefixes. Historical raw and Parquet files remain local until a separate verified backup. Cloud evidence stays private in R2. Never delete an original to reduce storage without an independently verified backup. During the design check, gzip over 630 full receipt records took 134,415 bytes compared with 162,914 for typed Zstandard Parquet. Opaque string Parquet took 116,382 bytes but requires a separate decoder and loses column selection. Auto-inferred transfer columns failed an exact object round trip. Do not infer financial types.

Treat 7 decimal GB as a planning ceiling. Live dispatch stops before 5 GB cumulative reserved writes. The historical index is limited to 2 MB per version. Check shared R2 usage before promotions and review at 70% of the project allowance. Other projects can consume included capacity. No account billing limit or plan change is implied.

## Longer sessions and capacity checks

For a reviewed extended pass run the following from the dedicated checkout after the pilot stops. One session, one writer, no launch agent. A new command resumes from completed hours. The time budget bounds new work. A running hour may finish after it. The archive session uses a separate compiler process after at most 24 successful hours or 90 minutes. A failed range stays owed. Repeated historical timeouts can be deferred after respecting the shared provider cooldown. Contiguous published live hours never skip ahead. A neighboring boundary is only a hint and must pass two fresh canonical timestamp checks.

```sh
nice -n 15 .local/venv/bin/python -m analytics.archive_session --scope broad-all-native --minutes 1440 --catalog .local/production-catalog --prior .local/production/warehouse.duckdb
```

The launcher does not publish or hold cloud credentials. Stage and promote the local index at checkpoints through the reviewed connector procedure. Run `node edge/capacity.mjs ACCOUNT` and execute its read-only connector call for freshness, backlog, cooldown, retained size and remaining write reservations. It uses a conservative sum of six-hour bucket maxima. Historical writes stop for review at 4.9 GB retained, 3.5 GB of live reservations or 8 GB across reporting buckets. Telemetry can lag. It is neither a bill nor an account spending cap. Do not reset live reservations from a lower sampled size.
