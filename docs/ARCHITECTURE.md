# System diagrams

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

Current local cross-stage coordination and consistent capture/restore: [Local pipeline ownership](LOCAL_PIPELINE.md). This extends the earlier local slice below; distributed authority and legacy migration remain outstanding.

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

Checkpoints and catalog snapshots have their own storage lifecycles. The local recovery bundle covers the analytical home, not the external campaign request ledger, catalog store or remote state. Follow [recovery](RECOVERY.md) and [the rollout plan](PIPELINE_ROLLOUT.md) before relying on a cloud backup. The deployed dashboard serves a frozen approved export; code changes and catalog refreshes do not update that export automatically.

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

The public release discards payment and payer identities, private assertions and private provenance references before upload. Opt-in v4 retains public chain/recipient addresses only in aggregate service window/day rows for concentration and mapping-priority drilldowns; default v3 still discards them. The implemented public catalog projection can add qualified service attribution with its own public evidence and coverage; this does not imply that projection has been deployed. The serving contract supports precomputed per-token and cross-token USD-equivalent cells, bounded intraday buckets and explicit sample coverage; no pipeline or warehouse runs in Cloudflare. See [public deployment](PUBLIC_DEPLOYMENT.md).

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

MotherDuck Lite is the selected v1 analytical backend. Its connection adapter and portable container definition are implemented, and image build/offline execution passed CI; remote connectivity remains unverified; see [runner runbook](RUNNER.md). [Backend decision](BACKEND_DECISION.md) defines its benchmark and portability gates. R2, an optional D1 serving database and a Worker API/orchestration runtime remain proposed surrounding components. The existing static-assets Worker is deployed; it has no analytical database or pipeline bindings. Production compute, scheduling, distributed locking and remote state/backup acceptance remain outstanding. Local warehouse backup/restore is implemented; R2 transport has an offline-tested adapter; real bucket acceptance and a verified whole-pipeline recovery path remain outstanding. Do not treat an object-store DuckDB file as a shared writable database. Full local publications include evidence; a separate approved public projection is required before publishing. See [Cloudflare readiness](CLOUDFLARE.md).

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

The daily runner is intended to stage catalog versions; it does not automatically publish them. The discovery checkpoint records requested and pending windows separately from the receipt publication. Shared gateways and unknown services remain explicit, current directory observations do not prove historical identities, and neither memo fingerprints nor public service names establish private workflow relationships.

## Campaign continuation and publication gate

```mermaid
flowchart LR
  C[Immutable UTC-day scope and budgets] --> B[Explicit bounded batch]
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
