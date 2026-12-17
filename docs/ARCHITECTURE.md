# System diagrams

**2026-12-17** Private movements → release-wide client classification → filtered graph aggregates → dashboard. Raw facts and gross History stay independent. [Reviewed identity rules](REVIEWED_IDENTITIES.md#taskmarket-and-release-wide-client-counts)

**December 17 UTC · [Cloud cohort watcher](CLOUD_COHORTS.md).** See the private cloud data flow. The local adapter remains available for isolated replay.

**December 16, 2026 · [Reviewed identities](REVIEWED_IDENTITIES.md).** Production registry flow below. The shared policy feeds both recent attribution paths. History retains gross measures only.

```mermaid
flowchart LR
  A[Approved literals and confidence] --> P[Combined registry]
  B[Base clients and catalog checks] --> P
  P --> W[Warehouse maps and SQLMesh]
  P --> E[Hourly Worker policy]
  E --> O[Overview]
```

**December 16, 2026 · [Automatic cohort restatement](PATH_ECONOMICS.md#revision-boundary).** Synthetic replay and [private production adapter](COHORT_ADAPTER.md). No public serving dependency.

```mermaid
flowchart LR
  W[Broad production build or review refresh] --> F
  W --> S[SQLMesh eligibility and broad coverage]
  S --> V
  T[Private review snapshot] --> A
  F[Frozen movements] --> I[Pre-join inventory]
  F --> P[Complete projection]
  A[Sourced assignments and version pins] --> P
  P --> V{Validate keys and inventory}
  I --> V
  V -->|invalid| E[Raise and keep prior state]
  V -->|same revision| C[Reuse validated result]
  V -->|changed| R[Reconcile dispositions and rebuild cohorts]
  R -->|unknown or gaps| B[Return blockers without metrics]
  R -->|complete| M[Replace in-memory metrics]
  M --> D[Private adapter status]
  B --> D
  E -->|adapter suppresses metrics| D
```

**December 16 UTC · [Historical partitions](HISTORY.md).** History covers audited broad hours. Overview retains recent attribution. The initial local replay reconciled 18 prior broad hours and a 969-receipt gap hour. Use the new bundled reader and the two guarded pointers. Earlier static instructions are superseded.

```mermaid
flowchart LR
  RPC[Free finalized RPC] --> Local[Bounded local archive]
  Local --> Raw[Hourly gzip snapshots]
  Raw --> SQL[SQLMesh model SQL in DuckDB]
  SQL --> Facts[Versioned daily Parquet]
  SQL --> Prior[Reviewed historical index]
  RPC --> Live[Cloud hourly verification]
  Live --> Month[Monthly hourly shards and daily totals]
  Prior --> Guard[Policy and cutover checks]
  Month --> Guard
  Guard --> UI[History by day with hourly drilldown]
```

**December 16 UTC · [Free RPC recovery](EDGE_USAGE.md).** After two throttles, separate hourly data boundaries from recovery attempts. Permit one closed hour per wake. Retry counters and effective delay are in private control stats. Tests cover provider cooldowns, request accounting and accurate publication while behind. Preserve the cursor and never race an active lease.

## Hourly cloud path

```mermaid
flowchart LR
  Cron[Hourly target and recovery wakes] --> Lock[R2 conditional writer lease]
  Lock --> RPC[Anonymous finalized Tempo RPC]
  RPC --> Raw[Private raw candidates and review logs]
  Raw --> Verify[Free receipt batches and anchor checks]
  Verify --> Evidence[Private verified evidence]
  Evidence --> Facts[Bounded hourly payment projection]
  Policy[Reviewed mapping versions] --> Facts
  Mesh[SQLMesh reference fixtures and frozen history] --> Parity[Parity tests before release]
  Parity --> Facts
  Facts --> Guard[Public field and conservation checks]
  Guard --> Pointer[Immutable aggregate and current pointer]
  Pointer --> Public[Read-only aggregate route]
```

[Operating limits and cutover](EDGE_USAGE.md). The historical reference path below remains available offline. The cloud schedule is independent of the laptop.

## Central production path

```mermaid
flowchart LR
  Discovery[Candidate logs] --> Raw[Raw windows and candidates]
  Verifier[Verified snapshots] --> Evidence[Raw receipts, blocks and movements]
  Raw --> Coverage[SQLMesh usage coverage]
  Evidence --> Coverage
  Raw --> Classify[SQLMesh broad movement exclusions]
  Evidence --> Classify
  Classify --> Facts[SQLMesh public payment facts]
  Registry[Approved mapping versions] --> Facts
  Facts --> Release[Reconciled aggregate v6]
  Coverage --> Release
  Release --> Guard[Privacy and browser acceptance]
  Guard --> Accepted[Immutable accepted bundle]
  Accepted --> Check{Hourly predecessor and freshness checks}
  Check -->|Pass| Hosted[Cloudflare static release]
  Check -->|Fail| Retain[Keep previous release]
  Hosted --> Verify[Hosted bytes and browser checks]
  Verify -->|Pass| Record[Archive receipt and advance hosted pointer]
  Verify -->|Defect| Rollback[Verify ownership and restore predecessor]
  Facts --> Review[Private mapping and token review by population]
```

See [production operation and rollback](PRODUCTION_USAGE.md). Earlier diagrams retain the separate coordinator history.

## What does the production dashboard count?

**One payment is one positive, non-self, ordinary MPP-v1 transfer in a verified, selected receipt.** A transaction can contain several payments. The dashboard measures gross settlement in this sample. It cannot estimate ecosystem adoption from this sample alone.

[Hosted data](https://tempo-mpp-observatory.msilb7.workers.dev/public-data.json) · [release evidence](PUBLIC_DEPLOYMENT.md) · [private backfill status](STATUS.md) · [record relationships](DATA_DICTIONARY.md) · [columns and SQL lineage](DATA_SCHEMA.md) · [maintenance](PIPELINE_MAINTENANCE.md)

### How should we broaden coverage?

[Reproduce the first hour and check the gap between verification and publication](BROAD_REPLAY.md). Dashed lines indicate planned work.

**Broad discovery is implemented as a separate campaign mode.** [Inspect the search scope](CAMPAIGN_INGESTION.md#check-search-scope-before-backfill) before relying on any historical job. See the [operator contract](CAMPAIGN_INGESTION.md#broad-mpp-discovery). The targeted path below describes the original sample. A missing or unfamiliar app or tool must never remove a payment. In targeted mode the upstream fingerprint filter misses entire transactions even though the warehouse [preserves unknown pairs](../analytics/tests/test_client_server.py) once acquired. Labels alone cannot recover those omissions.

```mermaid
flowchart TD
  Hour["Private hourly cursor from Dec 14 at 20:00 UTC"] --> Scope["Require broad selectors"]
  HistoryPlan["Nov 18 onward · one historical hour per eligible tick"] --> Scope
  Scope --> Scan
  Scan["Bounded memo log search across token emitters"] --> Save["Preserve candidate evidence and observed gaps"]
  Save --> PendingBroad["Preserve unverified candidates for later work"]
  PendingBroad --> Batch["Free RPC batches · latest hours first"]
  Archive["Retained targeted manifests · no new discovery"] --> Batch
  Batch --> Replay["Replay receipt, block and discovery evidence"]
  Replay --> Supplement["Private journal feeds central raw receipts"]
  Supplement --> Check["Offline receipt reconciliation"]
  Verify --> Prefix["Original manifest and warehouse prefix"]
  Prefix --> Check
  Check --> Projection["Central SQLMesh projection and provisional release"]
  Batch -->|Provider congestion| Cooldown["Save cooldown and reduce request rate"]
  Cooldown -->|Resume when eligible| Batch
  Batch --> Retry["Retry failures singly · keep quarantine pending"]
  Save --> Versions["Review unknown versions outside v1 totals"]
  Save --> Verify["Check native token identity, receipt and movement"]
  Verify -->|Unsupported or inconsistent| Hold["Review unsupported emitters or stop on inconsistent evidence"]
  Verify -->|Valid positive non-self MPP v1| Count["Count once regardless of app, tool or token label"]
  Count --> Asset["Group by chain and token address"]
  Asset --> Raw["Unknown metadata · counts and raw atomic units"]
  Asset --> Units["Verified decimals · display token units"]
  Units --> Value["Reviewed valuation only · show coverage"]
  Count --> Labels["Resolve each side independently, retaining unknowns"]
```

The broad token policy keeps original evidence so downstream filters can change without a new scan of retained records. Unsupported emitters stay visible in coverage outside verified totals. A valid payment can still be spam. Suspected spam stays included by default. Unknown MPP versions sharing the tag and event are retained for review and excluded from v1 metrics. Show unfiltered counts separately from any optional noise filter. Never combine unlike raw amounts. [Acceptance work](compounding/2026-12-14-1450.md) covers provider limits, malformed data and historical comparability.

**Release policy confirmed December 14.** Audited partial days may appear as **Provisional** with observed coverage. Keep them out of like-for-like growth by default. Approved mappings restate historical labels while retaining the original release for comparison. These are release requirements. The current UI says Partial and the existing private index does not promote new days by itself.

### How the earlier targeted comparison was built

```mermaid
flowchart TD
  Backfill["Earlier targeted campaign"] --> Plan
  Plan["Pinned chain, tokens, fingerprints and UTC block ranges"] --> Budget["Reserve requests before dispatch"]
  Budget --> Logs["Query bounded TransferWithMemo logs"]
  Logs --> Candidates["Server OR client match → distinct candidate transactions"]
  Candidates --> Pending["Unverified candidates stay pending"]
  Candidates --> Verify["Verify selected receipts against finalized blocks and discovered logs"]
  Verify --> Evidence["Retain snapshots and immutable campaign manifests"]
  Evidence --> History["Private SQLite history across batches"]
  History --> Advance["Hourly path commits coverage and advances cursor"]
  Evidence --> Replay["Replay explicitly selected manifests into isolated DuckDB"]
  Replay --> Movement["Deduplicate canonical movements"]
  Movement --> Excluded["Retain exclusions with reasons"]
  Movement --> Eligible["Positive ordinary MPP v1 transfers"]
  Eligible --> Usage["Exclude self transfers for public Usage"]
  Maps["Pinned labels and token assumptions"] --> Usage
  Usage --> Audit["SQLMesh facts and marts, source and total checks"]
  Audit --> Publication["Immutable private publication"]
  Publication --> Export["Recompute window aggregates and strip private fields"]
  Export --> Gate["Validate partitions, allowlist and reviewed release"]
  Gate --> Site["Cloudflare static assets and public-data.json"]
```

**What runs automatically?** The [hourly runner](../analytics/hourly_cursor.py) processes one closed UTC hour per invocation. From [December 14 at 20:00 UTC](PRODUCTION_REFRESH.md#hourly-discovery-scope-change) the local runner is configured for broad discovery. The earlier template targeted Tempo mainnet (4217), reviewed addresses for pathUSD, USDC.e, USDT0, MACH and OUSD, and the fingerprint of `mercator.sh` on either side. That earlier scope yields a targeted sample. A match cannot establish Mercator involvement. Older campaigns have their own pinned scopes. The first [observed trigger](EVIDENCE.md#usage-map-verification--2026-12-14) advanced one hour. Failures retry the same hour against existing counters. A successful hour can still have pending candidates. Separate catch-up work must close those gaps.

**Two paths leave the manifest.** The [history index](../analytics/usage_history.py) preserves overlapping evidence and provenance. The [composition path](../analytics/composition.py) reads pinned manifests directly. Appending history does not rebuild SQLMesh or advance the hosted site. A failed import or rejected export leaves the prior release visible. The older REST and explicit-hash paths below are separate acquisition options.

| Question | Rule and where to check it |
| --- | --- |
| Which activity can we find? | [Discovery](../lib/memo-discover.mjs) scans selected block windows for approved token addresses. Either memo fingerprint can select a transaction. Unqueried windows, unmatched transactions and providers' omissions can hide activity. This selection favors configured identities. |
| What survives verification? | [Receipt normalization](../lib/tempo.mjs) pairs an adjacent matching Transfer and TransferWithMemo once. The Transfer log index distinguishes repeated equal payments within a chain and transaction. [Import](../analytics/snapshots.py) rejects conflicting overlap and retains all decoded in-scope movements. Mints, burns, zero amounts and other memo types stay outside eligible transfers. |
| Does every payment have to match the search? | No. A matching movement can bring another independently tagged movement into the same receipt. Each retains its own labels. An untagged sibling inherits neither label and contributes no Usage. [Cardinality test](../test/payment-cardinality.test.mjs). |
| How do totals reach charts? | [Public facts](../analytics/models/public_payment_facts.sql) join transfer context, exclude self transfers and attach maps. [Export](../analytics/public_site.py) derives exact window totals from audited evidence. Sum atomic units within token. Nominal USD uses reviewed assumptions and reports unvalued activity. Never add distinct payers or transactions across days, tokens or edges. Unsupported custom-range distincts remain unavailable. |
| What can leave the warehouse? | The [graph guard](../deploy/graph-contract.mjs) checks the app/tool graph. Public recipient aggregates are allowed. Payer sets, transaction rows, raw fingerprints, private assertions and job links stay private. The site reads a static release, with no warehouse connection. |

### How do we name each end of a payment?

```mermaid
flowchart LR
  M["One movement's v1 memo"] --> C["Optional client fingerprint"]
  M --> S["Server fingerprint"]
  R["Reviewed client IDs"] --> C
  D["Approved catalog realms and hostnames"] --> S
  C --> A["Apps and clients · resolved / missing / unknown"]
  S --> T["Tools and services · resolved / shared gateway / unknown"]
  A --> E["One app–tool pair per payment"]
  T --> E
  E --> G["Group by UTC day, token, app and tool"]
```

Both sides compare the first ten bytes of Keccak-256 over exact UTF-8 strings. The chain establishes the memo bytes. Names are **model inferences** with unverified historical validity.

- [Client resolver](../analytics/client_registry.py) distinguishes absent or zero from present but unmatched. The [registry](../data/client-registry.json) maps `mercator.sh` to Mercator. That label cannot identify the originating UI, wallet, person or SDK. Duplicate registry fingerprints fail validation.
- [Server resolver](../analytics/catalog.py) uses declared realms and accepted service URL hostnames. No active match stays unknown. One unique active service resolves. Multiple services with at least one active match stay shared, including ambiguous collisions. A recipient address alone cannot identify a tool.
- [Public maps](../analytics/public_metrics.py) pin reference versions. Review mapping changes, restate affected history and audit before a separate release. [Private role and funding assertions](SPEND_ATTRIBUTION.md) have their own evidence and supersession rules. Neither a public label nor a funding allocation establishes customer spend or provider revenue.

### How much is missing?

The [five-day release](PUBLIC_DEPLOYMENT.md#five-day-composition-release--2026-12-11) illustrates three different denominators. The December 14 readback matched that release. These figures describe November 18–22, 2026 UTC only. USDC.e is the only observed token in that public file. The All tokens USD row values it at a nominal $1 peg. The export gives campaign fingerprint counts, while exact search inputs stay in the private manifests.

| Measure | Observed | What the remainder means |
| --- | ---: | --- |
| Campaign windows queried | 41 / 85 | 44 windows unqueried. Windows need not contain equal traffic. |
| Candidate receipts verified | 3,400 / 17,472 | 14,072 pending among discovered candidates. The undiscovered count is unknown. |
| Payments with a named tool | 483 / 3,400 | 2,917 unknown in this release. The equal receipt and payment counts are incidental. |

Gaps are unobserved. Verification relies on RPC consistency, and cannot prove completeness. Missing or custom memos can hide real MPP use. Settlement cannot establish requests, successful delivery, private routing, refunds versus purchases, unique humans, net revenue or market value. Voluntarily published workflows would describe a separately biased subset. See [decoding limits](DECODING_CONFIDENCE.md) and [measurement rules](METRICS.md).

Proposed unattended daily execution and its deployment gates: [Production refresh diagram](PRODUCTION_REFRESH.md#target-behavior). The diagram below remains the implemented offline composition.

## Offline campaign composition

```mermaid
flowchart LR
    A[Campaign A: pinned immutable manifest] --> U[Offline evidence union and conflict audit]
    B[Campaign B: pinned immutable manifest] --> U
    U --> D[Fresh writer-locked DuckDB: canonical deduplication]
    D --> S[SQLMesh restatement and exact distinct unions]
    S --> V[Conservation and source-equality audits]
    V --> P[Minimized public export]
    A --> C[Per-campaign and deduplicated per-day coverage]
    B --> C
    C --> P
    P --> R[Reviewed Cloudflare static release]
```

Composition never changes campaign budgets or acquires evidence. [Operational contract](LOCAL_PIPELINE.md#offline-multi-campaign-projection) defines replay and immutable membership.

Current local cross-stage coordination and consistent capture/restore: [Local pipeline ownership](LOCAL_PIPELINE.md). This extends the earlier local slice below; distributed authority and cloud migration remain outstanding.

This is the shared pipeline map. These diagrams describe the implemented local pipeline and separate public static release unless explicitly marked proposed. [Start here](START_HERE.md) provides runnable commands; [technical design](TECHNICAL_DESIGN.md) owns detailed contracts.

Use the [data dictionary and logical ERD](DATA_DICTIONARY.md) to understand record grains and storage ownership, and the [generated schema and SQLMesh lineage](DATA_SCHEMA.md) for exact columns, constraints and SQL dependencies. The [maintenance contract](PIPELINE_MAINTENANCE.md) requires same-PR updates and CI freshness checks. [Current state](STATUS.md) and [deployment evidence](PUBLIC_DEPLOYMENT.md) distinguish implemented code from verified runtime state.

## Where data lives today

```mermaid
flowchart LR
    Sources[Selected public sources] --> Acquisition[Local bounded acquisition]
    Acquisition --> Checkpoints[Local SQLite or campaign JSON checkpoints]
    Acquisition --> Evidence[Ignored local immutable snapshots]
    Evidence --> Warehouse[Local DuckDB raw tables]
    Warehouse --> Models[Local SQLMesh models and state]
    Models --> Audits[Replay and publication audits]
    Audits --> Publications[Local immutable publications]
    Publications --> Export[Reviewed aggregates with opt-in public recipient totals]
    Export --> Cloudflare[Deployed Cloudflare static dashboard]
    Warehouse --> Recovery[Implemented local recovery bundle]
    Publications --> Recovery
```

Checkpoints and catalog snapshots have their own storage lifecycles. The local recovery bundle covers the analytical home, not the external campaign request ledger, catalog store or remote state. Follow [recovery](RECOVERY.md) and [the rollout plan](PIPELINE_ROLLOUT.md) before relying on a cloud backup. The hourly release task checks the accepted export and predecessor before changing the static dashboard.

## Acquisition, modeling and serving boundary

The explicit [private app/tool view](CLIENT_SERVER_ANALYTICS.md#run-the-private-apptool-view) reads the same audited chain population and resolves the same memo groups in memory. Its loopback-only payer query returns per-address aggregates for one row and selection. The public bundle continues to serve recipient aggregates and payer concentration summaries.

```mermaid
flowchart TD
    REST[Anonymous Tempo REST] --> DISC[Bounded candidate discovery]
    SELECT[Explicit transaction and token selection] --> INGEST[Node receipt ingestion]
    DISC --> INGEST
    RPC[Free Tempo RPC] --> INGEST
    INGEST --> SNAP[Verified JSON snapshot in ignored local storage]
    FIX[Synthetic offline RPC fixtures] --> INGEST
    SNAP --> REPLAY[Offline Node consistency replay]
    REPLAY --> LOAD[Python snapshot loader and deduplication]
    LOAD --> RAW[DuckDB canonical facts and provenance]
    LABEL[CLI sourced temporal label assertions] --> QUEUE[Durable pending work]
    LOAD --> QUEUE
    LABEL --> RAW
    RAW --> MESH[SQLMesh model graph]
    QUEUE --> MESH
    MESH --> AUDIT[Evidence-to-fact, identity and metric audits]
    AUDIT --> PUB[Immutable publication and atomic latest.json]
    PUB --> PROJECTION[Minimal dashboard projection]
    DEMO[data/dashboard-demo.json audited synthetic fixture] --> PREVIEW[Loopback-only frozen preview]
    SCENARIO[Invented eight-week UI scenario] --> PREVIEW
    PROJECTION --> PREVIEW
    PUB --> EXPORT[Explicit public aggregates with opt-in recipient totals]
    REGISTRY[Reviewed token USD assumptions] --> EXPORT
    CATALOG[Approved public catalog] --> EXPORT
    EXPORT --> REVIEW[Privacy and exact-total release checks]
    REVIEW --> STATIC[Cloudflare static assets]
    STATIC --> PUBLIC[Ungated frozen aggregate dashboard]
    PREVIEW --> UI[Evidence-aware browser filters and charts]
```

The public release discards payment and payer identities, private assertions and private provenance references before upload. Opt-in v4 and v5 retain public chain/recipient addresses only in aggregate service window/day rows for concentration and mapping-priority drilldowns; default v3 still discards them. The v5 graph retained in v6 adds app, tool and pair aggregates with public attribution evidence. The serving contract supports precomputed per-token and cross-token USD-equivalent cells, bounded intraday buckets and explicit sample coverage; no pipeline or warehouse runs in Cloudflare. See [public deployment](PUBLIC_DEPLOYMENT.md).

The private browser receives a minimized projection through the local preview, with an explicit private opt-in for live data. Full publications and raw evidence are not served. Node checks as-acquired finality and receipt/block consistency. Replay checks that saved derived data agrees with saved evidence; neither step supplies cryptographic proofs or complete-chain coverage. A separate warehouse per source mode prevents live/synthetic mixing.

The [durable acquisition coordinator](INGESTION.md) now checkpoints discovery windows and receipt batches in SQLite, then invokes this same snapshot/SQLMesh boundary. Its ledger includes empty and unfinished windows; publication provenance includes imported windows only.

## Logical storage relationships

```mermaid
flowchart LR
    S[Snapshot manifests and immutable JSON] --> O[Observation links]
    O --> M[Canonical movements]
    S --> R[Receipt and block evidence]
    M --> X[Excluded movements retained with reasons]
    M --> T[Eligible positive ordinary MPP-v1 transfers]
    T --> E[Enriched transfers]
    L[Sourced service labels with validity intervals] --> E
    E --> D[Daily metrics by token and category]
    E --> W[Rolling seven-day metrics]
    C[Observed-date calendar] --> W
    D --> P[Validated publication]
    W --> P
```

Canonical identity is `(chain_id, transaction_hash, canonical_transfer_log_index)`. Two event representations of the same transfer merge during normalization; separate equal payments retain separate identities. Multiple observations link to one canonical fact. Conflicting evidence rejects import rather than replacing history silently.

The current service-label table is narrow. Generic temporal attributes, relationships, mapping conflicts and corrections are future work in [the platform plan](DATA_PLATFORM.md). A server fingerprint is not a resolved operator. Client presence, client identity/role and originating interface are separate questions; the current models keep interface unknown.

## Historical label update and recovery

```mermaid
sequenceDiagram
    actor Caller
    participant CLI as Python workflow
    participant DB as DuckDB
    participant Mesh as SQLMesh
    participant Files as Publications
    Caller->>CLI: add-label with source and validity interval
    CLI->>CLI: Acquire writer lock and validate assertion
    CLI->>DB: Commit label and pending change together
    CLI->>DB: Find affected activity dates
    CLI->>Mesh: Explicit restatement of enriched transfers
    Mesh->>DB: Rebuild affected daily data and full rolling model
    CLI->>DB: Audit identities, counts and token totals
    alt Build and audits succeed
        CLI->>Files: Write immutable artifact and replace latest atomically
        CLI->>DB: Acknowledge pending work
    else Build, audit or publication fails
        CLI-->>Caller: Error; pending work retained
        Note over DB,Files: Previous publication remains the serving version
        Caller->>CLI: resume
        CLI->>Mesh: Retry pending restatement
    end
```

SQLMesh does not poll external labels for this workflow. The wrapper owns source-change detection and publication. Rolling is a FULL model so a change also reaches subsequent windows. Snapshot imports conservatively restate the full bounded observed span. One local writer is serialized with `fcntl`; no distributed lock or cross-model atomic database swap is claimed. A crash after publication but before acknowledgment is safe to retry.

## Verified recovery object transport — offline implementation

```mermaid
flowchart LR
    Home[Local warehouse under writer lock] --> Bundle[Validated bounded recovery bundle]
    Bundle --> Plan[Offline object and request plan]
    Plan --> Upload[Explicit upload with finite request budget]
    Upload --> Check[Full object length and hash readback]
    Check --> Manifest[Manifest published last]
    Manifest --> Fetch[Download to fresh local staging]
    Fetch --> Verify[Complete bundle integrity and dependency checks]
    Verify --> Restore[Fresh warehouse restore then audited resume]
    Upload -. remote acceptance pending .-> R2[Non-public R2 bucket - not provisioned]
```

[Object storage](OBJECT_STORAGE.md) owns the contract and setup gates. Synthetic tests exercise the object boundary without cloud calls; a merged adapter is not a completed cloud backup. External campaign ledgers/checkpoints and catalog stores remain outside this warehouse bundle. There is no automated retention/deletion, cloud schedule or distributed writer lock.

## Proposed cloud deployment — not implemented

Follow the staged [pipeline rollout and learning walkthrough](PIPELINE_ROLLOUT.md). The existing public site is deployed; the cloud analytical path below remains proposed.

```mermaid
flowchart LR
    SRC[Public sources] -.-> JOB[Scheduled Python and Node compute]
    JOB -.-> OBJ[R2 evidence and versioned artifacts]
    JOB -.-> MODEL[Portable SQLMesh Linux container]
    MODEL -.-> MD[MotherDuck Lite - selected v1 backend]
    MODEL -.-> STATE[Dedicated PostgreSQL SQLMesh state - proposed]
    MD -.-> GATE
    MODEL -.-> GATE[Audits and approved public projection]
    GATE -.-> SERVE[Aggregate serving storage]
    SERVE -.-> API[Worker API or static serving]
    API -.-> DASH[Dashboard]
```

MotherDuck Lite is the selected v1 analytical backend. Its connection adapter and portable container definition are implemented, and image build/offline execution passed CI; remote connectivity remains unverified; see [runner runbook](RUNNER.md). [Backend decision](BACKEND_DECISION.md) defines its benchmark and portability gates. R2, an optional D1 serving database and a Worker API/orchestration runtime remain proposed surrounding components. The existing static-assets Worker is deployed; it has no analytical database or pipeline bindings. Cloud compute, remote scheduling, distributed locking and remote state recovery remain outstanding. Local warehouse backup/restore is implemented; R2 transport has an offline-tested adapter; real bucket acceptance and a verified whole-pipeline recovery path remain outstanding. Do not treat an object-store DuckDB file as a shared writable database. Full local publications include evidence; a separate approved public projection is required before publishing. See [Cloudflare readiness](CLOUDFLARE.md).

## Implemented portable execution boundary

```mermaid
flowchart LR
    CLI[Workflow / snapshot loader / benchmark] --> Adapter[Backend configuration + home binding]
    Adapter --> Local[Local DuckDB: default, tested]
    Adapter -. explicit opt-in .-> MD[MotherDuck: real connection unverified]
    CLI --> Mesh[SQLMesh: shared DuckDB SQL]
    Mesh --> State[Local state or optional PostgreSQL configuration]
    Mesh --> Audit[Independent publication audits]
    Audit --> Files[Versioned JSON + last-good pointer]
    Image[Portable Python + Node image definition] -. packages .-> CLI
```

Dotted remote paths require acceptance before deployment. A home binding prevents accidentally switching targets; it is not a cloud lock. Local files, acquisition checkpoints and publication artifacts still need durable storage. No remote or paid execution is enabled by default.

## Integrated local spend and funding

```mermaid
flowchart LR
    Snap[Verified snapshots] --> Raw[Canonical movements and MPP facts]
    Role[Versioned role and tool assertions] --> PF[SQLMesh payment facts]
    Raw --> PF
    PF --> Daily[SQLMesh daily spend]
    Policy[Versioned wallet policy and token registry] --> Flow[Shared wallet-flow report]
    Snap --> Flow
    Flow --> FIFO[Per-wallet token FIFO with explicit history assumptions]
    FIFO --> Alloc[Typed allocations]
    Alloc --> Joined[SQLMesh allocated spend]
    PF --> Joined
    Daily --> Audit[Independent audits and source replay]
    Joined --> Audit
    Audit --> Pub[Private validated JSON]
```

All source changes pass through durable pending/retry state before replacing the publication. Reported and inferred funding are separate dimensions; FIFO itself is model-inferred. The minimized spend/funding projection feeds the local browser; public deployment of these funding details is not implemented. See [runbook and limitations](SPEND_ATTRIBUTION.md).

## Public service attribution and refresh

```mermaid
flowchart LR
  C[Public MPP catalog] --> R[Bounded anonymous refresh]
  R --> S[Immutable local source and candidate]
  S --> D[Semantic diff and review]
  D --> A[Approved catalog version]
  L[Finalized memo log windows] --> V[Existing receipt verifier]
  V --> W[SQLMesh audited publication]
  W --> P[Chain-only public aggregate projection]
  A --> P
  P --> G[Partition and privacy release gates]
  G --> U[BI services and attribution coverage]
```

The local refresh stages catalog changes for review. Only equivalent directory observations renew automatically. The discovery checkpoint records requested and pending windows separately from the receipt publication. Shared gateways and unknown services remain explicit, current directory observations do not prove historical identities, and neither memo fingerprints nor public service names establish private workflow relationships.

## Campaign continuation and publication gate

```mermaid
flowchart LR
  C[Pinned daily or hourly scope and budgets] --> B[Explicit bounded batch]
  B --> L[Fsynced request ledger]
  B --> V[Existing log and receipt verifier]
  V --> M[Immutable coverage manifest and snapshots]
  M --> S[Stage manifest then facts]
  S --> A[Exact receipt and movement audit]
  A --> Q[SQLMesh build and publication]
  Q --> P[Public per-day coverage and service aggregates]
  B --> R[Next batch with retained counters]
  R --> B
```

A failed/partial import does not replace the last good publication. Per-day candidate counts remain RPC observations and known pending work; completing the selected scan does not prove chain completeness. Public unknown service identities and incomplete-day coverage remain visible.

The [read-only acquisition recovery assessment](RECOVERY.md#read-only-acquisition-recovery-assessment) checks campaign/catalog dependencies and emits a blocked report. Its documented dataflow is observational only; it adds no runtime writer, restore authority or cloud resource.

## Local acquisition ownership and budget guard

The opt-in [campaign authority dataflow](CAMPAIGN_AUTHORITY.md) places a separate fsynced budget record and exclusive owner check before each RPC, then guards campaign artifact writes. Keep this authority outside campaign backup/restore lifecycles. Its local generation is not a distributed fencing token; the diagram does not imply protection of SQLMesh, catalog or remote publication. Both-store rollback and cloud scheduling remain blocked production gates.

## App/tool analytics extension

```mermaid
flowchart LR
  Registry[Reviewed public client registry] --> Pin[raw.public_client_state]
  Receipts[Canonical tagged movements] --> Facts[tempo.public_payment_facts]
  Pin --> Facts
  Catalog[Approved public service catalog] --> Facts
  Facts --> Clients[Daily app metrics]
  Facts --> Tools[Daily tool metrics]
  Facts --> Edges[Daily app-tool metrics]
  Facts --> Publication[Audited immutable publication and pinned registry]
  Publication --> Export[v5 exact-window aggregate export]
  Export --> Guard[Independent schema and conservation guard]
  Guard --> UI[Apps / tools / connections / flow]
```

This is the implemented local/static path; deployment acceptance is recorded in STATUS/EVIDENCE. Aggregate export consumes canonical chain evidence and the pinned registry, reconstructs window unions before publication, and reconciles with service totals. It never publishes payer sets or sums daily distincts. See [app/tool contract](CLIENT_SERVER_ANALYTICS.md#implemented-contract-and-deliberate-limits).
