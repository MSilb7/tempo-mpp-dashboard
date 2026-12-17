# Pipeline data dictionary

**2026-12-17** Client status `randomized` denotes likely randomized Taskmarket IDs. These contribute zero eligible client fingerprints and remain in the omitted concentration amount. [Reviewed identity rules](REVIEWED_IDENTITIES.md#taskmarket-and-release-wide-client-counts)

**December 17 UTC · [Cloud cohort watcher](CLOUD_COHORTS.md).** The private review index maps UTC hours to immutable review file hashes. Cache rows are per reviewed hour. The private status object reports a single rolling study and its coverage. All keys are under cohorts/v1/.

**December 16, 2026 · [Reviewed identities](REVIEWED_IDENTITIES.md).** One approved interpretation per role and ten-byte fingerprint in the combined registry. Clean labels and confidence are separate. Generic service status indicates a literal without operator identity.

**December 16, 2026 · [Automatic cohort restatement](PATH_ECONOMICS.md#revision-boundary).** Source-mode isolated Python projections. One Movement per canonical transfer_id carries relative UTC day, evidenced sequence, token, integer atomic amount, movement type, exclusion reason and synthetic flag. One Attribution per identical key carries sourced role, confirmation, optional resolved account, client/service pair, integer USD micros and purpose. The projection includes covered days, threshold, upstream inventory digest and version pins. One result per revision supplies one disposition per key, atomic totals by token and reason, blockers and optional study output. The [private adapter](COHORT_ADAPTER.md) consumes one complete cohort-review.json per study window keyed by transfer ID and atomically replaces cohort-status.json with aggregate counts, amounts, coverage and optional metrics. No SQL schema or public fields changed.

**December 16 UTC · [Historical partitions](HISTORY.md).** History covers audited broad hours. Overview retains recent attribution. The initial local replay reconciled 18 prior broad hours and a 969-receipt gap hour. Use the new bundled reader and the two guarded pointers. Earlier static instructions are superseded.

Private history index v1 rows contain UTC epoch milliseconds, first and last block, window count, verified candidates, eligible movements, distinct eligible transactions, unpriced movements and nominal USD micros as a decimal string. The public monthly endpoint removes block bounds. Daily rows replace the timestamp with a UTC date and verified hour count. Only hours with all discovered receipts verified enter the index. Private daily facts use the columns of tempo.public_payment_facts under date=YYYY-MM-DD with one content-versioned file per build. Use the selected version rather than a wildcard across restatements.

**December 16 UTC · [Free RPC recovery](EDGE_USAGE.md).** After two throttles, separate hourly data boundaries from recovery attempts. Permit one closed hour per wake. Retry counters and effective delay are in private control stats. Tests cover provider cooldowns, request accounting and accurate publication while behind. Preserve the cursor and never race an active lease.

## Private cloud objects

[Hourly Worker](EDGE_USAGE.md) control.json owns a single writer lease, cumulative reserved bytes, attempt ledger, cooldown, stop and next UTC hour. Each hours/epoch-ms prefix holds discovery.gz (one campaign with pending candidates and version reviews), numbered verified batches keyed by first candidate offset and facts.gz (private eligible movement rows plus coverage). Each releases/SHA256.gz is an immutable compressed public aggregate keyed by uncompressed bytes. current.json identifies the accepted release, exclusive end and payment count. These objects add no SQL columns.

## Central raw tables

`usage_mode` pins the warehouse to one synthetic flag. `usage_sources` records one revision per manifest. `usage_windows` records an inclusive block range with half-open UTC bounds, search scope and unknown-version evidence. Candidates and receipts key by manifest and transaction on Tempo 4217. Blocks key by manifest and height. Movements key by manifest and canonical transfer identity. A receipt can be absent while its candidate remains present. Targeted and broad observations can overlap. Only broad movements flow to the new public fact input.

The [broad replay report](BROAD_REPLAY.md) has one row per UTC hour. For a successful replay, discovered transactions equal original warehouse receipts plus supplemental receipts. Eligible movements count positive non-self MPP-v1 transfer events independently. This is an offline diagnostic, outside the serving schema.

## Private production pointers

- `refresh.json` records a checked source generation, readiness and catalog review state. `review.json` identifies the latest and prior population reports. Each group in reports is a token, client key and status, service key and status and valuation basis with movement count, exact amount, unvalued count and nominal micro-USD.
- `candidate.json` identifies the most recently guarded bundle. `accepted.json` additionally requires local browser checks. `hosted.json` records the observed Cloudflare version, deployment, revision and verification time. Retain all three boundaries and prior releases. [Operations](PRODUCTION_USAGE.md) explains recovery.

## Private verification supplement

- `pace.json` stores the next pass attempt cap (`groupLimit`), pre-request delay in milliseconds, congestion strikes and earliest resume time in epoch milliseconds. Status includes the same fields under `pace`.
- `budget.json` has one rolling reservation per group with epoch milliseconds, logical RPC maximum and receipt attempts.
- `index.json` keys work by original manifest SHA-256. Each entry retains the UTC hour, search scope, immutable snapshot references and per-hash retry count, reason and next eligible time. Each snapshot covers up to 25 transaction hashes and uses the existing ingestion schema.
- `retained.json` pins daily campaign paths and digests, optionally with a replayable overlap source.
- `status.json` records the latest pass and per-hour and retained campaign discovered, pending, quarantined and window completion fields. Quarantine is a subset of pending. Verified equals discovered less pending after replay of both sources. The latest pass counts are not lifetime counts. See [recovery and coverage](FREE_VERIFICATION.md).

## Broad campaign artifacts

Private campaign checkpoint runs, manifests and new cursor coverage records expose `searchScope`. The [offline inspection command](CAMPAIGN_INGESTION.md#check-search-scope-before-backfill) reconstructs broad versus targeted from legacy selectors as well. Campaign identity, public acquisition summaries and SQL columns are unchanged.

- Campaign config `tokens=all-native` and `fingerprints=any` identify broad discovery. The private summary scope is `native-mpp-v1-all-fingerprints`. Its token count is distinct candidate emitters observed in queried windows. Zero fingerprint filters means unrestricted identity. These counts do not describe verified payments.
- Each discovery review record contains an observed version byte, a native namespace flag and one normalized log. The private hourly review report groups by version and flags unresolved or changed token metadata. Its source is [discovery_review.py](../analytics/discovery_review.py).
- Broad snapshot coverage carries `tokenScope` and the sorted union of native v1 token addresses in verified receipts. Replay recomputes the set per receipt. SQL table definitions and targeted snapshot semantics are unchanged.

[System diagrams](ARCHITECTURE.md) is the shared visual entry point. [Generated schema](DATA_SCHEMA.md) owns exact columns, SQL constraints and model lineage; this document explains what the records mean. Update both under [the maintenance contract](PIPELINE_MAINTENANCE.md).

## Physical ownership

| Store | Current owner/location | Meaning |
| --- | --- | --- |
| Analytical database | Local DuckDB per isolated warehouse home | Project-owned `raw` tables, SQLMesh modeled outputs and local SQLMesh bookkeeping. Synthetic/live homes stay separate. |
| Single-selection ingestion checkpoint | Local SQLite `checkpoints.sqlite3`, separate from warehouse | Jobs, requested windows and receipt batch progress. It is not the canonical payment table. |
| Local campaign authority | Separate ignored directory; one `authority.json` per immutable campaign scope and one ephemeral `.writer-lock/owner.json` | UUID, generation, mode, immutable caps and cumulative RPC/log/receipt counters. Current authority must survive campaign-only restore; never public or a warehouse backup dependency. [Contract](CAMPAIGN_AUTHORITY.md). |
| Multi-day campaign store | Local JSON checkpoint and append-only request ledger, separate from warehouse | Immutable scope, consumed attempts, discovery/verification progress and source snapshots. Imported manifests are retained inside the analytical home too. |
| Public catalog | Local immutable source/snapshot JSON plus candidate/approved pointers | Versioned public realm declarations; a catalog match is an inference, not authenticated identity. |
| Publication and recovery artifacts | Ignored local files | Validated serving versions and private warehouse recovery bundles. Different allowlists and access boundaries. |
| Hosted dashboard | Cloudflare Static Assets | Approved aggregate snapshot, not a querying database or full pipeline. |
| MotherDuck, production PostgreSQL state and R2 | Proposed runtime under PIPELINE_ROLLOUT | Connection/object-transport adapters exist; provisioning and runtime acceptance are separate from code availability. |

Do not mount an R2 object containing DuckDB as a shared writable database. Do not infer that a catalog refresh or a merged model change refreshed the hosted payment data.

## Backfill records and keys

Prefixes below identify separate SQLite stores in the [generated schema](DATA_SCHEMA.md). Relationships are application joins. The daily and hourly paths have separate run identities.

```mermaid
erDiagram
    DAILY_PLANS {
        TEXT run_id PK
        TEXT manifest
    }
    CURSOR ||--o{ COMPLETED_HOURS : tracks
    CURSOR {
        INTEGER id PK
        TEXT first
        TEXT next
    }
    COMPLETED_HOURS {
        TEXT hour PK
        TEXT coverage
    }
    HOURS ||--|{ CONSUMED : meters
    HOURS {
        TEXT id PK
        TEXT manifest
    }
    CONSUMED {
        TEXT id PK
        TEXT lane PK
        INTEGER rpc
        INTEGER logs
        INTEGER receipts
    }
    HISTORY_SCOPE ||--o{ MANIFESTS : bounds
    MANIFESTS ||--o{ FACT_SOURCES : contributes
    FACTS ||--|{ FACT_SOURCES : observed_in
    MANIFESTS {
        TEXT id PK
        TEXT coverage
    }
    FACTS {
        TEXT kind PK
        TEXT id PK
        TEXT evidence
    }
    FACT_SOURCES {
        TEXT kind PK
        TEXT fact_id PK
        TEXT manifest_id PK
    }
```

- [Daily](../analytics/daily_plan.py) binds a run ID to immutable plan content. Registration alone grants no dispatch. [Hourly](../analytics/hourly_budget.py) tracks consumed attempts per run and lane. Reserve before dispatch and keep debits on timeout. Campaign counters remain independently enforced. Never restore spent allowance from evidence.
- [Cursor](../analytics/hourly_cursor.py) keeps one origin and next UTC hour, plus one coverage record per committed hour. Indexing precedes cursor commit. A crash between them replays against the same index. Completion records processing and permits partial coverage.
- [History](../analytics/usage_history.py) binds a database to one chain and synthetic/live mode. One manifest digest can support many facts and one fact can recur across manifests. Join on `(kind, fact_id) = (kind, id)` and `manifest_id = manifests.id`. IDs are transaction hashes for receipts and canonical movement IDs for movements. Count facts before joining sources. Exact replay adds nothing and conflicting overlap rolls back.

## Warehouse grains and relationships

| Tables / models | Grain and purpose | Owning implementation |
| --- | --- | --- |
| `raw.snapshots` | One imported content-identified snapshot and its pending/applied publication progress. | [snapshots.py](../analytics/snapshots.py) |
| `raw.movements` | One canonical movement, including excluded movements with reasons. | [snapshots.py](../analytics/snapshots.py) |
| `raw.transfer_observations` | One snapshot–movement association; repeated acquisition does not create a new movement. | [snapshots.py](../analytics/snapshots.py) |
| `raw.receipt_evidence`, `raw.block_evidence` | Canonical receipt/block evidence keyed independently; payload details remain retained JSON. | [snapshots.py](../analytics/snapshots.py) |
| `raw.transfers` | Eligible positive ordinary MPP transfers for modeling; one row per transfer identity. Excluded movements remain elsewhere. | [schema.py](../analytics/schema.py), [snapshot selection](../analytics/snapshots.py) |
| `raw.service_labels`, `raw.label_changes` | Sourced, time-bounded service category assertions and durable restatement work. Validity ends are exclusive; current category workflow rejects overlapping intervals. | [workflow.py](../analytics/workflow.py) |
| `raw.payment_context` | Additional transaction/recipient/time context per eligible transfer. | [attribution.py](../analytics/attribution.py) |
| `raw.payment_assertions` | Movement-specific role/tool assertions, with evidence/confidence/source and explicit supersession. Multiple historical assertions are not multiple payments. | [attribution.py](../analytics/attribution.py) |
| `raw.funding_policies`, `raw.funding_result` | Versioned funding policy and retained computed report, including provenance/uncertainties in JSON. | [funding_workflow.py](../analytics/funding_workflow.py) |
| `raw.funding_allocations` | One modeled allocation portion of a wallet/token movement to a funding origin. One transfer can have several origin portions. | [funding workflow](../analytics/funding_workflow.py), [FIFO](../analytics/fifo.py) |
| `raw.acquisition_manifests`, `raw.acquisition_current` | Immutable campaign manifest versions and the currently bound version. Manifest scope and pending coverage are assertions audited against retained evidence. | [acquisition.py](../analytics/acquisition.py) |
| `raw.acquisition_composition` | One bound composition with membership and status per composition warehouse. | [composition](../analytics/composition.py) |
| `raw.public_client_state`, `raw.public_catalog_state` | Singleton reference snapshots for client IDs and catalog/token inputs. | [reference loader](../analytics/public_metrics.py) |
| `raw.public_client_map`, `raw.public_service_map`, `raw.public_valuations` | One mapping per client fingerprint, chain-scoped service ID or token respectively. | [resolution](ARCHITECTURE.md#how-do-we-name-each-end-of-a-payment) |
| `tempo.public_payment_facts` | One eligible non-self transfer with both mapping outcomes and nullable micro-USD. Contains private identifiers despite its name. | [facts](../analytics/models/public_payment_facts.sql) |
| `tempo.public_daily_client_metrics`, `tempo.public_daily_tool_metrics`, `tempo.public_daily_client_server_metrics` | UTC date and token by client, tool or pair. Three views of the same payments. Never add their totals together. | [model lineage](DATA_SCHEMA.md#sqlmesh-model-lineage) |
| `raw.calendar`, `raw.store`, `raw.attribution_state` | Observed/model dates and local store/build bookkeeping; not user, transaction or adoption records. | [schema.py](../analytics/schema.py), [snapshots.py](../analytics/snapshots.py), [attribution.py](../analytics/attribution.py) |
| `tempo.enriched_transfers` | One eligible transfer with effective service category and label provenance. Originating interface remains unknown. | [model](../analytics/models/enriched_transfers.sql) |
| `tempo.daily_metrics`, `tempo.rolling_7d` | Date/token/category aggregates; rolling counts recompute membership over the window, not a sum of daily distincts. | [daily](../analytics/models/daily_metrics.sql), [rolling](../analytics/models/rolling_7d.sql) |
| `tempo.payment_facts`, `tempo.daily_spend` | One classified transfer, then daily token/role/tool/evidence/confidence groups. Unknown role is not customer demand. | [facts](../analytics/models/payment_facts.sql), [daily spend](../analytics/models/daily_spend.sql) |
| `tempo.allocated_spend` | Funding allocation portions joined to payment role/tool evidence. Allocation amount is not an additional economic payment. | [model](../analytics/models/allocated_spend.sql) |

Canonical movement identity includes chain, transaction and canonical transfer-log index. Snapshot observation identity is separate. Facts preserve exact atomic units and token identity; USD valuation is not implied. Addresses are not people. Raw database constraints and declared model grains are listed in the generated reference; this meaning table does not claim additional enforced uniqueness.

The following are **logical application relationships**, not declared SQL foreign keys. Some rows are intentionally absent in synthetic/minimal stores, and evidence relationships also live inside validated JSON.

```mermaid
erDiagram
    SNAPSHOTS ||--o{ TRANSFER_OBSERVATIONS : observes
    MOVEMENTS ||--o{ TRANSFER_OBSERVATIONS : observed_in
    MOVEMENTS ||--o| TRANSFERS : eligible_subset
    TRANSFERS ||--o| PAYMENT_CONTEXT : has_context
    TRANSFERS ||--o{ PAYMENT_ASSERTIONS : has_assertions
    MOVEMENTS ||--o{ FUNDING_ALLOCATIONS : allocated_in_portions
    SERVICE_LABELS |o--o{ TRANSFERS : effective_service_and_validity_join
```

Funding allocations also cover wallet debits outside the eligible MPP transfer subset; the SQLMesh join to payment facts is a left join and preserves unknown role/tool values for unmatched movements. Funding FIFO is an accounting assumption. Keep confirmed/reported and inferred origins separate through allocation and aggregation. A source correction changes an assertion or reviewed interpretation; it must not silently replace a chain fact or double-count provider settlement and customer funding as demand.

## Non-SQL artifact contracts

Exact JSON fields remain in their validators/producers; copying them into this table would create a second schema to drift.

| Artifact | Contract source | Boundary |
| --- | --- | --- |
| Verified receipt snapshot | [Node normalizer](../lib/tempo.mjs), [ingest](../lib/ingest.mjs), [Python loader](../analytics/snapshots.py) | Retained chain evidence and coverage; not a public serving payload. |
| Campaign state/manifest and request ledger | [campaign](../lib/memo-campaign.mjs), [audited import](../analytics/acquisition.py) | Scope/attempt limits, retained work and observed coverage; complete selected work is not complete chain coverage. |
| Catalog snapshot/pointers | [catalog](../analytics/catalog.py) | Current declared realm identities, review/freshness; unknown/shared gateway remain explicit. |
| Full audited publication | [workflow](../analytics/workflow.py), [audits](../analytics/audits.py), [attribution audit](../analytics/attribution_audit.py) | May contain private evidence; never upload it as the public dashboard JSON. |
| Minimized local dashboard projection | [dashboard](../analytics/dashboard.py) | Evidence-aware local preview, with explicit live/private opt-in. |
| Public aggregate v1–v5 | [exporter](../analytics/public_site.py), [deployment guard](../deploy/cloudflare-static.mjs) | Only approved aggregate fields; v4 explicitly adds public chain/recipient address groups per service/window/day, excluding payer identities and private labels. V5 adds client, tool and edge aggregates under the [graph guard](../deploy/graph-contract.mjs). |
| Verified recovery object storage | [transport](../analytics/object_backups.py), [runbook](OBJECT_STORAGE.md) | Content-addressed warehouse bundle objects; full readback and pinned-manifest restore, no public serving or whole-pipeline claim. |
| Local recovery bundle | [recovery](../analytics/recovery.py), [runbook](RECOVERY.md) | Trusted hash/version-verified warehouse restore; excludes external campaign ledger/catalog and remote state backup. |

Adding a JSON field requires validator/fixture acceptance and review of its public/evidence meaning, even when no SQL column changes. The schema freshness check alone cannot establish that acceptance.

Public serving v3 adds precomputed cross-token USD-equivalent cells and minute/hour buckets. The [public release contract](PUBLIC_DEPLOYMENT.md#public-usage-contract-v3--2026-12-10) owns field meaning, valuation assumptions and unavailable states. These are JSON artifacts; no raw SQL table or SQLMesh grain changes.

Opt-in public serving v4 adds recipient-level aggregates for concentration and mapping priority. [Recipient contract](PUBLIC_DEPLOYMENT.md#public-recipient-contract-v4--2026-12-10) owns identity exposure, partition checks and nonadditive counts; it does not introduce a SQL grain or prove service ownership.

## App/tool identities and graph

`client_fingerprint` is a movement-level optional chain memo claim, not a user or verified frontend. `client_key` groups reviewed aliases or explicit unknown/missing; `client_registry_digest` pins interpretation. `service_key` is independently resolved from the server memo. App/tool edge grain is one pair per movement. Daily distincts and window distincts are separate computations. V5 graph USD, payments, transactions, payer addresses and concentration retain source coverage and inference distinctions; see [contract](CLIENT_SERVER_ANALYTICS.md).


The explicit [private app/tool view](CLIENT_SERVER_ANALYTICS.md#run-the-private-apptool-view) serves payer aggregates at chain/address grain for one selected app or tool, token set and UTC date range. Exact USD is an atomic string, valued/unvalued movements remain distinct, and distinct transactions are computed as identity unions in memory. The loopback response is separate from the public graph file and contains no underlying transaction identities.
