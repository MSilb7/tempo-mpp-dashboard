# Local pipeline ownership and recovery

This runner serializes acquisition, SQLMesh mutation and audited publication on a **trusted local filesystem with cooperating writers**. It does not provision cloud services, prove freshness after the coordinator itself is rolled back, or authorize paid calls. MotherDuck/cloud single-writer acceptance remains separate.

## What owns what

The coordinator directory is independent of the campaign, warehouse and optional catalog. It contains the pinned campaign config, an increasing operation generation, the independent request-budget authority and an OS writer lock. Every bound store retains `.pipeline.json`. Direct ingestion/model/catalog commands refuse to mutate bound stores without the owner capability. Source facts, coverage and public schemas are unchanged.

```mermaid
flowchart LR
  C[Independent local coordinator: generation + OS lock] --> N[One bounded acquisition child]
  B[Independent request budget: reserve before dispatch] --> N
  N --> S[Canonical campaign snapshots and coverage]
  S --> M[SQLMesh import and models]
  M --> A[Independent audits]
  A --> P[Immutable publication + last-good pointer]
  C --> M
  C --> P
  C --> R[Coordinated private recovery bundle]
  R --> V{Current coordinator generation and budget match?}
  V -->|No| Q[Blocked / quarantined]
  V -->|Yes| T[Restore to fresh paths; preserve coverage and catalog dates]
```

The acquisition child inherits the open lock descriptor. If its supervisor dies, the child continues holding the OS lock until it exits; another trigger cannot start. There is no TTL or force-unlock command. Once the exclusive OS lock is available, the new owner can remove interrupted Node lock directories for these bound stores. This is safe only because every cooperating bound entry point requires the inherited capability. Replacing the lock inode or owner record fails the next ownership check. An already-dispatched RPC or running SQL statement cannot be retroactively cancelled; successor access remains excluded, and publication checks ownership again before promotion.

SQLMesh controls model plans and intervals, not ingestion request budgets. DuckDB holds the local analytical state. The supervisor owns stage ordering. The public Cloudflare site still serves a separately approved static export; running this pipeline does not deploy it.

## New local pipeline

[Check search scope](CAMPAIGN_INGESTION.md#check-search-scope-before-backfill) before using these commands. The run example is for a future authorized batch. Historical expansion is on hold.

Use the pinned Python environment. Paths stay in ignored `.local/`. Init makes no source requests. It requires fresh coordinator, campaign and warehouse paths; an existing reviewed catalog may be bound. Do not initialize a new budget to replace an exhausted/legacy campaign.

```sh
python -m analytics.pipeline --coordinator .local/continuity/new-pipeline init --search-scope broad \
  --config .local/reviewed-config.json --campaign .local/campaigns/new-pipeline \
  --warehouse .local/warehouses/new-pipeline --catalog .local/catalog
# One explicit anonymous-RPC batch, using immutable campaign/run caps:
python -m analytics.pipeline --coordinator .local/continuity/new-pipeline run --search-scope broad
# Retry model/import work without acquiring another receipt:
python -m analytics.pipeline --coordinator .local/continuity/new-pipeline import-latest
```

There are no automatic retries. Discovery-only batches may have no verified receipts: retain the checkpoint and previous publication; do not publish zero activity. Model/import failures retain pending source work and the prior good serving pointer. `import-latest` replays the exact campaign manifest with canonical deduplication. The runner does not refresh or approve the catalog automatically.

## Capture and restore

Capture holds the pipeline owner while using the existing warehouse lock and recovery format. It copies bounded source-owned campaign/catalog dependencies, validates the campaign against the separate budget authority, retains catalog versions and approved/candidate pointers, and verifies copy hashes. It excludes the coordinator, consumed-budget authority and lock capabilities. Files and directories are synced before exposing a completed bundle. Bundles contain live evidence when used with real inputs; they are not public exports.

```sh
python -m analytics.pipeline --coordinator .local/continuity/new-pipeline capture \
  --bundle .local/recovery/pipeline-capture
# Retain the returned manifest digest as REVIEWED_SHA.
python -m analytics.pipeline --coordinator .local/continuity/new-pipeline restore \
  --bundle .local/recovery/pipeline-capture --manifest-sha REVIEWED_SHA \
  --destination .local/recovered/pipeline
```

Restore requires the **immediately captured operation generation** and the identical current budget authority. Any intervening work-owner operation conservatively invalidates this restore permission—even one that spent no calls. This intentionally favors blocking over reconstructing uncertain history. Capture a current state again when possible; do not edit counters/generations or refund ambiguous requests. Both-store/coordinator rollback cannot be detected locally and remains an incident, not permission to resume.

Restore uses a restore-only owner that cannot mutate active stores or dispatch RPCs. Restore can recover missing campaign, warehouse and catalog stores as long as the independent coordinator/budget authority survived. Failed attempts may retry the same verified capture into a fresh destination; only successful promotion advances its generation. Restore validates all copied dependencies before selecting the new store paths. Its result still requires audited replay; `run` checks budget continuity and replays/audits an existing warehouse before any new RPC. Failed targets remain quarantined and must not be used. Original paths remain present but are fenced from further mutation after relocation. A repeated restore cannot overwrite a destination or reuse an older generation. Standalone warehouse recovery retains the pipeline binding and cannot silently convert a bound warehouse to an uncoordinated writer. Catalog observation/approval timestamps are copied, never renewed; stale catalogs remain stale. Public-data promotion still applies the existing freshness and disclosure gates.

## Boundaries and next gates

- Legacy memo campaigns can use the explicit migration below. Legacy SQLite jobs and remote migrations remain unsupported. Initialization still refuses existing stores.
- New separately bounded local campaigns may use this runner after normal scope/budget review. No live acquisition was performed for its implementation.
- Remote MotherDuck/PostgreSQL transactions, distributed fencing, remote authoritative generation durability and actual R2 recovery remain unverified/unprovisioned. No remote safety claim follows from local tests.
- The read-only `analytics.acquisition_recovery` assessment still always denies resume: it lacks the independent coordinator capability. Do not interpret its integrity result as an operational permit.

Synthetic acceptance lives in `analytics/tests/test_pipeline.py`: competing triggers, inherited locks after a real supervisor kill, binding/ownership loss, exact restored publication, stale capture after additional spending, corruption quarantine, preserved catalog pointers, continuation after relocation and repeated-import deduplication. CI runs the tests and end-to-end eval with no network in the container. [C-REC1](compounding/2026-12-09-1630.md) remains open for remote authority and legacy migration; local completion is not cloud readiness.


## Reviewed legacy campaign migration

`migrate` binds an existing quiescent memo campaign and its current warehouse in place; it makes no RPC calls. Use the original current source, not an arbitrary backup. Inspect all known copies/run receipts first: local hashes establish selected content, not proof of freshness after whole-machine rollback. Pin SHA-256 digests of `checkpoint.json` and `requests.jsonl`; require the warehouse acquisition pointer to match the latest validated source manifest. Preserve a private pre-migration backup.

The migration holds the warehouse/catalog locks and exclusive legacy campaign directory lock. It validates the complete source, requires checkpoint counters to equal ledger-charged counters, and seeds the independent authority with those consumed counts and unchanged lifetime caps. It binds the checkpoint and all stores before exposing the coordinator. No counters are reset and no exhausted allowance is renewed. A failed migration deliberately leaves its directory lock and incomplete coordinator for inspection; do not delete/reinitialize them to retry. Existing independently bound campaigns cannot be remigrated.

```sh
python -m analytics.pipeline --coordinator .local/continuity/existing migrate \
  --campaign .local/campaign/run --warehouse .local/campaign/warehouse \
  --checkpoint-sha REVIEWED_CHECKPOINT_SHA --ledger-sha REVIEWED_LEDGER_SHA
python -m analytics.pipeline --coordinator .local/continuity/existing import-latest
```

After migration, replay without network, capture, restore into fresh paths, replay again and compare publication bytes and request counters before acquisition. Old source paths remain fenced. If lifetime receipt allowance is exhausted, new dates require a separately scoped campaign with explicit new caps; do not change the original scope or combine separate campaign warehouses without a reviewed multi-campaign aggregation contract. Keep requested/queried/verified/pending coverage by day and campaign. Separate campaigns are not a coverage union or proof of completeness.


## Current local operations — December 10, 2026

In the `campaign-budget-authority` checkout, the surviving authorities are `.local/continuity/nov18-20` and `.local/continuity/nov21-22`. Read each `pipeline.json` to locate its active restored campaign and warehouse; do not resume the old pre-migration paths or backups. Both receipt caps are exhausted (3,000 and 400 respectively); a normal `run` is a no-acquisition audited rerun. Live acceptance and pre-migration/restore bundles are ignored under `.local/campaign-migration/`. The separate boundary planner used 44/100 permitted anonymous requests and refuses automatic reruns.

November 21–22 is a separately scoped partial sample, not a continuation resetting the older budget. Both campaigns have been restored and replayed with exact publication/counter preservation. The offline projection below now combines both pinned campaigns into a five-day release candidate under `.local/multi-campaign-release/`; consult STATUS and the associated release PR for deployment state. It retains scope, overlap deduplication, per-day/per-campaign coverage, catalog provenance and exact distinct unions. Do not concatenate daily distinct counts or present uneven sampled volume as adoption growth. No cloud resources or scheduler were provisioned.


## Offline multi-campaign projection

`python -m analytics.composition --home .local/projections/reviewed --manifest /pinned/campaign-a/manifests/SHA.json --manifest /pinned/campaign-b/manifests/SHA.json` creates a separate writer-locked analytical home. Pin current immutable manifests under each source's coordinator; never run acquisition, renew budgets, or merge DuckDB files to compose history. Up to eight same-chain/same-source-mode campaigns and 31 requested days are supported. Repeat identical manifests in any order safely; one revision per campaign is required. Membership is immutable: build a fresh projection for changed source revisions. Sources remain unchanged. After an interrupted staging operation, repeat the same command; generic resume fails until the complete declared evidence set is present.

The descriptor pins source manifest hashes. Offline replay validates every source, rejects conflicting receipt/movement evidence and deduplicates canonical identities before SQLMesh models and distinct aggregations. A whole-publication audit requires exact equality with the source evidence union. Reuse the approved catalog explicitly with `analytics.public_metrics.apply_catalog`; catalog dates and provenance must not be renewed by composition. Public export/deployment remains a separate reviewed step.

Coverage schema 2 (`bounded-memo-composition-v1`) retains each campaign's schema-1 summary and deduplicates candidate/verified receipt hashes per UTC day. Window counts sum **campaign work units**, which can overlap; they are not unique blocks or coverage percentages. Known pending receipts are the candidate union minus the verified union. Some source windows can remain unfinished even when another campaign verified their candidates. All whole-day and chain-completeness claims remain false. Comparisons stay unavailable for these uneven samples. Public summaries contain no endpoint, wallet association, private job data or raw receipts.
