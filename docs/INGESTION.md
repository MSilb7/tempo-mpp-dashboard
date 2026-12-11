# Durable ingestion and recovery

**Migration update:** explicit reviewed local memo-campaign migration is now provided by [the pipeline runbook](LOCAL_PIPELINE.md#reviewed-legacy-campaign-migration). Earlier statements below about migration being unimplemented describe the original slice. Consumed allowance remains immutable; SQLite/cloud migration is still unsupported.

The coordinator in `analytics/ingestion.py` connects bounded Node discovery/receipt acquisition to the existing idempotent SQLMesh loader. Use the pinned Python environment from [Start here](START_HERE.md). It requires Node 22+, Python 3.13 and local POSIX storage/locking. No wallet or paid endpoint integration is used.

## Start a bounded job

Create `.local/window.json` using the same discovery fields as the [root README](../README.md#ingestion-and-tests): `chainId` (`"4217"` or `"42431"`), inclusive integer `fromBlock` and `toBlock`, and `tokens` (1–20 actual native TIP-20 addresses). Select a fixed finalized interval and a free RPC endpoint. Optional controls:

| Field | Default | Limit / purpose |
| --- | --- | --- |
| `windowBlocks` | 100 | 1–1000 blocks per discovery window |
| `batchSize` | 25 | 1–100 transactions per verified receipt snapshot |
| `maxPages` | 10 | 1–20 REST pages per window; 50 rows per page |
| `observationKey` | `initial` | 1–80 letters/digits/underscores/hyphens; change to intentionally re-observe the same range |

A job spans at most 10,000 blocks and 1,000 windows. Discovery remains limited to 100 selected transactions **per window**, regardless of batch size. Narrow dense windows if this or the page limit is exceeded; automatic splitting and unbounded backfills are not implemented. A single block exceeding the discovery limit needs a future acquisition strategy.

```sh
TEMPO_RPC_URL=https://YOUR_FREE_PUBLIC_TEMPO_RPC \
  .local/venv/bin/python -m analytics.ingestion --home .local/ingestion \
  start .local/window.json --warehouse .local/live-analytics
```

Use a verified-snapshot warehouse or a fresh directory, never an `init-demo` warehouse. Synthetic and live data still cannot mix. Checkpoint home and warehouse must differ. Keep both in ignored `.local/`. The checkpoint stores the resolved warehouse path; moving a warehouse requires a future explicit relocation procedure. It stores only the RPC origin, never endpoint paths, queries, credentials or provider error bodies.

The job identity includes normalized config, source origin, source mode and warehouse path. Resubmitting identical inputs resumes the same job; a completed job is a no-op. Expand bounds to create an overlapping/new job. Change `observationKey` to intentionally recheck the exact same interval later for indexer lag. These repeated observations add provenance, while canonical payment keys prevent metric duplication.

## Inspect and resume

```sh
.local/venv/bin/python -m analytics.ingestion --home .local/ingestion status
TEMPO_RPC_URL=https://YOUR_FREE_PUBLIC_TEMPO_RPC \
  .local/venv/bin/python -m analytics.ingestion --home .local/ingestion resume JOB_ID_FROM_STATUS
```

`status` needs no network or credentials. It reads a consistent, read-only database snapshot without taking the acquisition writer lock, so it can monitor an active run. A nonexistent store is an error, not an empty newly created database. It reports every requested window, completed discovery metadata, verified/imported batch counts, empty windows and unfinished work. Output contains acquired candidate identifiers: keep any redirected output in `.local/`, not Git. A failed command leaves its registered job discoverable through `status`; if failure preceded registration, resubmit `start`.

A pending job rechecks the pinned range-end block hash against the expected chain and current finalized height before proceeding. Changed anchors stop for explicit reconciliation. Completed jobs do not make network calls or claim fresh finality. Already imported batches retain their as-acquired verification; checkpoint recovery is not a continuous reorg monitor.

## Checkpoint boundaries

```mermaid
flowchart TD
    J[Persist immutable job and requested windows] --> D[Discover one bounded window]
    D --> C[Commit discovery plus deterministic batch selections]
    C --> R[Verify a receipt batch through Node]
    R --> S[Write and fsync content-addressed snapshot]
    S --> P[Commit snapshot path and hash in checkpoint DB]
    P --> M[Idempotent SQLMesh import and audited publication]
    M --> A[Commit imported acknowledgment]
    A --> N[Continue remaining batches and windows]
```

- Interrupted pagination restarts **that window** from its first page. We do not persist provider cursor tokens, which may expire. Completed windows' discovery and their batch selections are reused.
- An interrupted receipt acquisition repeats only its uncheckpointed batch. Completed snapshots are reused with SHA-256 integrity checks.
- A crash after publication but before acknowledgment repeats the saved snapshot import. The existing loader makes this idempotent. Failed builds keep the previous publication and pending model work.
- Empty discovered windows are recorded as completed discovery with zero batches; no fake empty payment snapshot is created.
- Each successful batch can publish independently. A job is not an atomic whole-range publication. Consult checkpoint status for unfinished windows; a current publication may contain only a subset of the requested job.
- SQLite transactions (`synchronous=FULL`) protect checkpoint transitions. Snapshot files are flushed, fsynced and atomically renamed before DB references commit. A local advisory writer lock releases when the process exits, including abrupt termination. Orphan snapshots from pre-commit crashes are harmless; no automatic garbage collector exists yet.

Back up the checkpoint directory and warehouse together while idle. Snapshot integrity failures, changed chain evidence or source-mode mismatches stop rather than silently replace history. This is a local single-writer design, not a distributed/cloud transaction protocol.

## Coverage and provenance

`work_complete` and `status: complete` describe completed requested work, **never verified chain completeness**. Pagination exhaustion may coexist with indexer lag, missing history and token/transaction selection bias. Range/day completeness remains false; an empty window does not prove zero chain activity. Completed windows are not used to skip overlapping jobs.

Each imported snapshot carries validated `discoveryContext` linking its job/window, requested bounds, discovery time, page/row counts and candidate count into SQLMesh's source manifests. This is acquisition provenance, not independent chain evidence. The full checkpoint ledger retains empty and pending windows; SQLMesh publications contain provenance only for imported snapshots. Existing standalone v1 snapshots remain supported without discovery context.

## Verification

```sh
node --test test/*.test.mjs
.local/venv/bin/python -m unittest discover -s analytics/tests -v
```

Synthetic integration tests force an abrupt process exit after real SQLMesh publication, resume from saved evidence, interrupt discovery/receipt/import stages, overlap ranges and intentionally re-observe a range. They assert unchanged daily/rolling totals, distinct canonical facts and additional observation links. Other tests reject changed range anchors, corrupted snapshots and incompatible sources. No live acquisition or paid requests are needed for validation.

## Bounded public memo discovery

For new multi-day work, use [bounded campaigns](CAMPAIGN_INGESTION.md). The adapter below remains the compatible single-selection v1 path; its exhausted lifetime budget is never reset or silently migrated.

`scripts/discover-memos.mjs` discovers finalized `TransferWithMemo` logs across a selected approved native TIP-20 token list, filters locally for exact MPP v1 server **or client** fingerprints, and passes each candidate transaction to the existing receipt/block verifier. It does not infer a customer, originating application, job, tool endpoint or economic role from that match. Whole verified receipts retain adjacent movements; those are not necessarily demand from the matched project.

Use an anonymous HTTPS RPC without credentials/query/fragment and a config under ignored `.local/`. Config fields are `chainId` (string), inclusive `fromBlock` / `toBlock`, `tokens`, `fingerprints`, `windowBlocks` (at most 10,000), `maxLogRequests` (at most 120), and `maxReceiptAttempts` (at most 200). The total requested span is at most 1,200,000 blocks. Review tokens through the shared registry first; the decoder's native-token syntax check is not asset approval.

```sh
TEMPO_RPC_URL=https://PUBLIC_RPC node scripts/discover-memos.mjs \
  .local/memo-config.json .local/memo-acquisition
```

Only output beneath the checkout's real ignored `.local/` is accepted. A single-writer lock prevents concurrent mutation. Checkpoints validate immutable scope, contiguous windows, counters and saved evidence before resume. Writes sync files and directories before proceeding. Log/receipt attempts are recorded before calls; failures and interruptions consume budget. Explicit log range/size failures can subdivide windows within the same request cap; auth/rate/payment/unknown failures stop. HTTP 402 never triggers payment. Chain/finality/anchor checks add bounded control requests beyond the named log/receipt counters. Receipt verification also reads blocks/finality; `maxReceiptAttempts` is not a total HTTP request cap.

Budgets are **lifetime caps**, not reset on rerun. An exhausted selection cannot currently be extended. A separately reviewed new bounded acquisition is required for more coverage; import overlapping verified snapshots through the existing SQLMesh `load-snapshot` path so movement identities deduplicate. Do not delete counters to make progress. An interrupted writer lock requires checking that no writer is alive before removing that lock; never delete the checkpoint or snapshots for recovery.

Checkpoint `complete` means every selected candidate in requested RPC windows was verified. It does not establish provider completeness or complete-chain/day coverage. The manifest retains exact filters, window progress, candidate evidence, source, pinned finalized end-block identity and snapshot hashes. Standard verified snapshots retain selected-transaction coverage; the broader memo-discovery manifest is **not yet a SQLMesh/public-export coverage schema**. Keep it alongside the warehouse and explicitly describe the selection and pending ranges in any release review. Never fill unqueried windows with zeros or present this receipt sample as population growth.

The December 9 pilot requested November 18 UTC and stopped at its 200-receipt cap after two log windows: one complete, one partial and fifteen unqueried. It yielded 422 canonical movements / 200 positive MPP movements, observed 00:00:54–02:22:56 UTC. Offline snapshot replay, fresh SQLMesh import and byte-identical repeat import pass. No multi-period trend can be established by this pilot. That pilot motivated the now-implemented [campaign continuation and acquisition-manifest projection](CAMPAIGN_INGESTION.md). Keep the original checkpoint intact; use the new path for reviewed multi-day scope, measure free RPC rate limits and keep request budgets visible.

## Opt-in independent local campaign authority

[Guarded campaign runner](CAMPAIGN_AUTHORITY.md) binds new campaign checkpoints to a separately stored local budget authority and non-expiring writer lock. It rejects old campaign counters before dispatch and checks ownership before campaign writes. It does not migrate existing runs, restore external stores, authorize exhausted live campaigns or provide cloud/SQLMesh fencing. The structural recovery assessment remains blocked.
