# Current state

2026-12-08: authorized [public aggregate dashboard](https://tempo-mpp-observatory.msilb7.workers.dev/) deployed and read back successfully through Cloudflare Static Assets. [PR #11](https://github.com/MSilb7/tempo-mpp-dashboard/pull/11) contains the exporter, separate public UI and deployment client, stacked on pending PR #10. Release code `cf03d23` passed [browser, offline pipeline and network-disabled container CI](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/48163843480); local validation passed three exporter tests, 49 Node tests and eight Chromium tests. Served JSON matches the reviewed release byte-for-byte; headers, private-path 404s and rendered totals/window/cadence controls pass. Private role/tool/funding assertions and identity/provenance references are excluded. This is a frozen selected sample, not a live or complete feed. No paid tests, new acquisition or cloud analytics backend. Next: review PR #10 then #11, preserving the stacked dependency; separately plan bounded refresh/cloud execution. [Release runbook](PUBLIC_DEPLOYMENT.md).

2026-12-08: [PR #10](https://github.com/MSilb7/tempo-mpp-dashboard/pull/10) implements automated synthetic browser acceptance, with seven passing local Chromium tests and 46 passing existing Node tests. The separate `dashboard-browser` CI job covers filters, totals, funding evidence separation, provenance, exact multi-token formatting and narrow layout; a negative control verifies rejection of a misrendered inferred-paid label. [Browser runbook](DASHBOARD_TESTING.md) owns setup and boundaries. [C-UI1](compounding/2026-12-08-2000.md) stays OPEN until final CI and reviewed merge. Live evidence stays private; no paid tests or runtime application changes.

2026-12-08: [PR #9](https://github.com/MSilb7/tempo-mpp-dashboard/pull/9) introduces the [daily zero-discrepancies loop](CONTINUOUS_QUALITY.md), canonical improvement queue and selector; its final checks and merge state are the acceptance record. Review requires queue keys in PR titles for selector visibility, isolated validation and inspection of receipts in open PRs. The loop checks synthetic behavior, explores rotating edge cases and repairs up to three safe findings through draft PRs; no automatic merge, live acquisition or paid tests. The [initial browser-CI gap](compounding/2026-12-08-2000.md) remains OPEN, so zero discrepancies is not claimed. The local daily 06:00 New York scheduler is ACTIVE; first execution remains unverified. Scheduler execution and setup review are recorded separately from this portable contract in [quality receipts](quality/README.md).

2026-12-08: dashboard/private-preview implementation and review fixes **merged** in [PR #8](https://github.com/MSilb7/tempo-mpp-dashboard/pull/8). Its final-head [CI run](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/48142716231) passed offline validation and the network-disabled container tests/eval. Review blocks directory listing when the index is missing and preserves separate wallet-membership/history-assumption provenance in the projection and UI. Synthetic rendered evidence separation passed; local validation passed 65 Python tests, 26 Node tests and 20 eval checks. See [dashboard testing](DASHBOARD_TESTING.md). No new live requests, cloud deployment or paid tests. Older dated entries below describe their historical scope, not outstanding merge status.

2026-11-30: the combined wallet-funding, role/tool SQLMesh attribution and durable FIFO work has passed local review and offline validation: 61 Python tests, 23 Node tests and 18 system eval checks. Review fixed self-transfer lot reordering and rejects complete-history assumptions across wallet-membership gaps. Review and remote/container acceptance are tracked in [PR #7](https://github.com/MSilb7/tempo-mpp-dashboard/pull/7); its final-head CI checks are the authoritative remote validation record. See [spend runbook](SPEND_ATTRIBUTION.md), [plan](SPEND_IMPLEMENTATION_PLAN.md) and [evidence](EVIDENCE.md). Live evidence stays private. The prior PR did not implement browser integration; the current dashboard slice above addresses that acceptance gap. USD valuation, supported refund/conversion adapters and account adoption remain pending.

## Integrated spend and funding work — 2026-11-30

Wallet checkpoint `cd04aea` was cherry-picked as `309ac6c` on `codex/spend-attribution`, excluding the unrelated seeded-experiment parent. Local implementation now combines movement-level role/tool assertions, historical correction/retraction and SQLMesh marts with versioned wallet-funding policies and conservative FIFO allocations. [Runbook](SPEND_ATTRIBUTION.md) and [implementation plan](SPEND_IMPLEMENTATION_PLAN.md) own behavior and remaining work. User/operator reports and inferred funding remain distinct. No live-history completeness was assumed; USD valuation, verified refund/conversion adapters, account cohorts and dashboard integration remain pending. Local review is complete; [PR #7](https://github.com/MSilb7/tempo-mpp-dashboard/pull/7) tracks merge and remote CI acceptance.

## Selected v1 backend — 2026-11-20

MotherDuck Lite is selected, retaining SQLMesh/DuckDB SQL and local DuckDB development. The connection adapter, portable container definition and opt-in synthetic benchmark harness are implemented; see [runner setup and limitations](RUNNER.md). Remote configuration/guards are tested offline, but actual MotherDuck/PostgreSQL compatibility remains unverified; container build and network-disabled smoke passed CI. No provisioning or remote benchmark occurred. Managed PostgreSQL state remains an optional configuration with no provider selected.

Target MotherDuck spend is $0/month: daily refresh, bounded history and batched backfills, with approval before paid use/upgrades. Verify free-tier cutoff before unattended execution; environment opt-ins are not billing controls. Before a larger MotherDuck subscription, compare a small persistent-disk VM running ordinary DuckDB/SQLMesh, including backups and operations. DuckLake is a later fallback. [Backend decision](BACKEND_DECISION.md) owns acceptance and portability requirements. Review and CI acceptance are tracked in [PR #3](https://github.com/MSilb7/tempo-mpp-dashboard/pull/3); real remote connectivity remains a separate acceptance step.

## Onboarding and cloud readiness

[Start here](START_HERE.md) runs ingestion, repeat import and historical labeling entirely offline; [system diagrams](ARCHITECTURE.md) show current boundaries and proposed cloud deployment. Cloudflare authenticated account/R2/D1/Workers read probes succeeded on 2026-11-18; those probes provisioned nothing; the separate static release above is now deployed. See [Cloudflare readiness](CLOUDFLARE.md). A side-chat convenience sample found nonzero client fingerprints in 5/14 selected MPP payments, but established originating interface in 0/14; this is research evidence, not a population estimate or implemented resolver.

## Current checkpoint work

Durable bounded acquisition now registers fixed windows in SQLite, checkpoints discovery and verified receipt batches, and imports them through SQLMesh. It resumes after interruption and supports overlapping jobs or explicit observation-key rescans without duplicating canonical payments. Requested/empty/pending windows remain visible in the checkpoint ledger; imported discovery provenance travels into publications. See [ingestion and recovery](INGESTION.md). Implementation and review are tracked in [PR #2](https://github.com/MSilb7/tempo-mpp-dashboard/pull/2); PR #1 is the preceding baseline. That checkpoint implementation did not perform live acquisition or cloud deployment; subsequent bounded live checks are recorded below.

## Implemented

- Bounded read-only receipt ingestion: at most 100 transaction hashes and 20 native TIP-20 tokens, expected-chain/finality checks, block membership/hash checks, final canonical-hash rechecks, bounded retries/timeouts/response sizes.
- MPP v1 decoding with absent, non-MPP, malformed and future-version outcomes.
- Adjacent matching Transfer/TransferWithMemo events merge with both source indexes retained. Repeated equal payments remain distinct; unpaired memo events abort accounting.
- Per-token integer totals; mint/burn excluded from gross transfer volume. Receipt normalization leaves payment roles unknown. Sourced role/tool assertions and funding allocations are now separate analytics layers, never promoted into chain facts.
- Anonymous REST discovery over fixed block bounds with cursor/page limits, token filtering and fail-stop on payment/auth/quota errors. Four new tests bring the suite to 17.
- [Data platform plan](DATA_PLATFORM.md) recommends Tempo REST/RPC, local-to-R2 evidence/Parquet storage, user-selected SQLMesh + DuckDB modeling and compact dashboard serving. Includes temporal extensible attribute/relationship design; not a deployed warehouse.
- [Metric contract](METRICS.md) specifies identity, thresholds, valuation, rolling versus calendar cadence, growth accounting, censored history and segmentation. The first daily/rolling category models are implemented; broader analytical metrics remain to be built.

- Local analytics: native incremental enriched-transfer and daily models, FULL rolling-seven-day model, durable label-change queue, source/effective-date validation, idempotent restatement/resume, conservation audits and atomic publication. See [analytics runbook](../analytics/README.md). Both isolated synthetic and verified-snapshot warehouses are supported; no cloud deployment.

- Verified-snapshot loader: offline replay through the Node canonicalizer, immutable snapshot copies, acquisition/observation links, canonical movement keys, checked decimal amounts, source-mode isolation and resumable SQLMesh builds. Only positive MPP-v1 ordinary transfers enter the primary metrics; all other selected movements remain evidence. Outputs explicitly disclaim complete block/day/rolling coverage.
- Raw client fingerprints now survive SQLMesh; interface remains unknown with absent/unresolved states and unknown-attribution counts/volume. Expanded interface/intermediary/service/SDK scope is recorded in PRD, METRICS and DATA_PLATFORM.

## Framework and paid-source discussion

User selected SQLMesh with DuckDB, prioritizing frequent historical label backfills, AI-assisted development and learning SQLMesh over dbt familiarity. [Framework decision](MODELING_DECISION.md) supersedes the dbt-leaning recommendation. Use native SQLMesh models; build only domain-specific ingestion/label logic ourselves. Source-data-only label changes need explicit affected-interval restatement, not an assumption that model-code change detection handles them. SQLMesh 0.236.4 + DuckDB 1.5.6 is installed in `.local/venv`, with pinned transitive dependencies in `analytics/requirements.lock.txt` (Python 3.13). User remains open to MPP-funded acquisition; no account/spend cap specified and no paid access enabled.

## Next steps

1. Integrate reviewed tool/role, valuation and account-event inputs plus the reviewed funding interface; build the synthetic milestone/cohort acceptance cases in ADOPTION_CONTRACT.md. Reconcile provider completeness before claiming range coverage. Add adaptive dense-window acquisition and distributed checkpoint persistence as scale requires.
2. Extend the connected analytics layer beyond checked DECIMAL(38) limits as needed, and optimize conservative full-span snapshot restatements. Extend narrow category labels to temporal attributes/relationships, explicit supersession/retractions and conflict resolution; retain the tested source-change restatement workflow.
3. Build/test the metric contract with synthetic multi-period histories before exposing charts. Resolve initial history, freshness, valuation and spend-tier policies; no invented budget.
4. Measure sample throughput/storage before broad backfill or Cloudflare provisioning. Evaluate cryo only with throttled bounded compatibility checks; hosted SQL currently returned 402.
5. Design the user-required cloud execution for the entire pipeline (Cloudflare preferred; evaluate cloud container compute for SQLMesh/DuckDB). Build the reviewed public-code client reference/discovery workflow, preserving payment-tooling versus interface roles, then evidence-aware serving and minimal dashboard controls. Revalidate virtual-address/guarded-transfer support before expanding normalization.

## Validation

Adapter/runner review: 23 Python and 19 Node tests pass; offline ingestion, demo JSON, JavaScript syntax and diff whitespace checks pass. MotherDuck/PostgreSQL calls were mocked only. Container build/smoke passed [CI run 44869402477](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/44869402477), including network-disabled execution. No Docker/Podman runtime is available locally. See [runner acceptance steps](RUNNER.md).

Checkpoint review adds nonblocking, read-only status inspection and sanitized RPC URL errors, with regression tests. Checkpoint validation passed 19 Node and 16 Python tests; the adapter follow-up now passes 22 Python tests. The PR and its final CI run are the remote verification record.

Durable-checkpoint follow-up: 19 Node and 14 Python tests pass, including hard process exit after publication, discovery/acquisition/import interruption, overlap and explicit rescans, empty/pending coverage, metadata validation, source/reorg rejection and snapshot corruption. Live acquisition was not run. Documentation links, CLI help, offline fixture generation, JSON/syntax and whitespace checks passed.

PR review: fixed stale label/aggregate publication gaps and repository-root preview exposure. Local validation now includes 9 Python and 17 Node tests. A read-only GitHub Actions workflow runs dependency installation, synthetic tests and the offline walkthrough on PRs and `main`; consult its run for remote status.

Onboarding follow-up: new offline walkthrough passed in fresh warehouses, including byte-identical repeat publication and label/backfill/resume. All 17 Node and 7 Python tests passed again; documentation file links, demo JSON, app syntax and diff whitespace checks passed. Diagrams are Mermaid source (not render-tested).

Snapshot follow-up: 7 Python tests pass (3 existing plus 4 snapshot integration tests); 17 Node tests pass. Verified exact reruns, overlapping selections, later observations, earlier/later history, source-only labels on imported fingerprints, population filtering, >JS-safe integer precision, empty MPP populations, altered metadata, conflicting canonical evidence, decimal overflow, mode isolation and failed-publication resume. Saved live sample in ignored `.local/live-analytics`: six retained movements, one primary MPP payment; exact reimport leaves publication bytes unchanged. No new RPC or paid requests were needed. Snapshot replay is an as-acquired consistency check, not fresh finality verification.

Python integration suite passed (3 tests), including actual SQLMesh source-only restatement: two historical payments / 500 atomic units move from unknown to web_search; January 9 rolling tail updates; raw facts, total volume and unaffected days remain unchanged. Duplicate delivery, conflicts, later effective-date changes, injected publication failure/resume and stale-metric publication rejection pass. `pip check` passes. Demo is retained in ignored `.local/sqlmesh-demo/`. The pinned stack emits a non-fatal dateparser deprecation warning on Python 3.13. No paid/network acquisition was used for analytics tests.

`node --test test/*.test.mjs` passed (17 tests). Offline ingestion, demo JSON parsing and JavaScript syntax checks passed. Committed-code test fixtures are synthetic. Live anonymous probes: SQL indexer returned 402 (stopped, no payment); transfers REST returned 200; RPC chain ID matched. New discovery CLI found two candidate transactions in a fixed two-block sample; receipt CLI verified both into six canonical movements. Local snapshots remain ignored in `.local/` and are not publishable fixtures. This validates a small sample, not history completeness or indexer scale. No paid jobs, private records or transactions were used. Production browser validation remains outstanding; UI unchanged.

The initial ingestion/SQLMesh implementation and review are tracked in [PR #1](https://github.com/MSilb7/tempo-mpp-dashboard/pull/1). The walkthrough targets `main` for the merged result. No deployment or cloud provisioning is included.

## System eval — 2026-11-21

Added a deterministic offline end-to-end acceptance eval through real discovery/receipt parsing, checkpoints, SQLMesh and audited publication. Structured results, golden totals, rerun/overlap checks, label recovery and HTTP 402 rejection are covered. CI runs the eval locally and in the network-disabled container; [PR #4](https://github.com/MSilb7/tempo-mpp-dashboard/pull/4) records final check and merge status. Review validation passes 28 Python tests, 19 Node tests and all 14 system checks. See [evaluation and improvement loop](EVALUATION.md). No live canary or autonomous repair agent is enabled.

## Known-case live validation

A bounded free REST/RPC run around a user-supplied finalized transaction now passes discovery, receipt parsing, checkpoints, SQLMesh and local publication. Separately selected related provider receipts were verified and imported with explicit operator-reported linkage. Exact reruns and overlapping-range imports preserve metrics. Private receipts, expectations and a replay report remain in ignored `.local/known-job/`; none are publishable fixtures. A synthetic funding/provider-leg regression preserves the accounting lesson without acquired identifiers or values. No cloud deployment or paid job was run.

[PR #5](https://github.com/MSilb7/tempo-mpp-dashboard/pull/5) records review, final CI and merge status for the synthetic funding/provider regression. Private evidence remains outside Git.

## Confidence and adoption work — 2026-11-30

Current objective: [decoding confidence gate](DECODING_CONFIDENCE.md) before further acquisition scale. The bounded free run and independent decoder/model reviews are complete; live evidence remains ignored and private. The 2,563-block request hit its discovery budget and remains pending, not covered; a separate 161-block selection completed. Provider completeness remains unproven. [Adoption contract](ADOPTION_CONTRACT.md) now specifies USD/count/address measures, economic roles, weekly growth/signup cohorts, flexible milestones and trial/retained/paid paths. Funding decoding remains a separate workstream; planned FIFO consumes an explicit versioned interface. These adoption models are not implemented in the current category marts.

[PR #6](https://github.com/MSilb7/tempo-mpp-dashboard/pull/6) records the audit/adoption review, final CI (including the network-disabled container eval) and merge status.

## Wallet funding addition

A local [wallet funding report](WALLET_FUNDING.md) analyzes verified all-movement snapshots with temporal wallet membership and separately sourced purposes. The [provisional paid-MACH classifier](MACH_CLASSIFICATION.md) was checked against 202 mints: ten matches across nine wallets, including two reported purchases; one confirmed claim and one operator-confirmed refund do not match. All four labels are from one wallet. Classification is opt-in, low-confidence and time-bounded; nonmatches remain unknown. Live evidence and customer associations remain ignored locally. [Handoff](WALLET_FUNDING_HANDOFF.md) defines interfaces and the boundary with the SQLMesh attribution workstream.

## USDC.e and token coverage

[Expanded token coverage](TOKEN_COVERAGE.md) adds USDC.e, MACH, pathUSD, OUSD and USDT0 under an exact-address registry, with a trusted-source refresh and 41 additional official-list assets queued for review. Five USDC.e memo matches revealed two credit-funded customer candidates behind a shared settlement payer. Four verified wallet-history batches yielded 400 selected wallet movements; all four discovery directions were capped, with resumable cursors saved locally. No exhaustive coverage, confirmed withdrawal count, new deployed monitor or automatic token approval is claimed.


Wallet-funding checkpoint `cd04aea` is integrated locally, excluding its seeded-experiment parent. See [handoff](WALLET_FUNDING_HANDOFF.md). Combined-main validation and SQLMesh attribution integration follow in this worktree.
