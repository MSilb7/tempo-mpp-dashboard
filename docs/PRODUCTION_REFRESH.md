# Daily production refresh plan

The [hourly local operating procedure](PRODUCTION_USAGE.md) supersedes the proposed daily schedule below. The cloud migration remains optional and unactivated.

The [free verification supplement](FREE_VERIFICATION.md) runs privately on the local hourly inputs. Its schedule and recovery procedure are independent of the proposed daily publication plan below.

Assessment: December 11, 2026. Daily refresh is the recommended starting cadence. This is an implementation plan, not an enabled schedule or authorization for paid services. Preserve the selected MotherDuck Lite direction and local DuckDB development. The live site remains the verified frozen five-day release.

## Target behavior

Run once daily at a proposed 04:17 UTC, targeting the previous complete UTC day subject to the existing finality checks. Also revisit the prior two days for missing receipts/canonical changes under a separate bounded reconciliation allowance; this is not proof older history is final forever. Continue older pending work through an explicitly budgeted backlog lane. Prioritize current-day freshness while reporting incomplete days honestly. Do not repeatedly refill an exhausted campaign or reset lifetime request counters. A retry resumes the same run ID and budget, including ambiguous dispatched requests.

Daily freshness and coverage completeness are separate objectives. Proposed readiness targets: a successful refresh attempt every 24 hours, a visible stale indicator after 36 hours without a successful new publication, and a diagnostic when the verified-through date lags the target day. A successful partial refresh must not suppress a coverage/backlog warning. Keep acquisition, catalog observation and export timestamps distinct. The present 3,400-receipt sample cannot establish full-chain throughput or production cost.

```mermaid
flowchart LR
  T[Daily trigger] --> O[Durable single-writer owner and budget ledger]
  O --> I[Bounded finalized-block ingestion and reconciliation]
  I --> R[Private immutable R2 evidence and manifests]
  I --> W[DuckDB-compatible analytical warehouse]
  W --> M[SQLMesh affected models and audits]
  M --> E[Minimized versioned aggregate export]
  E --> V[Independent conservation, coverage and public-field checks]
  V --> P[Atomic last-good release promotion]
  P --> C[Cloudflare static BI dashboard]
  O --> S[Durable SQLMesh state and recovery generation]
```

## Architecture and operating costs

- **Serving:** retain Cloudflare Static Assets and precomputed data. Browser traffic must not issue warehouse queries. Split detailed data into versioned date/domain shards loaded on demand before history grows; retain exact distinct-window aggregates rather than summing daily distincts. Introduce content-addressed caching only with an atomic release manifest and stale-version tests; current no-store behavior remains until then.
- **Evidence/backups:** private R2 Standard objects, compressed immutable partitions and manifests. It is object storage, not a shared writable DuckDB disk. Deduplicate unchanged objects; do not upload a full warehouse after every receipt. Agree retention before deleting any evidence or backup. Request ledgers and current fencing generation must survive a restored historical bundle.
- **Modeling:** SQLMesh plans/model versions and intervals stay distinct from ingestion checkpoints. Batch new facts, model once per successful batch, and restate only affected label/date intervals plus downstream dependencies once correctness is demonstrated against the current full-restatement baseline. MotherDuck is the SQL execution/storage service; it does not supply the entire pipeline or our writer/budget protocol.
- **Runner:** retain the portable Linux container. Prefer Cloudflare orchestration and Containers if the account plan and measured resource envelope fit. A standard GitHub-hosted runner is a potential zero-runner-fee bridge for this public repository, but needs the same durable state/fencing and private artifact protections; concurrency groups or Actions caches are not sufficient. Do not silently switch provider or enable a schedule.
- **MotherDuck:** retain Lite as the chosen target. Verify account setup, region, post-trial plan, no-card cutoff, pinned adapter compatibility and state transactions with a tiny synthetic pilot first. Dedicated PostgreSQL state remains a candidate, not a provisioned dependency. Durable local state is acceptable only on a persistent single-runner host with proven recovery; an ephemeral container filesystem is insufficient.

Pricing references checked December 11, 2026 (not an account usage or billing audit): [MotherDuck](https://motherduck.com/docs/about-motherduck/billing/pricing/) lists Lite at $0 platform fee with 10 GB storage and 10 Pulse CU-hours/month included, with overages for billing-enabled use. CU-hours are resource consumption, not runner wall time. [R2](https://developers.cloudflare.com/r2/pricing/) includes 10 GB-month, 1 million Class A and 10 million Class B operations; allowances are shared account usage, not a per-project budget. [Cloudflare Containers](https://developers.cloudflare.com/containers/platform/pricing/) requires the $5/month Workers Paid plan, with included usage and resource overages; orchestration has its own usage. [GitHub Actions](https://docs.github.com/en/actions/concepts/billing-and-usage) standard hosted runners are free for public repositories, subject to limits/terms. No guaranteed $0 total is established. Existing subscriptions, account-wide usage, storage retention, source request demand and enforced cutoffs must be checked before activation. No paid research/API calls, upgrades or remote benchmarks are authorized by this plan.

## Blocking gaps and ordered implementation

| Order | Deliverable | Acceptance before activation |
| --- | --- | --- |
| 1 | Daily run planner and run receipts | UTC boundary/finality handling; missed-day continuation; fixed per-run and lifetime caps; retries keep their identity; no source requests in planning; record requests, bytes, runtime, rows, backlog and coverage separately. |
| 2 | Long-lived incremental history | Replace the eight-source/31-requested-day composition ceiling with a reviewed append/partition contract, without weakening existing guards. Synthetic history crosses both limits; duplicates, late corrections and token/service changes preserve canonical totals and exact distincts. Immutable revisions remain reproducible. |
| 3 | Export scaling | The current five-day public JSON is approximately 4 MiB uncompressed. Measure compressed transfer size, browser parsing and filter latency at 30/90/365 synthetic days; use bounded shards and lazy loading. Keep full-precision amounts, unknowns and reported/inferred evidence boundaries. Do not extrapolate current bytes/row as a production forecast. |
| 4 | Durable remote recovery and writer coordination | Prove R2 round-trip; durable generation/budget authority; stale worker rejection at every mutating stage and publication; no competing warehouse writers after lease loss; no SQLMesh interval advances beyond durable facts. Test host loss, both-store restore, ambiguous requests and interrupted promotion. Keep C-REC1 open until remote acceptance is met. |
| 5 | MotherDuck compatibility and cost envelope | User creates account securely; select no-card Lite after trial and verify cutoff. Tiny synthetic connection/SQLMesh/relabel/restart check, then compare audited retained data to local baseline within explicitly approved limits. Record provider compute separately from runner time. No credentials in chat/Git. |
| 6 | Supervised daily run, then unattended activation | One real bounded run, a failed run retaining last-good output, a rerun with unchanged counts, and a restore/replay. Configure alerts/stale state, exact source scope and account-aware resource caps. Approve a concrete cost envelope before any paid provisioning. |

The first implementation slice is the provider-neutral daily planner and accounting/telemetry contract, tested synthetically. It can proceed before cloud account setup. Backlog catch-up and historical relabels get separate caps so they cannot consume the entire daily refresh budget. Daily catalog retrieval uses cached/conditional fetch where supported; candidate changes remain distinct from approved mappings, and stale catalog dates are not renewed by pipeline runs. Broader label research is queued rather than invoked on every payment.

## Publication and failure policy

Promote only an audited, minimized, immutable release. Enforce nondecreasing coverage for the same scope, conservation and exact distincts, valuation/attribution provenance, schema compatibility, browser smoke and post-deploy readback. Explicit corrections can reduce counts only with a recorded revision reason and regression validation. Keep last-good data on failure; show stale/partial status, never substitute zero. Automatic publication is not yet enabled: it requires the same credential, artifact, fencing and release gates as the manual process. Code changes retain the three final-head CI gates; routine data runs use a pinned reviewed image and data-specific validation, without rebuilding the image or rerunning every synthetic test for every receipt.

## Learning references

[Rollout walkthrough](PIPELINE_ROLLOUT.md), [local ownership/recovery](LOCAL_PIPELINE.md), [backend decision](BACKEND_DECISION.md), [runner/benchmark contract](RUNNER.md), [system diagrams](ARCHITECTURE.md), and [publication runbook](PUBLIC_DEPLOYMENT.md). This plan extends those sources; it does not claim cloud provisioning, scheduling or remote recovery is complete.


## Implemented planning interface

`python -m analytics.daily_plan --as-of 2026-12-11T04:17:00Z --scope-sha256 REVIEWED_64_HEX_DIGEST --budgets PATH_TO_REVIEWED_CAPS_JSON --pending-day 2026-12-01` performs no network or database access. The caps file must contain `fresh`, `reconcile` and `backlog`, each with nonnegative integer `rpc`, `logs` and `receipts` caps. There are no implicit request allowances. Returned caps apply to the entire lane, not each day.

The same UTC target day/scope produces the same run ID. Changed caps or pending selections change the content digest, not the ID: a future durable run registry must reject differing content for an existing run and must not recreate consumed allowances. The planner itself is not that registry, a scheduler, a finality proof or an execution permit (`executionAllowed: false`). Pending dates are supplied from trusted coverage state, never inferred from missing chart bars. Next implementation: persist run receipts and connect plans to the existing independent budget authority, with crash/retry tests before activation.

Pass `--register-local .local/daily-runs.sqlite` to persist a plan on the local runner. Identical retries reopen the same record. Changed content for an existing run fails before output. Keep this registry outside Git. Budget consumption, telemetry, and restore fencing still require integration with the independent authority.

For an existing coordinated campaign, use `python -m analytics.pipeline --coordinator .local/continuity/PIPELINE register-daily --as-of TIMESTAMP --budgets CAPS.json`. Under the local writer lock it checks checkpoint continuity, derives scope from the campaign ID, binds the record to the authority ID, and refuses totals above remaining lifetime caps. Registration leaves request counters untouched and grants no execution authority. The existing campaign runner still needs per-lane enforcement and calendar-to-block dispatch before scheduling.

Phase 0 adds a private evidence index via `python -m analytics.usage_history --database .local/usage-history.sqlite --manifest PATH`. It retains per-manifest coverage and exact canonical facts. The next slice connects indexed history to SQLMesh and a reconciled aggregate export. This index makes no acquisitions or publications.

Usage rollout prioritizes filling forward from the November 18–22 baseline and proving hourly refresh before pre-November 18 backfill. The offline hourly planner selects the previous complete UTC hour as a half-open interval. Finalized block resolution, dispatch caps, and audited publication precede scheduling.

The hourly boundary resolver requires a finalized block at or after the exclusive end, counts each lookup against the fresh RPC cap, and calls the reservation hook before dispatch. Synthetic validation proves exact boundary selection and stops before a third request with a cap of two.

The local hourly authority commits lane debits in SQLite before dispatch. Identical retries retain consumed allowance; an ambiguous failed lookup stays charged. Keep this authority outside replay backups.

Guarded campaign dispatch now accepts an hourly reservation hook. It checks the campaign lifetime cap first, then the hourly cap, then persists the campaign charge before sending the RPC. Synthetic tests deny log and receipt dispatch and confirm the campaign counters match actual calls.

Local `analytics.pipeline run-hour` accepts a pinned single-hour campaign on the anonymous Tempo mainnet endpoint. It reserves against both ledgers before source dispatch and verifies exact finalized boundaries through the guarded campaign. The hourly ledger must survive restore; a missing ledger on a started campaign blocks resume. The local trigger is described below.

Supervised hourly replay passed with partial source coverage. The combined projection still needs separate acceptance. The ordinary coordinated batch command rejects sub-day campaigns; use run-hour for hourly scopes.

Initial activation required a persistent local runner to register the next finalized hour under the existing owner lock, retain partial hours for follow-up, and resume the same authority after a forced interruption. Validate one consecutive pair of hours and one interrupted retry before enabling the trigger. Keep dashboard promotion behind the existing audit and last-good release checks.

The local hourly cursor processes prepared coordinators named by UTC hour. A SQLite writer transaction covers dispatch, historical indexing, and cursor advance. Failed callbacks retry the same prepared coordinator; partial coverage is retained per indexed hour for follow-up. Automatic preparation now handles the next contiguous coordinator.

The [local launchd trigger](EVIDENCE.md#usage-map-verification--2026-12-14) runs at minute 12 each hour. The local cursor automatically prepares each hour from a pinned anonymous Tempo mainnet template and explicit lane caps. It retains boundary debits and immutable resolved bounds, uses the existing campaign authority for acquisition, and advances only after private history indexing. Hours with no verified receipts retain source coverage without creating a zero-payment warehouse publication. Keep the cursor, boundary ledger and campaign authorities on persistent storage outside rollback copies.

## Hourly discovery scope change

The approved transition starts with December 14, 2026 at 20:00 UTC. The same local launchd job runs at minute 12, advancing one completed UTC hour per successful callback. The active runner uses [broad native discovery](CAMPAIGN_INGESTION.md#broad-mpp-discovery), 1,750-block windows and four-receipt batches. Keep the existing per-hour campaign limits of 200 RPCs including six log requests and twelve receipt requests. Boundary resolution retains its separate 72-call cap. Reconciliation and backlog lanes remain at zero. Keep pending candidate identities in private manifests and never treat cursor progress as verification completeness.

To audit, read the loaded job's working directory and arguments, confirm the pinned revision and template, and compare the next cursor hour to the last completed hour. Verify query scope, discovery review and candidate minus verified counts against immutable manifests. Inspect both ledgers before retry. Never replace a prepared hour or roll back consumed allowances. Keep the saved prior template for comparison only. A fallback applies to unprepared hours with an explicit scope break. The public release and historical backfill are separate decisions.
