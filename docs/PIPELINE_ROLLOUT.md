# Cloud pipeline rollout and learning walkthrough

Current daily-refresh priorities and activation gates: [Production refresh plan](PRODUCTION_REFRESH.md).

Current local cross-stage coordination and consistent capture/restore: [Local pipeline ownership](LOCAL_PIPELINE.md). This extends the earlier local slice below; distributed authority and legacy migration remain outstanding.

User direction, 2026-12-09: review the sample dashboard and build the full data-engineering pipeline in parallel, explaining MotherDuck and SQLMesh through the work. Keep the accepted BI design and existing accounting contracts. This is an incremental rollout, not a claim that cloud analytics is already operating.

## Two parallel tracks

| Track | Current work | Acceptance |
| --- | --- | --- |
| Dashboard review | Five-day aggregate release deployed and verified December 11; review shared filters, service rankings, unknowns and per-day coverage. | Desktop/mobile walkthrough; amounts/counts reconcile to the candidate; incomplete days never imply complete usage or growth. |
| Pipeline foundation | Test local recovery, then connect durable object storage, the selected analytical backend and a serialized runner. | Restore/replay gives the same metrics, failures retain last-good serving output, and overlapping triggers cannot double-count or lose progress. |

The tracks meet at the versioned, audited public JSON contract. The dashboard can be reviewed against that contract before a cloud warehouse exists. Changing the warehouse must not change a metric's meaning. Cloud deployment and cloud data migration have separate acceptance checks.

## Sample dashboard walkthrough

Use the [deployed dashboard](https://tempo-mpp-observatory.msilb7.workers.dev/) or the reviewed localhost preview of the same public aggregate bundle. First inspect the observed date range and selected-sample notice. Then switch between token volume and movement count, select one named service and the unknown group, and compare the filtered totals with the period table. Expand acquisition coverage to distinguish discovered, verified and pending receipts. Equal verified counts per day reflect the batch cap, not equal underlying usage. Growth and funding tabs stay unavailable where this public projection lacks supported inputs.

This review checks analytical usefulness and truthful presentation. It does not require a new account, warehouse migration or new chain calls. The Cloudflare site serves the frozen reviewed release; ingestion and model execution remain local. A localhost preview stops when its host process exits.

## What each component does

| Component | Responsibility | In this project |
| --- | --- | --- |
| Ingestion | Fetch, verify, normalize and deduplicate source receipts; record what was actually covered. | Existing bounded Node campaigns and Python coordinators; explicit attempts/checkpoints and pending coverage. |
| R2 | Retain immutable source files and recoverable artifacts by object key. | Warehouse-bundle transport implemented for offline acceptance; bucket/runtime acceptance pending. It is not a shared writable DuckDB filesystem. |
| DuckDB / MotherDuck | Execute analytical SQL and retain facts, sourced assertions and modeled tables. | Local DuckDB is tested; MotherDuck adapter exists but real connection remains unverified. |
| SQLMesh | Track model versions, dependencies and processed date intervals; plan, execute and restate models. | Existing models and explicit source-label backfill workflow. SQLMesh does not fetch chain data or automatically detect every source-label correction. |
| SQLMesh state database | Record model/version/interval bookkeeping and environments. | Local mode keeps state in DuckDB. Recommend dedicated PostgreSQL for production; provider remains to be selected and validated. |
| Runner and scheduler | Start bounded jobs, supply secrets, serialize writers, enforce retry/usage limits and report failures. | Portable container is tested offline; cloud execution is not configured. |
| Publication gate | Independently reconcile facts/metrics and expose only a complete approved result. | Immutable JSON plus last-good pointer; minimized public export excludes private fields. |
| Cloudflare site | Serve the reviewed aggregate release and BI interface. | Already hosts a static snapshot; browser visits do not query MotherDuck. |

## Delivery order

1. **Prove local recovery.** Use the [local recovery runbook](RECOVERY.md). Capture a consistent local analytical home under its writer lock, validate immutable file hashes and restore into a new location. Test source facts, SQLMesh state, pending labels, model rebuild and serving bytes. This is a warehouse recovery slice; external campaign request ledgers and catalog stores must be backed up through their own validated contracts before claiming whole-pipeline recovery.
2. **Add R2 persistence and recovery.** The [verified object transport](OBJECT_STORAGE.md) provides an offline-tested warehouse-bundle path; actual remote acceptance remains pending. Explicitly select/create a non-public project bucket after account usage/cost checks. Upload immutable objects and a manifest, verify readback, then record a completed backup. Never mark an upload complete from a local manifest alone. Test missing/corrupt objects and interrupted upload. Separate raw/warehouse recovery artifacts from public serving exports. Retention and deletion require an explicit policy; no blanket `.local/` upload.
3. **Connect MotherDuck with a tiny synthetic project.** Create a dedicated project database and runtime credential; confirm the plan, region, installed DuckDB/extension compatibility and usage cutoff. Test connection, UTC/decimal behavior, SQLMesh plan/run, source-only restatement, rerun and recovery. No representative or paid benchmarks until separately authorized.
4. **Establish durable SQLMesh state and one-writer orchestration.** Validate a dedicated PostgreSQL state database, TLS, backup/restore, and a global lease/fencing mechanism. A `TEMPO_REMOTE_SINGLE_WRITER=1` flag is only an assertion, not a lock. Keep warehouse facts, SQLMesh intervals and publication progress consistent under hard interruption and concurrent triggers.
5. **Run one cloud dry run, then a bounded daily schedule.** Prefer Cloudflare orchestration plus the portable container if its runtime and cost envelope fit. Restore checkpoints, execute a fixed acquisition budget, stage facts, build models, audit and prepare an aggregate publication. Observe one successful execution and one intentional failure before unattended runs. Retry limits must include failed/control requests and survive process loss. Stop on 402/429 instead of enabling payment or an unbounded retry loop.
6. **Promote real data and publication.** Replay retained evidence into a fresh cloud target and compare canonical counts, exact per-token totals, distincts, service partitions and reported/inferred funding against local outputs. First review a staged aggregate release, then promote only after ordinary publication gates. Keep the prior release available. Expand history separately; moving to cloud does not resolve partial coverage.

**Read-only assessment available:** [the recovery assessment](RECOVERY.md#read-only-acquisition-recovery-assessment) validates saved campaign/catalog dependencies but always denies resume. It does not provide external-store restore, an independent latest-generation authority or writer fencing.

**Local guarded slice implemented:** [independent campaign authority](CAMPAIGN_AUTHORITY.md) protects opt-in new campaigns against campaign-only rollback and simultaneous cooperating local writers. It remains separate from the read-only assessment and cannot prove freshness if the authority itself is rolled back. No existing live campaign is migrated and no cloud schedule is enabled.

**Acquisition recovery gate:** a valid older campaign backup can still omit requests consumed after capture. Restored acquisition must remain stopped until a latest-generation/high-water authority proves budget continuity. Local checkpoint/ledger agreement alone is insufficient. The cloud runner needs durable-before-dispatch accounting and verified writer ownership; periodic warehouse backups cannot provide either. [C-REC1](compounding/2026-12-09-1630.md) records the reproduction and acceptance criteria.

Each phase ends with observed acceptance, a maintained receipt and a recoverable stopping point. A checked box for code implementation is not evidence of a configured cloud resource.

## MotherDuck setup walkthrough

The user does not yet have a MotherDuck account. Start at [MotherDuck](https://app.motherduck.com/) and use personal sign-in; do not paste credentials into chat, Git or connection URLs. Choose the Lite option where offered and inspect any trial-to-paid transition. A $0 platform fee does not mean unlimited free compute. Check plan/credit-card/overage behavior, selected region, included and remaining usage before the first remote query; retain a sanitized readiness record, not credentials or account screenshots in Git.

After setup, create an isolated project target such as `tempo_mpp_pilot` using the supported account workflow. Inject a runtime token through local secret configuration or the eventual runner secret manager. The adapter reads `motherduck_token`; its documented switches are in [RUNNER.md](RUNNER.md). Do not enable remote execution until the account's usage terms fit the existing $0 MotherDuck target. Keep local DuckDB as the default for tests and development.

Learning exercise when access is ready:

1. Load a tiny **synthetic** fixture and inspect its raw payment rows in MotherDuck.
2. Look at the SQLMesh plan: it describes model changes and missing intervals; MotherDuck executes the SQL that plan schedules.
3. Run the models, inspect the daily metric table, then change a synthetic historical label.
4. Explicitly restate the affected interval. Verify that categories change, total volume does not, and downstream rolling windows are rebuilt.
5. Inject a publication failure. Show that the dashboard still sees the previous validated export; resume and compare the replacement.

This exercise teaches the actual path we operate. Running ad hoc SQL against model tables is useful for inspection, but direct edits bypass the source/assertion and restatement workflow.

## Current cloud readiness and cost checks

Read-only verification on 2026-12-09 found no R2 buckets matching `tempo` in the connected account. This is a name-filtered inventory, not proof that no other storage exists. The connector's subscription read returned 403 because `billing:read` was not granted; plan and remaining account-wide allowances remain unverified. No resource was provisioned or uploaded. Billing can be checked in the Cloudflare dashboard or by reconnecting with read permission before enabling execution; no broader permission is needed for the current offline work.

Official docs checked 2026-12-09:

- [MotherDuck pricing](https://motherduck.com/docs/about-motherduck/billing/pricing/) lists Lite's $0 platform fee and included storage/compute, with additional usage pricing. Confirm account-specific limited/unlimited settings; do not assume an included allowance is a hard cap.
- [SQLMesh state guidance](https://sqlmesh.readthedocs.io/en/stable/guides/configuration/#state-connection) recommends a separate production state connection, with PostgreSQL recommended. Local single-user DuckDB state remains suitable for our isolated development exercises.
- [R2 pricing](https://developers.cloudflare.com/r2/pricing/) distinguishes storage and read/write operations; its free allowance applies to Standard storage. Account-wide usage and effective subscription rates matter. Do not assume creating a new bucket resets allowances.
- [Cloudflare Containers](https://developers.cloudflare.com/containers/faq/) use ephemeral disk by default. Ordinary container restart or an object-store mount is not evidence of durable database transactions. Validate persistence and restart behavior explicitly.

No paid calls, paid account upgrades or remote benchmarks are authorized by this plan. If a phase requires spending, prepare its concrete resource selection, expected usage and failure cutoff for a decision before enabling it. Local implementation, synthetic tests and read-only readiness checks can continue in parallel with account setup.

## How progress will be explained

For each substantive change, report: what component changes, why it matters, a small concrete example, the validation performed, and what remains local versus cloud. Use actual SQLMesh plans and synthetic rows for learning; preserve confidence, provenance and unknowns rather than simplifying them out of the explanation.
