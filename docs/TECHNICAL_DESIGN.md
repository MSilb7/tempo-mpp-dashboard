# Technical design

**December 18 UTC** The AIsa caveat is static text shared by Overview and History. Methodology scopes the finding to a December 2026 sample. No wallet data, funding classifications or changes to aggregation are required.

**2026-12-17** Both projectors classify client IDs before filters, using the entire release and a versioned rule in the pinned registry. [Reviewed identity rules](REVIEWED_IDENTITIES.md#taskmarket-and-release-wide-client-counts)

**December 17 UTC · [Cloud cohort watcher](CLOUD_COHORTS.md).** The scheduled consumer validates the live History index and replays only reviewed hours from retained receipts. No new discovery, schema changes or serving route.

**December 16, 2026 · [Reviewed identities](REVIEWED_IDENTITIES.md).** Pin both role maps in raw.public_client_state and the graph digest. The History digest retains its original base client registry because History has no labels.

**December 16, 2026 · [Private cohort adapter](COHORT_ADAPTER.md).** The production build joins broad movements to separately reviewed roles and account paths under the writer lock, verifies eligibility against SQLMesh and replaces a private status file. Review-only refresh supports foreground polling. No change to public accounting.

**December 16 · Payment lineage.** The shared dashboard notice and methodology example describe gross transfer accounting. No data joins, exclusions or inferred workflow counts are introduced.

**December 16 UTC · [History and recovery](HISTORY.md).** The initial hosted History release for #83 passed daily versus hourly reconciliation for 32 audited hours. Data remains provisional. Keep the local backlog separate from live scheduling. Use the capacity check before local index promotions. Recovery may reuse a neighboring block boundary only after verifying both sides. A failed local range stays pending.

**December 16 UTC · [Historical partitions](HISTORY.md).** History covers audited broad hours. Overview retains recent attribution. The initial local replay reconciled 18 prior broad hours and a 969-receipt gap hour. Use the new bundled reader and the two guarded pointers. Earlier static instructions are superseded.

**December 16 UTC · [Free RPC recovery](EDGE_USAGE.md).** After two throttles, separate hourly data boundaries from recovery attempts. Permit one closed hour per wake. Retry counters and effective delay are in private control stats. Tests cover provider cooldowns, request accounting and accurate publication while behind. Preserve the cursor and never race an active lease.

**December 15 cloud cutover.** [Hourly Worker operations](EDGE_USAGE.md) supersedes the earlier device schedules. Local discovery, verification, history, refresh and publication remain paused. Keep free RPC, all-native discovery and the SQLMesh parity gate. The private schedule and public promotion have separate acceptance checks. Inspect control.json and the actual hosted UTC range for current status.

[Hourly operations](PRODUCTION_USAGE.md) uses pinned local runners and separate discovery, verification, SQLMesh acceptance and guarded static publication. A review digest binds mapping revisions and exact movement identity to aggregate groups across all broad history.

[Production Usage](PRODUCTION_USAGE.md) binds replayed candidates and receipts in the central DuckDB warehouse. SQLMesh applies transfer, memo, amount and self-payment rules before attribution. The broad aggregate exporter verifies raw evidence against model output. Only the versioned minimized release can cross the public boundary.

The [read-only broad reconciliation](BROAD_REPLAY.md) compares the original warehouse publication with independently replayed supplemental receipts over explicit contiguous UTC hours. It never changes the source manifest or a serving file. See the proposed separate projection and promotion gates there.

## Historical overlap replay · December 15, 2026

The first historical shard used a private, single-hour adaptation of the verifier with independent snapshot references and index, sharing the free budget, pause, pacing and writer lock. Replay the original raw receipts with broad token selection and require exact candidate evidence before reusing a hash. Preserve original source digests. The historical supplement has no warehouse or serving side effects.

The [private verifier](FREE_VERIFICATION.md) supplements hourly manifests by digest with replayable snapshots. A rolling budget reserves the worst case before batched requests. [Adaptive pacing](FREE_VERIFICATION.md#adaptive-rate-control) persists provider cooldowns separately from per-hash failures. Match JSON-RPC IDs independently of response order. Validate receipts, membership, finality, canonical blocks, original log evidence, UTC placement and both acquisition anchors. Preserve the original coordinator state and serving boundary.

[Search scope](CAMPAIGN_INGESTION.md#check-search-scope-before-backfill) is derived from validated campaign selectors. The CLI flag asserts expected breadth before acquisition. The label is redundant evidence, outside the campaign identity hash. Older records remain readable and declared mismatches fail closed.

[Broad acquisition](CAMPAIGN_INGESTION.md#broad-mpp-discovery) uses paired explicit selectors, receipt-local token discovery and canonical offline replay. It separates a private metadata/version report from payment facts. Unknown version observations cannot assign labels, valuation or payment eligibility. Targeted campaigns retain their previous hashes and selection contract.

The [Usage map](ARCHITECTURE.md) follows acquisition through the hosted v5 graph. The [backfill ERD](DATA_DICTIONARY.md#backfill-records-and-keys) distinguishes attempt accounting from evidence provenance. Production writers and the offline schema renderer share the SQLite initializers. The history index is independent of manifest composition.

## Activity breakdowns

The shared display clock also formats the broad snapshot headline. Explicit UTC dates still select precomputed periods. The browser uses existing identity statuses for explanations without changing registry data.

The public chart uses filtered daily graph rows for calendar comparisons and existing service breakdowns for minutes and hours. The graph has no intraday app dimension. Distinct counts stay in Total. Rank the ten largest resolved groups across the selection by the chosen measure, keeping separate unmatched, missing and shared groups. Fold the remaining resolved tail into Other using integer arithmetic. Break lines at missing observations. Dense views above 500 observed buckets use lines.

### Proposed mapping updates

Today the [rebuild](PRODUCTION_USAGE.md#restatement-and-rollback) reuses receipts and restates the models. To reduce that work, retain private time, token, client fingerprint and server fingerprint aggregates for movement counts and atomic amounts. Apply versioned mappings at publication, split intervals at effective boundaries and regroup aliases before ranking. Retain event-level membership for exact distinct counts and concentration. Never infer an absent client from a recipient. Test a sourced remap against a full rebuild for identical bucket totals, changed attribution only where expected, deduplicated distincts, idempotent replay and rollback. This proposal changes no current warehouse or public fields.

## Dashboard address drilldowns

The shared graph renders existing public recipient aggregates at service, token and date grain. The explicit loopback app/tool server holds audited chain facts in memory and returns payer aggregates for one validated row selection. The downloadable public graph and deployment allowlist remain unchanged.

## Address drilldown preview

The synthetic design preview keeps public recipient and private payer inputs in separate HTML files with presentation assets shared. Production app-filtered recipient rankings and private payer projection require separate serving work.

## Offline daily planner

`analytics.daily_plan` now produces deterministic UTC daily plans with separate fresh/reconciliation/backlog caps, oldest-first bounded backlog and a stable run ID plus content digest. Four synthetic tests cover UTC/year/leap boundaries, retry identity and invalid limits. It never dispatches or grants budget authority. Persistent run receipts, runtime enforcement and cloud activation remain outstanding; MotherDuck account setup is pending.

## Production refresh design

[Daily production refresh](PRODUCTION_REFRESH.md) owns the proposed scheduler-to-publication contract, incremental history/export scaling, durable fencing/state and rollout acceptance. Existing local coordination is not cloud-safe ownership; remote activation remains gated.

## Multi-campaign publication

Offline composition pins up to eight same-chain campaign manifests into a fresh writer-locked warehouse. Membership is immutable and repeatable. Acquisition audits compare the warehouse to the full canonical evidence union before SQLMesh publication. Public coverage schema 2 retains child provenance and distinct receipt unions while window counts remain campaign work units. See LOCAL_PIPELINE.md and the generated DATA_SCHEMA.md.

## Table change subtitles

App, tool and connection tables use one metric-cell renderer for the primary value and change subtitle. USD equivalent, payments and transactions show relative change. Shares show percentage-point change. The configured horizon and coverage gates govern both.

## Chart hover dismissal

Activity bars, stacked bars and flow marks dismiss pointer-triggered inspection when it leaves both the active mark and tooltip. Desktop clicks stay transient. Keyboard and touch keep their explicit inspection behavior.

## Population shares and flow inspection

Shares use exact integer ratios before display rounding. Search, sorting and pagination never change denominators; token/date/app/tool filters do. Comparison denominators are recomputed independently for current/prior windows; zero denominators and incomplete coverage remain unavailable, and USD share changes require fully valued populations. Sankey folding preserves USD, payment and unvalued counts under the same selected-metric top-ten mapping, so node and edge tooltips conserve both metrics.

## Cursor inspection and chart sizing

Stacked charts redraw SVG coordinates to observed container width and bounded viewport height; ResizeObserver is disconnected on render cleanup. Pointer coordinates feed the shared tooltip positioner, with keyboard fallback and edge flipping. Axes inherit muted 11px site typography.

## Public data download

The public dashboard footer links directly to the existing static `/public-data.json` asset after the snapshot loads. Methodology describes the file using the loaded snapshot metadata and optional data sections. The snapshot and export contract are unchanged.

## Legacy campaign migration

Legacy migration takes warehouse/catalog and campaign directory locks, pins checkpoint/ledger digests, checks the warehouse manifest, validates counters, and binds the original authority identity before permitting the new supervisor. Partial migration fails closed. See LOCAL_PIPELINE.md.

## Compact chart inspection

Shared positionTooltip anchors inspection at the cursor with viewport-edge flipping and a keyboard mark fallback. Basic chart listeners are aborted on redraw; stacked and basic cards use expandable exact values and compact totals. No metric or publication schema changes.

## Local pipeline owner and recovery

`analytics.pipeline` holds an inherited OS lock across guarded Node acquisition, SQLMesh import and last-good publication. Bound entry points check the owner capability; recovery keeps the independent budget/coordinator outside bundles, checks operation generation and budget before relocation, and preserves catalog timestamps and warehouse bindings. [Contract and diagram](LOCAL_PIPELINE.md). No distributed lease or remote fencing is implemented.

## Stacked-chart interaction

The shared client-server mix chart creates one focusable hit area per date and a DOM tooltip with exact BigInt sorting. Render-scoped abort signals clean up outside-click/viewport listeners on filter redraw. This presentation-only change uses the same folded series and color mapping; no model, export or acquisition change.

## App/tool data path

Pinned client registry → movement facts → SQLMesh client/tool/edge marts → audited v5 aggregate graph → static BI. See [the implemented contract](CLIENT_SERVER_ANALYTICS.md#implemented-contract-and-deliberate-limits); the [generated schema](DATA_SCHEMA.md) is authoritative for physical columns.

## Planned client/server graph — 2026-12-10

[CLIENT_SERVER_ANALYTICS.md](CLIENT_SERVER_ANALYTICS.md) defines movement-level cardinality, separate payer/sender/sponsor identities, versioned client/server labels, exact edge/window unions, concentration and comparison readiness. The existing decoder supports multiple pairs within one transaction; a new synthetic regression exercises twelve tagged movements plus an untagged sibling. Client registry, marts, export and Sankey are now implemented as described above; physical schema is generated from the current models.

Public tool attribution implementation and measurement contract: [TOOL_ATTRIBUTION.md](TOOL_ATTRIBUTION.md). Preserve memo inference, shared gateways, unknowns, exact nominal USD and nonadditive transaction counts.

## Label-research specification

The proposed research ledger separates mandatory method completion, evidence, candidate claims and review decisions. It does not change the current memo resolver or implement automated wallet labeling. [Specification](ADDRESS_LABELING.md) defines fork/chain/temporal checks, caching, selective provider escalation and future acceptance tests; paid automation remains disabled.

## Public recipient drilldowns — 2026-12-10

The opt-in v4 [public contract](PUBLIC_DEPLOYMENT.md#public-recipient-contract-v4--2026-12-10) extends service window/day groups with chain-qualified recipient aggregates. The Python exporter computes canonical amount/movement partitions and distinct identity sets; the independent deployment guard checks nested keys, addresses, conservation, daily identity reconciliation and cross-token unions. No SQL table/model changes are needed. Default exports remain v3; new recipient exposure requires the explicit CLI switch and reviewed artifact.

The public UI expands a service row into its scoped chart, exact statistics and paginated recipient ranking/concentration. Expansion preserves global filters; filtering is a separate action. Custom ranges use only additive destination metrics, keeping transaction/payer distincts unavailable. Shared integer-safe `summaryUsd` displays two decimals/compact amounts while accessible details retain exact values. Unknown/gateway classification and funding evidence boundaries are unchanged.

## Recurring recovery assurance — 2026-12-10

The existing local scheduler invokes the [portable daily contract](CONTINUOUS_QUALITY.md), now with an explicit recovery/ownership fault-composition priority while C-REC1 remains open. It reuses existing synthetic suites and records expected versus observed dispatch/write and publication behavior. This changes audit orchestration, not the authority implementation, SQL schema, pipeline topology or cloud deployment. Saved automation configuration and observed execution remain separate evidence.

## Independent local campaign authority — 2026-12-10

`lib/campaign-authority.mjs` adds an opt-in local writer and budget guard around the existing campaign runner. A separate fsynced record retains lifetime request counters across campaign-only rollback; UUID binding, exact counter reconciliation and a non-expiring owner lock precede dispatch. [Authority runbook and diagram](CAMPAIGN_AUTHORITY.md) own the interface, crash behavior and limits. Legacy campaigns are not migrated, the read-only assessment still denies resume, and distributed/cross-stage fencing remains outstanding. No analytics schema or metric semantics change.

## Acquisition recovery assessment — 2026-12-10

`analytics.acquisition_recovery` inventories bounded quiescent campaign/catalog stores, invokes canonical offline campaign validation through `scripts/assess-campaign.mjs`, replays catalog source dependencies and verifies inventories remain unchanged. It emits a blocked structural report, never a resume permit. No state/schema, source call, restore path or existing acquisition behavior changes. [Recovery assessment](RECOVERY.md#read-only-acquisition-recovery-assessment) owns the dataflow and acceptance. Independent budget authority and cross-stage writer fencing remain prerequisites for resumed cloud acquisition.

[System diagrams](ARCHITECTURE.md) is the shared visual entry point; [data dictionary](DATA_DICTIONARY.md) explains grains/artifact ownership and [generated schema/lineage](DATA_SCHEMA.md) derives exact SQL details from code. [Pipeline maintenance](PIPELINE_MAINTENANCE.md) defines same-PR ownership, CI drift checks and daily reconciliation.

Review-to-merge orchestration follows [MERGE_POLICY.md](MERGE_POLICY.md): agents may complete eligible reviewed PRs after exact-head browser, offline and container checks. After applicable serving merges, agents now complete the existing static-site deployment and hosted verification under [the release checklist](PUBLIC_DEPLOYMENT.md#post-merge-release-checklist), reusing approved public data unchanged. This is agent-operated orchestration; no unattended deployment trigger, cloud pipeline or analytics semantics changed.

## Target analytical interface

[Dashboard design](DASHBOARD_DESIGN.md) owns the confirmed BI experience and its question-to-view map. Implement compact shared filters, KPI/trend panels, tool rankings, evidence-aware funding views, cohort heatmaps and milestone paths over audited publication contracts. The public file supports fixed-window chain aggregates and optional versioned public service groups; richer filters and adoption views require appropriate aggregate grains and additional models, without promoting private labels into public data. Preserve distinct-count semantics, shared filter state, confidence labels and browser acceptance. The first local overview slice is implemented; the hosted public page and missing adoption/cohort models do not yet satisfy the full target. `scripts/overview-demo.mjs` constructs an explicitly invented eight-week scenario on the projection interface; it is not passed off as a SQLMesh publication. `lib/dashboard-overview.mjs` reuses exact selection/set-union logic for ranking and equal-length prior-window comparisons, gated to the complete synthetic scenario only. Shared exact-integer display formatting lives in `public-site/chart-format.mjs`, imported by both chart entry points and explicitly served by the local preview/public asset allowlists; [visualization contract](VISUALIZATION_CONTRACT.md) owns presentation rules for all information displays, including tables, cards, counters and states. The shared module covers axes, period labels and exact grouped number/amount, date/timestamp and share formatting. `dashboard-model.mjs` re-exports the amount formatter; public/local tables, counters, evidence details and selected-range summaries reuse it without changing raw aggregation or sort keys. Table containers expose named keyboard-scrollable regions with semantic headers. Responsive SVGs and separate funding indicators are presentation code in `lib/dashboard-charts.mjs`; no FIFO or accounting rules move into the UI. `overview.css` supplies both layouts and is copied as `style.css` into the seven-file public release. The build context and portable image explicitly include this shared stylesheet.

## Public attribution extension

[Public attribution](PUBLIC_ATTRIBUTION.md) owns the verified public-receipt access boundary and next design. Source visibility is independent of chain/operator/user/inference confidence. Public workflow observations require their own receipt grain, versioning, deduplication and coverage; public receipt-to-payment links are separate evidence. Account-only joins cannot populate public service metrics. Known Tempo MPP provider records can join through `payments.legs[].reference` to transaction hashes, validating chain/token/parties/amount and retaining canonical movement IDs; ten saved legs pass this check. Memo challenge references are truncated hashes, not job IDs. Public reverse discovery remains unverified: bounded anonymous sample probes failed to resolve transaction hashes or memo references as share IDs, while the known receipt remained readable. A public payment index or receipt payment references plus discovery remain external dependencies. No parser or export extension is implemented by this research decision. A separate public catalog-to-memo resolver is now supported by the selected Parallel sample: uniquely mapped server realms can supply qualified service identity without job discovery. Shared realms must remain gateways/ambiguous; client identity must not become originating UI or job identity. `analytics.catalog` now implements that resolver with exact Keccak hashing, anonymous fixed-source refresh, immutable raw/normalized artifacts, review diffs, compare-and-swap approval and seven-day freshness. [Catalog contract](CATALOG.md) owns acquisition and promotion. V2 `analytics.public_site` selects chain fields directly from the immutable audited publication, resolves a pinned catalog and computes service groups in every per-token window/period. Public tool/role/funding assertions never enter this path. Catalog corrections rebuild the entire service projection over unchanged facts; this is a publication restatement, not a second private label store or a claim that SQLMesh itself owns these public directory names. A synthetic receipt → SQLMesh → catalog → export test verifies overlap/retry conservation and historical unknown-to-named restatement.

`lib/memo-discover.mjs` adds a bounded public `eth_getLogs` candidate adapter for approved TIP-20 tokens and server-or-client memo fingerprints. It reuses the canonical receipt verifier and existing SQLMesh snapshot loader. Checkpoints retain exact filters, finalized anchor, window progress, attempt budgets and snapshot digests; source omissions remain possible. Its manifest is separate from the selected-receipt publication. Do not promote a completed checkpoint to complete-chain or complete-day coverage; [ingestion](INGESTION.md#bounded-public-memo-discovery) records this boundary.

## Public static release

`analytics.public_site` adds a separate chain-only aggregate export from immutable audited publications. Explicit scalar fields and locally computed distinct sets produce per-token observed-window summaries and day/week/month series; no identity sets, payment rows, private assertion labels or provenance references leave the warehouse. `public-site/` renders those precomputed cells in the compact BI shell without summing distinct counts across buckets. Token/window/cadence controls share one selection; metric switching and sortable period rows do not change its totals. SVG bars preserve calendar spacing, do not fill unobserved periods, and never enable synthetic growth comparisons. A one-day sample explicitly cannot establish a trend. V2 adds service filters/rankings plus resolved/shared/unknown coverage for the selected token/date population before the service filter. Current catalog source/version and unverified memo/historical validity stay visible. Custom calendar ranges can sum volume/movements only; distinct counts require an exact precomputed window. Tool endpoint/role and reported/inferred funding panels remain unavailable, rather than copied from private projections. `deploy/` implements an allowlisted Workers Static Assets upload with metadata-only hosting and in-memory upload tokens. Before contacting Cloudflare, it independently validates exact nested keys and scalar formats across the entire public JSON contract; synthetic cross-language tests keep the Python exporter and JavaScript guard compatible. [Public deployment](PUBLIC_DEPLOYMENT.md) owns policy, rollback, validation and frozen-snapshot limitations.

[System diagrams](ARCHITECTURE.md) visualize these contracts; [Start here](START_HERE.md) is the teammate walkthrough.

## Selected cloud target

[Pipeline rollout](PIPELINE_ROLLOUT.md) owns the current parallel delivery plan and learning walkthrough. Warehouse recovery, object persistence, remote analytical/state acceptance and cloud scheduling are distinct gates; no phase implies the next is deployed.

MotherDuck Lite is the selected v1 analytical backend; SQLMesh and DuckDB dialect remain. Proposed execution uses Cloudflare orchestration and a portable Linux container, with validated publications as the serving boundary. A managed PostgreSQL state connection needs validation/provider selection. [Backend decision](BACKEND_DECISION.md) defines required scale/backfill/recovery benchmarks and portable backend boundaries; a small VM with ordinary DuckDB is the first alternative before a larger subscription, with DuckLake a later option. The adapter and portable container definition are implemented, with offline configuration and local benchmark tests. Container build and network-disabled execution passed CI on 2026-11-21. Real MotherDuck/PostgreSQL connections and cloud analytics execution remain unverified; the separate public static release above is deployed. See [runner runbook](RUNNER.md).

## Current implementation

Static HTML/CSS/JavaScript sketch consumes data/demo.json. All fixtures are synthetic; the UI must state this. No external network calls other than fetching the local fixture. `scripts/preview.py` binds to loopback and serves only the four synthetic UI assets, excluding ignored evidence and repository metadata.

## Ingestion implementation

The maintained next-stage architecture is [DATA_PLATFORM.md](DATA_PLATFORM.md): source evaluation, local-to-R2 storage, typed facts plus temporal extensible attributes, user-selected SQLMesh + DuckDB (decision in MODELING_DECISION.md) and serving boundaries. [METRICS.md](METRICS.md) owns metric/segment definitions. Local SQLMesh warehouses now support synthetic demos and isolated verified-snapshot imports; the complete architecture remains planned.

## Verified recovery object transport

`analytics.object_backups` transports the existing allowlisted warehouse bundle through a bounded object-store interface. Data objects use content hashes; the manifest is published only after full data readback verifies, and download exposes only a completely verified fresh bundle. Runtime credentials and remote execution are explicit; SDK retries are disabled and each invocation has a finite request cap. The cloud container includes the optional pinned SDK, while local DuckDB development remains independent of it. [Object storage](OBJECT_STORAGE.md) owns setup, tests and scope. This is offline implementation, not evidence of an R2 bucket, cloud backup or whole-pipeline recovery.

## Implemented local analytics slice

`analytics.recovery` adds a bounded local warehouse bundle with producer-version/file hashes, a source writer lock, staged copy and directory fsync before exposure. Restore regenerates only the local backend path binding and preserves SQLMesh state, pending work and last-good publication. It does not restore remote engines, external acquisition budgets or catalogs; [recovery contract](RECOVERY.md) defines the boundary.

`analytics/` pins SQLMesh 0.236.4 + DuckDB 1.5.6 with a complete Python 3.13 dependency lock. The original category-metrics subgraph has three native SQL models: incremental enriched transfers -> incremental daily category metrics and FULL seven-day rolling metrics. Three additional payment/spend/allocation models bring the implemented graph to six; [generated lineage](DATA_SCHEMA.md) owns the exact inventory. Raw selected MPP facts, source/effective-date label assertions and pending/applied changes persist in DuckDB alongside SQLMesh state. Date intervals are UTC and label validity ends are exclusive. The fixed January 1–10, 2026 calendar belongs only to the synthetic demo. Snapshot warehouses derive bounds from observed block dates, without claiming complete periods.

The project workflow validates labels, rejects overlaps/conflicting ID reuse, commits labels with pending work, identifies affected historical dates, and explicitly calls SQLMesh restatement. SQLMesh handles dependent model execution; the FULL rolling model deliberately rebuilds its later windows. Raw analytical facts retain source mode and exact DECIMAL(38,0) amounts; label evidence is separate operator-reported/model-inferred provenance. The snapshot loader preserves original uint256 strings in evidence and rejects eligible values outside DECIMAL(38,0); aggregates also fail on overflow.

For snapshot warehouses, publication first independently derives eligible typed facts and exclusion decisions from retained verified movement JSON, then compares every field and identity against `raw.transfers`. It does not reuse loader conversion logic. Publication validates fact preservation, no join fanout and per-token total conservation. It also checks current temporal label/provenance assignments and independently recomputes every daily/rolling metric using Python integer arithmetic and sets (`analytics/audits.py`), preventing stale categories, distinct counts or rolling windows from passing merely because totals match. Immutable JSON artifacts and an atomic `latest.json` replacement separate successful publication from in-place model rebuilds. Failed runs leave changes pending for idempotent resume; local file locking serializes writes. There is no distributed/cloud transaction, production state database, generic assertion resolver, retraction workflow yet. Verified snapshots are now bridged through analytics/snapshots.py; [analytics/README.md](../analytics/README.md) is the executable runbook.

The independent Node.js 22+ command is `scripts/ingest.mjs`. `lib/tempo.mjs` handles decoding/normalization; `lib/ingest.mjs` handles acquisition. No dependencies were introduced. `scripts/demo-ingestion.mjs` exercises the same pipeline with synthetic in-process RPC fixtures.

`scripts/discover.mjs` / `lib/discover.mjs` now add anonymous Tempo REST candidate discovery over a fixed block interval with cursor pagination, token selection, request/response budgets and immediate stop on 402/429. Discovery output can be passed directly to the receipt command. API attribution labels are ignored; raw receipt memos determine membership. Cursor exhaustion is not proof of indexer completeness. Empty windows are saved explicitly but cannot be passed to the nonempty receipt selection command.

## Implemented receipt ingestion contract

- Input: expected Tempo chain ID string, 1–100 transaction hashes, 1–20 native TIP-20 addresses. Bounds apply before deduplication; casing is normalized. No automatic discovery, pagination or operator API access.
- RPC allowlist: `eth_chainId`, `eth_getTransactionReceipt`, `eth_getBlockByNumber`. HTTPS only, redirects disabled, three attempts per call, ten seconds per attempt, eight MiB per response. Endpoint comes from an environment variable; only its origin is persisted, excluding paths/query strings. Use a free public provider; metered providers are outside the validation contract.
- Acquire a finalized boundary, require receipts at/below it, check receipt/log block identity and transaction membership, then recheck all canonical block hashes and the boundary. Unsupported finality, missing receipts and inconsistencies abort. Failed transactions with no logs remain evidence with zero movements.
- Output: versioned JSON snapshot with raw receipts/blocks, acquisition time, RPC origin (or synthetic source label), canonical transfers, per-token totals and coverage. CLI creates output only after successful validation and refuses to overwrite existing files. Store output in ignored `.local/`.
- `chain-verified` means fields checked against RPC receipts/blocks, not independent cryptographic receipt/consensus verification. `verificationMethod` and finality limitations travel with the data. Synthetic fixtures use `evidence: synthetic`; their RPC finality is simulated.

## Normalization and accounting

Transfer has three topics, TransferWithMemo four. Memo is indexed topic 3; amount is the sole 32-byte data word. Address topics require zero padding. Repeated identical log indexes collapse; conflicting duplicates abort. The Transfer index defines canonical identity, scoped by chain/transaction with block hash retained.

Attach only an immediately following matching TransferWithMemo (same token, payer, recipient, amount), preserving both indexes. Pair each alias once, preserving repeated equal payments. Unpaired memo events abort. This conservative rule rejects unsupported layouts, including virtual-address cases with different physical/logical recipients. Other events and non-allowlisted tokens remain in raw evidence but do not enter totals.

Memo decoding checks exact length, tag and version; anonymous client fingerprints become null. Decoding assigns no domain, workflow, service or economic role. All roles remain unknown; separate `operatorAssertions` and `modelInferences` arrays are empty. No hash-only workflow join is attempted.

BigInt atomic amounts serialize as decimal strings. Totals remain per chain/token, with no dollar conversion or inferred decimals. Zero-address mint/burn movements have separate totals. Customer/provider spending is null; unknown-role volume equals gross transfer volume. Reprocessing is deterministic except acquisition time; the Python snapshot loader merges overlapping observations by canonical identity without duplicating payments.

## Coverage and trust boundaries

Coverage records explicit selection, allowlist, receipt count and observed block span. `completeForSelection` does not imply `completeForBlockRange`; chain population and workflow denominators are null. Selection/publication bias is explicit. The RPC is trusted for correctness/completeness, including potentially omitted logs: consistency checks cannot prove every log was returned. Network upgrade behavior, persistent reorg handling and independent-provider validation remain future work. Durable local acquisition checkpoints are implemented below. UI integration must expose these qualifications.

## Verified snapshot boundary

`load-snapshot` replays saved receipts/blocks via `scripts/validate-snapshot.mjs`, using the same Node ingestion parser. It verifies derived transfers, totals and coverage against that replay; it makes no fresh network/finality checks. Normalized JSON is content-addressed and copied into ignored warehouse storage. Snapshot metadata keeps source, acquisition time, selections and finality limitations. Separate movement/receipt/block tables check identity consistency; observation links record repeated acquisitions. Canonical payment identity remains chain + tx hash + canonical log index. Conflicting inclusions fail closed pending explicit reorg reconciliation.

The primary raw analytical table contains only positive ordinary MPP-v1-tagged transfers. Other movements and failed receipts remain archived evidence with exclusion reasons. Chain-scoped payer/token IDs prevent cross-chain aggregation; service identifiers are raw server fingerprints, not operators. Client fingerprints remain distinct; absent/unresolved interface states and unknown interface count/volume are exposed. No client mapping or SDK/orchestrator interpretation is inferred.

New source observations and pending labels trigger conservative restatement of the full bounded observed span, with complete rolling rebuilds. Atomic validated publication remains the serving boundary. Exact snapshots are no-ops; overlapping or re-acquired snapshots add provenance without counting payments twice. Imports cannot mix live/synthetic modes or reuse a legacy demo warehouse. History is bounded to 3660 days and input snapshots to 128 MiB. Range/day/window completeness is always false for these receipt samples; missing dates are unobserved and no ecosystem growth claims follow.

## Target pipeline

Tempo RPC/indexer -> raw receipts/logs -> canonical transfers -> MPP memo decoder -> attribution registry -> optional operator receipt adapters -> analytical views.

## Proposed canonical records

- Transfer: chainId, transactionHash, logIndex, blockNumber, blockHash, timestamp, token, amountAtomic, decimals, payer, recipient, memo, finalityStatus.
- Attribution: serverFingerprint, clientFingerprint, challengeReference, decoderVersion; keep domain claims and verification evidence separate.
- Workflow assertion: issuer, publicWorkflowId, nodeId, operationId, category, status, publishedAt, sourceUrl, signature and publication policy.
- Payment link: workflow/node, chainId, transactionHash, logIndex, role, assertion source. A hash-only link must be resolved or marked ambiguous if multiple transfers qualify.

Preserve raw evidence, acquisition time and source. Use integer token units; never floating-point accounting. Normalize duplicate event representations without discarding provenance. Handle pagination, retries, reorgs and finality before claiming complete coverage.

Operator signatures establish attributable assertions, not truth of delivered work. HTTP challenge references can bind a known challenge to a payment; they do not automatically join separate upstream and downstream purchases.

## Durable bounded acquisition

`analytics/ingestion.py` uses a separate SQLite checkpoint database and the existing local writer lock. It registers immutable jobs and fixed inclusive windows, commits each completed discovery result with deterministic receipt-batch selections, fsyncs content-addressed snapshots before storing their references, then imports through `load_snapshot`. Imported acknowledgment follows successful model publication; replay after an intervening crash is safe. Discovery interrupts restart the current window; receipt interrupts repeat only an uncheckpointed batch. The range-end block hash is pinned and rechecked on pending-job resume. Explicit observation keys permit later rescans of an identical interval without conflating them with retries.

Status queries use a read-only SQLite transaction without the acquisition writer lock, so progress remains inspectable during network/model work. The checkpoint ledger owns requested, empty and pending window coverage. Imported snapshots carry validated discovery context into SQLMesh manifests; neither layer claims provider or full-range completeness. Individual batches can publish before a whole job finishes. See [runbook and recovery diagram](INGESTION.md) for bounds, storage and failure semantics. Cloud execution requires durable shared storage, a cloud-safe single-writer strategy and scheduling; current filesystem paths/locks are local.

## System acceptance

`analytics.evaluate` replaces external transport with synthetic responses while running production discovery/receipt parsing, acquisition, replay/import, modeling and publication. Fixed expected totals plus a negative-control test provide an independent acceptance signal. Reports expose named failures for future agent-proposed improvements. [Evaluation contract](EVALUATION.md) distinguishes offline coverage from live/cloud/UI acceptance and defines the reviewed improvement loop.

The [continuous quality loop](CONTINUOUS_QUALITY.md) orchestrates existing offline gates and rotating review; it does not introduce a second metric evaluator. Canonical v8 queue/selector assets support finding ownership and draft PR coordination. Sanitized [run receipts](quality/README.md) retain revision, checks, unresolved counts and limitations. Daily scheduling lives outside Git; missing or stale runs cannot renew acceptance. No journal auto-merge workflow is installed.

## Known-case replay boundary

A user-supplied funding transaction can be checked alongside operator-reported provider-payment references. Verify each reference against chain receipts, keeping the operator's node-to-payment mapping distinct from chain facts. Funding and provider legs both contribute to gross MPP flow; neither payment-leg count nor gross volume is a tool-call count or customer-spend metric. Untagged transfers and burns remain evidence with existing population exclusions. Saved live cases stay private; CI uses invented receipt patterns and independent expected counts.

## Adoption model extensions

[ADOPTION_CONTRACT.md](ADOPTION_CONTRACT.md) defines planned account-event/identity, execution/payment link, role/tool, valuation, funding-lot/allocation, milestone, account-week and cohort models. Current category marts do not implement them. Preserve full event timestamp/ordering and recipient from retained evidence for future facts; keep fund provenance implementation coordinated with its owning thread. New models require independent synthetic oracles and complete-denominator gates.

## Wallet flow research report

`analytics.funding` replays verified snapshots and derives wallet-relative flows from all canonical movements, including mints and non-MPP transfers. Sourced, date-bounded wallet assertions and movement-specific purpose/counterparty/payment-method assertions are distinct from chain facts. Overlaps deduplicate; conflicts fail; amounts remain exact per token. Daily groups preserve assertion evidence levels. Reports include source/label digests and incomplete-coverage flags. This is a local full recomputation with exclusive output creation, not part of SQLMesh or public serving. See [contract and next steps](WALLET_FUNDING.md).

`analytics.mint_patterns` adds offline mint-origin/memo profiling over the same replay-validated snapshots. It preserves top-level transaction sender separately from zero-address mint origin, surfaces conflicting reported purpose anchors within sender/shape groups and exposes unconfirmed mint-recipient and optional MPP-payer relationships. No classifier feeds funding assertions automatically. [Mint-pattern research](MACH_PATTERNS.md) owns sampling limits and evidence required for rule promotion.

## Multi-token wallet coverage

The funding CLI now defaults to the reviewed chain/address registry in `data/token-registry.json`; metadata and registry digest accompany per-token reports. `analytics.tokens` compares official-list identities and refreshes the official list plus Mercator support docs without automatic approval. `analytics.wallet_cohort` separates same-transaction credit-funded customer candidates from settlement payers. `lib/wallet-discovery.mjs` and its CLI add bounded inbound/outbound scans, unknown-token exclusion and pinned-window cursor continuation. These local research paths are not yet SQLMesh/publication or durable coordinator integrations. [Token coverage and acceptance gates](TOKEN_COVERAGE.md) own the source policy, sample findings and remaining history gaps.

## Provisional mint-purpose rule

`analytics.mint_classification` evaluates an exact-chain/token/sender, direct-receipt, memo-layout/time-bounded rule with independent reported anchors. Rule v1 is low-confidence and valid only within its reviewed event-time interval. `analytics.funding --mint-rule` may emit model-inferred paid-top-up labels for unlabeled approved-token inbound mints; explicit assertions win, conflicts remain visible, and daily groups retain `purposeConfidence`. Nonmatches remain unknown. The rule never identifies payment method or assigns customer/provider economic roles. [Classifier contract](MACH_CLASSIFICATION.md) and [handoff](WALLET_FUNDING_HANDOFF.md) describe the reusable interfaces and downstream ownership.

## Durable spend/funding integration

[Spend attribution](SPEND_ATTRIBUTION.md) extends snapshot warehouses with additive payment context, append-only role/tool assertions and supersession, versioned whole-wallet policies, derived FIFO allocations and three FULL SQLMesh models. Raw receipt facts remain unchanged. Source changes queue bounded-history rebuilds; independent correspondence/conservation audits and saved-source replay gate atomic publication. User reports are a separate evidence basis in both research and durable interfaces. The existing token registry and classifier are reused; no automatic promotion, refresh, USD conversion or FIFO history-completeness inference occurs.

## Dashboard projection and private serving — 2026-12-04

`analytics/dashboard.py` checks the immutable publication digest and projects only dashboard fields. `scripts/preview.py` serves a frozen projection on loopback with explicit private opt-in, Host/Origin checks, a same-origin content policy and no-store responses. No raw evidence, policy or free-text source is served. Opaque identifier/source references support deduplication and private evidence reconciliation; they are not anonymization. `lib/dashboard-model.mjs` uses BigInt and set unions, while the UI presents separate role/tool and source-evidence dimensions. Unallocated payments become unknown funding. Self-transfers are excluded from this balance-changing view. See [contract and acceptance](DASHBOARD_TESTING.md).

Review hardening (2026-12-08): missing index assets return 404 rather than listing repository directories. The projection and UI also retain opaque source references/evidence for wallet membership and complete-history assumptions separately from funding-source assertions; absent confidence is unknown.

Rendered regression coverage lives in `browser/`, a pinned test-only Playwright package. Each worker owns an ephemeral `scripts/preview.py` process with the default synthetic publication; new browser contexts block external requests and service workers. Fixed DOM oracles avoid importing the frontend's aggregation code. A supplemental second-token response checks exact formatting/isolation and a served-script negative control checks evidence-label regression detection. CI runs this independently of the network-disabled analytics image. [Dashboard testing](DASHBOARD_TESTING.md) owns setup, coverage and remaining manual checks.

## Approved dashboard navigation and date selection — 2026-12-09

Local `index.html`/`app.js` and the separate `public-site/` use the shared `overview.css` application shell and three analysis sections. Navigation toggles visibility without recreating global controls. Local Overview retains exact per-token/set-union aggregation and exposes tool contribution only when the existing complete synthetic comparison contract allows it. Funding moves to its own section with evidence and inbound/outbound distinctions intact; no growth/cohort model is added.

Public `app.js` resolves the calendar pair against existing publication windows first. For nonmatching dates, it filters the all-observed daily cells and groups only additive atomic volume (BigInt) and canonical movement counts into UTC day/week/month buckets. All distinct count fields remain null/unavailable, including table cells; unsupported chart and sort choices are disabled. Clearing/inverting dates clears the selected results. This adds no public fields, endpoints, identities, acquisition or data dependencies. The six-file release boundary and prior privacy guards are unchanged.

## Multi-day campaign acquisition and serving coverage

[Campaign ingestion](CAMPAIGN_INGESTION.md) defines the new bounded continuation contract. `lib/memo-campaign.mjs` orchestrates existing discovery/receipt decoding across explicit UTC-day segments with round-robin progress, an fsynced append-only request ledger, cumulative/per-run caps and start/end anchor checks. Immutable manifest revisions bind exact snapshot bytes; no acquisition scope or budget mutates on resume.

`analytics.acquisition` verifies those manifests offline and retains copies in `warehouse/acquisitions/<sha>/`, with `raw.acquisition_manifests` and `raw.acquisition_current` recording the intended revision. Snapshot staging is separated from SQLMesh rebuilding so a batch builds once. The target manifest is durable before facts are staged; audit gates block generic resume of a half-import. The manifest's canonical receipt and movement populations must equal the warehouse; overlapping source observations may add provenance but never additional facts. A no-op import still checks immutable evidence. Coverage-only progress triggers publication; errors retain the prior validated `latest.json`.

The audited publication includes a minimized `acquisition` object copied through a strict public validator to v2 `coverage.acquisition`. It exposes requested UTC days, query/completion and verified/known-pending receipt counts, not identifiers or source endpoints. Independent deployment validation checks date/count/status relationships, bounds and chronology. The BI view reports acquisition-wide scope before token/service filters and shows no-observation states instead of filling missing dates with zero activity. Services remain resolved/shared/unknown under the separately pinned public catalog; growth/funding semantics are unchanged.

## Public usage export v3 — 2026-12-10

The public exporter extends immutable audited chain evidence into bounded minute/hour series and exact all-token aggregate cells. It uses original UTC timestamps, identity-set unions and integer scaling; no timestamp is fabricated from a date. Valuation metadata comes from the reviewed chain/address registry with an explicit stablecoin-peg or credit-face-value basis. Public v3 remains a distinct allowlisted serving schema, never a private preview projection. Versions 1/2 remain readable for rollback. See [public release contract](PUBLIC_DEPLOYMENT.md) and [dashboard design](DASHBOARD_DESIGN.md).

The optional local daily plan registry binds one canonical manifest to each run ID in a SQLite transaction. Request accounting and cloud writer fencing remain separate.

Daily registration uses the existing local writer lock and independent campaign continuity check. The coordinator keeps registration separate from budget reservation and dispatch.

The private Usage history index atomically deduplicates verified receipt and movement evidence across manifests, records each source separately, and rejects conflicting overlap. Public projections remain separate.

The hourly planner separates UTC hour identity from finality and dispatch permission.

Hourly boundary lookup returns a pinned finalized end boundary and requires a coordinator-backed reservation hook for live use.

Hourly reservations use a transaction to compare and increment RPC, log, and receipt counters before returning dispatch permission.

One aligned UTC hour can use the existing guarded manifest format. Coverage counts indicate the selected block windows only. The hourly and campaign lifetimes are charged before each dispatch.

## Settlement and concentration · December 15, 2026

[Recipient rankings and concentration](CLIENT_SERVER_ANALYTICS.md#reading-settlement-and-concentration) use existing destination amounts and movement counts before pagination. Scale published client shares by the fraction of valued USD with a client ID. Use the full USD total for the largest, next up to four, remainder and No ID segments. Keep the underlying concentration scores conditional on present IDs. The selected row and all-app recipient list retain different scopes.

## Mapping source verification

[Mapping audit](CATALOG.md#audit-a-mapping) replays retained catalog artifacts against the resolver and checks client row digests against commit-pinned evidence. Release-local aliases retain all matching candidates. This is a separate read-only verification path and changes no publication schema.
