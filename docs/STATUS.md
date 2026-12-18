# Current state

**December 18 UTC** The AIsa circular funding caveat is staged for both dashboard views. Gross counts and volume remain unchanged.

**December 18 UTC** [Registry 93](https://github.com/MSilb7/tempo-mpp-dashboard/pull/93) verified at midnight UTC. [Seven additional probable services](REVIEWED_IDENTITIES.md#service-evidence) await hourly activation. Verify the next accepted registry digest and rerank unknown IDs on those same observed hours.

**December 17 UTC · [Cloud cohort watcher](CLOUD_COHORTS.md).** The cloud watcher checks the accepted archive and private reviews every five minutes. Initial readback matched 20,506 movements in 26 observed hours. One complete day, no independently reviewed customer charges. The local adapter is an offline alternative.

**December 16, 2026 · [Reviewed identities](REVIEWED_IDENTITIES.md).** The attribution change is staged in source. Existing History totals remain independent. Check release evidence before assuming either runtime has adopted it.

**December 16, 2026 · [Private cohort adapter](COHORT_ADAPTER.md).** Production build integration and an optional review watcher are implemented. Only invented inputs have been tested. Live review evidence and complete broad history remain unverified.

**December 16 · Payment lineage.** The dashboard source discloses incomplete payment lineage above both Overview and History. The limitation remains open and investigation is paused. Counts and volume are unchanged.

**December 16 UTC · [History and recovery](HISTORY.md).** The initial hosted History release for #83 passed daily versus hourly reconciliation for 32 audited hours. Data remains provisional. Keep the local backlog separate from live scheduling. Use the capacity check before local index promotions. Recovery may reuse a neighboring block boundary only after verifying both sides. A failed local range stays pending.

**December 16 UTC · [Historical partitions](HISTORY.md).** History covers audited broad hours. Overview retains recent attribution. The initial local replay reconciled 18 prior broad hours and a 969-receipt gap hour. Use the new bundled reader and the two guarded pointers. Earlier static instructions are superseded.

**December 16 UTC · [Free RPC recovery](EDGE_USAGE.md).** After two throttles, separate hourly data boundaries from recovery attempts. Permit one closed hour per wake. Retry counters and effective delay are in private control stats. Tests cover provider cooldowns, request accounting and accurate publication while behind. Preserve the cursor and never race an active lease.

**Live December 15, 2026.** [Hourly release and rollback](PUBLIC_DEPLOYMENT.md#hourly-cloud-release) verified with 295 of 295 discovered receipts for 13:00–14:00 UTC. Public coverage rolls up to 24 hours and omits minute detail. The 06:00–13:00 UTC gap remains unmeasured. Check current coverage on the live site. Keep the legacy static publisher disabled.

**December 15 cloud cutover.** [Hourly Worker operations](EDGE_USAGE.md) supersedes the earlier device schedules. Local discovery, verification, history, refresh and publication remain paused. Keep free RPC, all-native discovery and the SQLMesh parity gate. The private schedule and public promotion have separate acceptance checks. Inspect control.json and the actual hosted UTC range for current status.

**December 15, 14:10 UTC** · [UI release verified](PUBLIC_DEPLOYMENT.md#recipient-and-time-controls) at desktop and phone widths. The earlier automation activation below predates the pause. Data still ends at 06:00 UTC. Reconcile the publisher checkout and hosted pointer before restarting.

**Earlier activation check · 06:29 UTC, December 15.** The two additional local five-minute jobs are loaded. The first production tick checked 27 manifests and skipped a duplicate release. The historical job verified all 548 candidates from November 18 at 02:00 UTC, using 12 initial, 74 replayed and 462 new receipts. The first three hours now total 1,443. The hourly hosted release task is scheduled on this device. Verify actual publication with [the release procedure](PRODUCTION_USAGE.md#hourly-hosted-promotion). The first scheduled promotion remains to be observed.

## Broad Usage is live · December 15, 2026

[First hosted v6 release](PUBLIC_DEPLOYMENT.md) verified through 06:00 UTC. The local 13-hour expansion passed after both missing hours were rescanned. [Operations](PRODUCTION_USAGE.md) covers jobs, private review reports, accepted versus hosted pointers and rollback. Read the following entries as earlier checkpoints.

## Production warehouse · December 15, 2026

The [central warehouse](PRODUCTION_USAGE.md) loaded 23 manifests and reconciled the first recent nine hours to all 5,236 eligible movements. The v6 candidate passed the offline guard and mobile and desktop loopback checks. Publication and scheduling are separate gates. The older prefix gap applies to the original source warehouses only.

## Activity over time

December 15 follow-up · Time zone moves beside Group chart by in Filters. Apps and tools explain unmatched identifiers alongside coverage. The combined UI release passed hosted checks. This follow-up changes no model, acquisition job or mapping.

December 15, 2026 · The serving UI supports totals, apps and tools with bars or lines. Local time applies to intraday labels. Calendar selections retain UTC boundaries. [Deployed and verified](PUBLIC_DEPLOYMENT.md#activity-charts) at desktop and phone widths on the 13-hour release. Choose Day in Filters to enable app grouping on short releases. Coordinate promotion with [hourly operations](https://github.com/MSilb7/tempo-mpp-dashboard/pull/73).

Next, review the five highest-volume unresolved server fingerprints and the five most frequent unmatched client fingerprints by movement count. Separate absent identifiers from registry gaps. See [sample evidence](EVIDENCE.md#activity-identity-coverage) and [proposed mapping updates](TECHNICAL_DESIGN.md#activity-breakdowns).

## Release readiness · December 15, 2026

[Replay and release checklist](BROAD_REPLAY.md). At 05:50 UTC both private verification queues were clear. For the nine consecutive broad hours ending 05:00 UTC, 5,236 receipts replayed, 108 in original warehouse publications and 5,128 supplemental. The hosted JSON still matches the November 18–22 release. Next, build a separate recent broad projection with receipt-level reconciliation and provisional interval support.

## Broad restart · December 15, 2026

Both existing queues cleared. The [first broad historical hour](EVIDENCE.md#broad-restart--december-15-2026) completed privately. The separate cursor in ignored `.local/broad-history-nov18-30` points to November 18 at 01:00 UTC. Its original manifest reports 12 verified. The adjacent supplement and replay log account for all 450. Keep the hourly worker running. No recurring historical scan or release was enabled.

## Adaptive drain · December 14, 2026 ET

The [free worker](FREE_VERIFICATION.md#adaptive-rate-control) now ramps up after clean passes and backs off on provider congestion. The first adaptive pass completed 1,000 receipts, including the remaining 672 of the newest 684. Through 03:00 UTC December 15, 2,714 hourly and 34,014 retained transactions remained pending after this pass. Read current status before acting. Keep new historical discovery paused until both queues and freshness checks pass.

## Free verification · December 14, 2026

The [supplemental worker](FREE_VERIFICATION.md) is active locally every five minutes. The first four staged runs verified 2,000 pending receipts. Offline replay through the 01:00 UTC December 15 hour found four consecutive broad hours at 100% of discovered transactions. Across the pilot and eight cursor hours 3,042 remained pending. The ten retained November campaigns add 34,014 pending after overlap replay. All 37,056 are queued for verification. These are point-in-time counts. Inspect the private status for current coverage. Keep historical discovery paused until the [resumption checks](FREE_VERIFICATION.md#resume-history) pass. The five-day public release and original campaign budgets remain unchanged.

## Backfill readiness · December 14, 2026

Historical work remains paused. On resumption, [inspect each manifest](CAMPAIGN_INGESTION.md#check-search-scope-before-backfill) and include previously targeted windows in the broad scan plan. The November 18–22 public sample and November 23–30 daily campaigns were targeted. Include November 18–30 in the broad rescan plan. The first broad hour after cutover produced 603 candidates, 12 verified and 591 pending. Preserve those candidates separately from the two earlier targeted hours. No new acquisition or public release is part of the scope flag change.

## Broad MPP discovery · December 14, 2026

The [supervised pilot](EVIDENCE.md#broad-discovery-pilot--december-14-2026) found 1,451 candidates versus 751 with the earlier filter. Only 12 were verified. The [hourly template](PRODUCTION_REFRESH.md#hourly-discovery-scope-change) now selects all native v1 tokens and any fingerprint from the December 14 20:00 UTC hour forward. Existing allowances are unchanged. Preserve pending work. Historical backfill is on hold and the public dashboard stays on its five-day release. Next, quantify the verification backlog under current caps and design a separate comparable projection before resuming historical expansion.

## Usage coverage and documentation · December 14, 2026

The [production map](ARCHITECTURE.md) distinguishes verified private backfill from released Usage. December 14 public JSON readback matched the [November 18–22 release](PUBLIC_DEPLOYMENT.md#five-day-composition-release--2026-12-11). November 23 private evidence and the supervised hour below supersede earlier planning notes. The local launchd trigger at minute 12 completed one private run and advanced the cursor to December 14 at 19:00 UTC. This observation does not establish continuing health or complete history. Check [refresh gates](PRODUCTION_REFRESH.md) before advancing runtime claims. The next daily quality review should record the [map checklist](PIPELINE_MAINTENANCE.md#daily-review-and-automated-checks).

The [population expansion](compounding/2026-12-14-1450.md) remains open. The current campaign can miss transactions before attribution. A synthetic payment outside both the token list and known fingerprints now passes broad import. Provisional day labeling and preserving the comparison release are required for future promotion.

## Dashboard address drilldowns

Address drilldowns are deployed and verified. Public tool rows reuse the approved five-day recipient aggregates. Payer rankings require the explicit [localhost app/tool mode](CLIENT_SERVER_ANALYTICS.md#run-the-private-apptool-view). The public schema and JSON bytes are unchanged. See the [release record](PUBLIC_DEPLOYMENT.md) and [PR #58](https://github.com/MSilb7/tempo-mpp-dashboard/pull/58).

## Address drilldown preview

The approved [address drilldown interaction preview](CLIENT_SERVER_ANALYTICS.md#approved-address-drilldown-preview) covers public recipients, private payers, separate evidence/comparison panels and Largest payer share. The synthetic preview remains the design reference for the deployed interaction.

## Offline daily planner

`analytics.daily_plan` now produces deterministic UTC daily plans with separate fresh/reconciliation/backlog caps, oldest-first bounded backlog and a stable run ID plus content digest. Four synthetic tests cover UTC/year/leap boundaries, retry identity and invalid limits. It never dispatches or grants budget authority. Persistent run receipts, runtime enforcement and cloud activation remain outstanding; MotherDuck account setup is pending.

## Daily production readiness

Daily refresh is the recommended next phase; no schedule or cloud backend has been activated. [Production plan](PRODUCTION_REFRESH.md) records cost references, the eight-campaign/31-day limit, approximately 4 MiB five-day public export, remote recovery/state gaps and ordered acceptance. Next: provider-neutral daily run planning and durable usage telemetry with synthetic tests.

## Multi-campaign publication

The audited offline projection combines November 18–22: 3,400 payments/transactions, 10 distinct payer addresses and $119.210133 nominal USD equivalent. Coverage is partial: 3,400/17,472 discovered candidate receipts verified and 41/85 campaign windows complete. Original three-day totals and attribution are preserved. Replay leaves publication bytes and source request counters unchanged. [PR #52](https://github.com/MSilb7/tempo-mpp-dashboard/pull/52) passed all three final-head CI gates and is deployed as `9f61cedb8f0645e5a316dae2bb9b6e73`. Hosted byte/header, desktop/mobile, new-day filter and funding-boundary checks pass. [Release record](PUBLIC_DEPLOYMENT.md#five-day-composition-release--2026-12-11) pins the revision and data digest.

## Table change subtitles

App, tool and connection tables show changes beneath their metrics. The visualization contract specifies relative, absolute and percentage-point notation for future tables.

## Chart hover dismissal

The hover-dismissal change covers activity, stacked and flow charts. Browser checks exercise movement into blank plot space and preserve keyboard and touch inspection. No model or public data change.

## Population shares and flow inspection

Selected-population share columns and dual-metric Sankey inspection pass synthetic acceptance (56 browser tests and 90 offline tests). No acquisition, attribution, publication schema or funding semantics change. Final-head CI and hosted release will be recorded in the associated PR.

## Cursor inspection and chart sizing

Cursor-anchored chart inspection and viewport-bounded plot sizing pass synthetic acceptance (51 browser tests and 88 offline tests). No data/model/coverage changes. [PR #48](https://github.com/MSilb7/tempo-mpp-dashboard/pull/48) passed all final-head gates and deployed as `fb4d1e4d5fce4ade8eeef50a34ba5fcd`; public data unchanged.

## Public data download

The public dashboard release candidate links to its existing aggregate JSON and documents coverage, acquisition dates, export time and fields. [PR #47](https://github.com/MSilb7/tempo-mpp-dashboard/pull/47) tracks exact-head validation and hosted release verification.

## Legacy campaign migration

The November 18–20 campaign is migrated, recovered into coordinated storage and rerun with unchanged publication bytes and counters (8,703 RPC / 51 log / 3,000 receipt requests). Its exhausted allowance was not renewed. A separate November 21–22 campaign acquired 200 receipts per day (400 total) using 1,274 RPC and 34 log requests, plus 44 separately bounded boundary lookups. Recovery and repeated imports preserve its publication and counters. Coverage is partial: 400/3,564 discovered receipts verified and 19/34 windows complete; all 34 windows queried. This migration did not change public data; the newer multi-campaign release above supersedes that serving limitation. See LOCAL_PIPELINE.md for local operational pointers. Cloud coordination and legacy SQLite migration remain outstanding.

## Compact chart inspection

Compact total-first chart tooltips pass synthetic acceptance (49 browser and 88 offline tests); final-head CI and deployment are tracked in PR #45. Basic activity bars gain readable period/value inspection. Existing public aggregate bytes and funding evidence distinctions remain unchanged.

## Local pipeline recovery — December 10, 2026

Local pipeline ownership and coordinated recovery pass synthetic fault acceptance, including loss of active stores and retry after interrupted restore. Full-suite/container CI and review are recorded in the associated PR. [Runbook](LOCAL_PIPELINE.md) distinguishes the inherited OS lock, independent budget authority and generation-checked restore from unimplemented distributed/cloud fencing. No existing live campaign was migrated or expanded; C-REC1 remains open for remote continuity and legacy migration.

## Stacked-bar tooltip update — December 10, 2026

Whole-date ranked app/tool chart tooltips use matching swatches, formatted and exact USD, keyboard/tap access and viewport bounds. Synthetic acceptance passes 48 browser and 88 Node tests; no models or public data change. Final-head CI and hosted release acceptance are recorded in the tooltip PR.

## Client/server implementation — December 10, 2026

Approved layout is merged in [PR #41](https://github.com/MSilb7/tempo-mpp-dashboard/pull/41) and deployed as `139e61e4c462411e8eed1f8ee2e8fe88`, with business-facing headings, app/tool/connection filters, exact-window aggregates, concentration, top-ten flow and coverage-gated comparisons. All final-head CI gates, eight-asset hosted verification and desktop/mobile acceptance pass. [Release evidence](EVIDENCE.md#app-tool-hosted-acceptance--2026-12-10) records the frozen sample and limitations. See [implementation and limits](CLIENT_SERVER_ANALYTICS.md#implemented-contract-and-deliberate-limits).

Client/server analytics direction captured in [the ontology and delivery spec](CLIENT_SERVER_ANALYTICS.md), with [a concrete design preview](design/client-server-overview.html). Verified one pair per tagged movement, not per transaction; current sample cardinality is descriptive only. Synthetic multi-client/multi-server twelve-payment receipt passes the real decoder. The layout is now approved and implementation is described above; the v5 release is now deployed and verified.

Public tool attribution is **merged and deployed**. [PR #39](https://github.com/MSilb7/tempo-mpp-dashboard/pull/39) merged as `069bcf4` after all final-head CI gates passed. Catalog v2 matches public declared realms and HTTPS service hostnames; pinned SQLMesh facts/daily marts support historical restatement with exact amounts and independent audits. The [SOP](TOOL_ATTRIBUTION.md) defines evidence-to-model links. The existing 3,000-transaction sample preserves $108.129617, with 395 transactions / $25.731748 now attributed and 2,605 / $82.397869 unknown. These are memo inferences, not verified tool calls or complete coverage.

[Hosted acceptance](EVIDENCE.md#public-tool-attribution-hosted-acceptance--2026-12-10) verifies deployment `f90efc1e2b18402481d902863de3a55c` on [the dashboard](https://tempo-mpp-observatory.msilb7.workers.dev/). Remaining work: USD-first unknown recipient research, a durable executable research ledger, and unresolved pipeline recovery/public receipt work (C-REC1/C-PUB1). A source-code gateway-use lead is recorded locally for further primary-source/temporal validation; it has not been promoted into a service label. Traces and later fund routing remain unexamined.

## Labeling next action

The local [address-labeling specification](ADDRESS_LABELING.md) consolidates USD-first priority, mandatory direct GitHub plus basic web search, selective Exa/Parallel escalation and user review. Published pricing and two free Mercator quotes were checked; no paid jobs executed. The specification is merged; a durable executable address-research ledger remains unimplemented. Catalog-backed SQLMesh restatement is now implemented; see [the tool-attribution SOP](TOOL_ATTRIBUTION.md).

2026-12-10 service exploration **deployed and verified** at the [dashboard](https://tempo-mpp-observatory.msilb7.workers.dev/). [PR #37](https://github.com/MSilb7/tempo-mpp-dashboard/pull/37) merged as `c6b3da4` after all three final-head CI gates passed. Expand service/Unknown rows for scoped activity, exact amounts, recipient rankings and concentration. The explicitly authorized v4 export adds public recipient aggregates to the existing frozen sample, preserving original totals/coverage/catalog and excluding payer identities, transaction records and private labels. Deployment `277b6b75cbc6415c92718ee9d27d7acf` passes seven-asset byte/header verification, private-route exclusions and desktop/mobile acceptance. [Hosted evidence](EVIDENCE.md#service-destination-hosted-acceptance--2026-12-10), [contract](PUBLIC_DEPLOYMENT.md#public-recipient-contract-v4--2026-12-10). Mapping research and pipeline recovery remain next; no new acquisition or attribution rules were introduced.

2026-12-10 scheduled-loop audit: the existing daily 06:00 America/New_York heartbeat remains ACTIVE in this chat; its prior December 10 receipt establishes actual execution of the earlier configuration. Updated the saved prompt to match verified post-merge deployment permission and prioritize synthetic recovery/ownership fault exploration while C-REC1 is open. [Loop contract](CONTINUOUS_QUALITY.md#recovery-priority-and-objective-audit--confirmed-2026-12-10) owns scope and evidence requirements. Saved prompt/cadence/chat readback matches; 11 Node and 21 Python focused synthetic recovery checks pass. [Configuration audit evidence](EVIDENCE.md#scheduled-recovery-loop-configuration-audit--2026-12-10) records scope; the next scheduled execution is not yet verified. No duplicate schedule, provisioning or paid tests.

2026-12-10 release workflow: user authorized eligible merged serving changes to continue through the existing static Cloudflare deployment and hosted verification without another prompt. [Merge policy](MERGE_POLICY.md#merge-to-verified-deployment--confirmed-2026-12-10) and [release checklist](PUBLIC_DEPLOYMENT.md#post-merge-release-checklist) own the agent-operated process. No unattended trigger or data refresh was enabled. Pipeline next remains remote budget continuity/ownership and recovery acceptance (C-REC1); MotherDuck/R2 runtime and scheduling remain unprovisioned.

2026-12-10 visualization scope: the [contract](VISUALIZATION_CONTRACT.md) now covers every information display, with per-surface numeric/date, precision, table, state and accessibility acceptance. Agent/design/daily-review guidance points to that source. The [C-DISPLAY1 implementation](compounding/2026-12-10-1500.md) now shares grouped exact formatting across public/local tables, counters and details, with readable UTC dates, semantic headers and keyboard scrolling. Local acceptance passes 101 Node and 39 synthetic browser tests, including separate reported/inferred funding. [PR #34](https://github.com/MSilb7/tempo-mpp-dashboard/pull/34) merged as `46b54a3` after all exact-head CI gates passed; C-DISPLAY1 is closed. The hosted site is now deployed and verified as `3febb552c8eb49feb268614ed14841ba`, using byte-identical approved public data. [Hosted evidence](EVIDENCE.md#table-and-counter-hosted-acceptance--2026-12-10) records desktop/mobile acceptance.

2026-12-10 pipeline work: independent local campaign authority implemented and locally reviewed for opt-in new campaigns. Synthetic Node checks and guarded receipt → SQLMesh → repeated publication acceptance pass; exact-head remote gates are recorded in the associated PR. [Runbook](CAMPAIGN_AUTHORITY.md) explains durable-before-dispatch accounting outside campaign backups. This is local recovery groundwork, not cloud activation or an automatic live-campaign migration. C-REC1 remains OPEN; remote freshness/ownership, external-store restore and cross-stage fencing are next.

2026-12-10 chart readability **deployed and verified** at the [dashboard](https://tempo-mpp-observatory.msilb7.workers.dev/). Release `363146c` passes [browser/offline/container CI](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/48625052177); the hosted daily chart now shows `$0`–`$50` with `Nov 18`–`Nov 20`, and monthly labels show `Nov 2026`. Exact amounts and existing aggregate JSON are unchanged. All seven serving assets match the reviewed release; private routes remain 404. [PR #31](https://github.com/MSilb7/tempo-mpp-dashboard/pull/31) owns final documentation-head merge acceptance. The [visualization contract](VISUALIZATION_CONTRACT.md) is linked from agent, design and daily quality guidance; shared cross-project guidance also records the user preference.

2026-12-10 public usage release **deployed and verified** at the [dashboard](https://tempo-mpp-observatory.msilb7.workers.dev/): sticky navigation, default All tokens with reviewed nominal USD equivalents, bounded minute/hour grouping and public service filtering. [PR #30](https://github.com/MSilb7/tempo-mpp-dashboard/pull/30) merged as `cf92917` after browser/offline/container CI passed on `dc6b984`. All six hosted assets match the reviewed release, and hosted filters, totals and sticky tabs pass. The frozen November 18–20 sample contains 3,000 movements / 108.129617 nominal USD; 22/51 acquisition windows are complete and 3,000/13,908 discovered receipts verified. Services resolve for 6.2% of movements; unknowns remain explicit. No new acquisition or private job data. [Release evidence](EVIDENCE.md#public-usage-hosted-acceptance--2026-12-10) and [public contract](PUBLIC_DEPLOYMENT.md#public-usage-contract-v3--2026-12-10) own details.

2026-12-10 acquisition recovery assessment: the read-only `analytics.acquisition_recovery` command validates saved campaign/catalog dependencies and produces an explicitly blocked report even for a structurally valid old capture. It performs no source calls or store mutation and cannot authorize resume. [Recovery runbook](RECOVERY.md#read-only-acquisition-recovery-assessment) documents exit codes, bounds and synthetic acceptance. C-REC1 remains OPEN: independent budget continuity, global fencing and external-store restore are not implemented.

Latest scheduled review: [2026-12-10 receipt](quality/2026-12-10-1059.md) records 117 Python, 83 Node and 23 browser checks, current generated schema, offline eval and a two-wallet FIFO round-trip exploration. The single authorized catalog refresh found 141 unchanged services and passed explicit approval/readback. C-PUB1 and C-REC1 remain OPEN; no zero claim, payment acquisition or deployment.

2026-12-09 verified object-backup implementation: `analytics.object_backups` plans, uploads and downloads the existing local warehouse recovery bundle through content-addressed objects, verifies full readback before manifest completion, and exposes only complete verified downloads. Nine focused synthetic tests pass, including restored pending SQLMesh work and real SDK calls intercepted in-process. [Object storage](OBJECT_STORAGE.md) owns usage, request limits and future account acceptance. No bucket was provisioned, real R2 request made or hosted data refreshed. [C-REC1](compounding/2026-12-09-1630.md) records the newly identified acquisition-budget anti-rollback prerequisite; the public-workflow discovery gap also remains open. Local acceptance passes 117 Python, 83 Node and 23 browser checks plus the offline eval; [PR #27](https://github.com/MSilb7/tempo-mpp-dashboard/pull/27) owns exact-head CI/merge acceptance.

2026-12-09 pipeline map maintenance: [system diagrams](ARCHITECTURE.md) now link the [logical dictionary](DATA_DICTIONARY.md) and [generated exact schema/SQLMesh lineage](DATA_SCHEMA.md). The offline generator covers project raw tables, SQLite checkpoint declarations and discovered SQL models using disposable stores; CI rejects stale generated output. Same-PR author/reviewer ownership, the PR template and the existing daily quality loop cover narrative/runtime reconciliation under [the maintenance contract](PIPELINE_MAINTENANCE.md). This adds documentation protection, not a cloud deployment or data refresh; runtime acceptance still follows the rollout below. [Evidence](EVIDENCE.md#pipeline-map-and-schema-maintenance--2026-12-09) records scope and checks.

2026-12-09 parallel dashboard/pipeline work: the existing three-day public-safe sample passed desktop/mobile totals, filters, unknown-service, coverage and private-path checks. Review reproduced clipped long-decimal chart ticks; a padding-only fix preserves exact values and passes two new synthetic regressions (23 browser tests total). Local warehouse recovery now supports bounded, hash/version-verified backup and fresh-path restore; six synthetic recovery tests pass, including SQLMesh pending-label restatement and campaign reimport after relocation. This is local recovery only: no R2 upload, MotherDuck account/connection, production state database or cloud schedule is established. [Rollout and learning walkthrough](PIPELINE_ROLLOUT.md), [recovery commands](RECOVERY.md) and [evidence](EVIDENCE.md) own next steps and limitations.

2026-12-09 scheduled quality execution verified: [daily receipt](quality/2026-12-09-1109.md) records 83 Node, 97 Python and 21 browser checks plus the offline eval and a new publication-interruption recovery scenario. The authorized single public-catalog refresh found 141 unchanged services and was explicitly approved after integrity/freshness checks. One blocked public-workflow finding remains; no zero claim, chain refresh or deployment.

2026-12-09 multi-day continuation: implemented bounded explicit batches, durable all-RPC request accounting and immutable acquisition manifests carried through SQLMesh audits into public per-day coverage. The first campaign queried all 51 windows for November 18–20 UTC and verified 3,000 receipts (1,000/day) before its receipt cap: 8,703 campaign RPC calls, 13,908 discovered candidates and 10,908 known pending. Only 22/51 selected windows have all candidate receipts verified. This is partial, uneven, ordered acquisition—not complete daily usage or a growth denominator.

The local audited candidate contains 3,000 eligible MPP movements / transactions, 108.129617 USDC.e gross volume, five payer addresses and 27 recipient addresses; addresses are not people. Public catalog groups retain 2,813 unknown-service movements. Importing all 200 overlapping prior pilot receipts preserves every public metric; exact campaign/pilot reruns preserve publication bytes. Exhausted-campaign replay makes zero RPC calls and leaves counters/ledger unchanged. Local gates pass 97 Python, 83 Node and 21 browser tests plus the end-to-end eval. [PR #22](https://github.com/MSilb7/tempo-mpp-dashboard/pull/22) merged as `8d6b0d6` after independent review and [browser/offline/network-disabled container CI](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/48248108645) passed on final head `65b5462`. Independent artifact reconciliation passed all six window cells, 24 period rows and twelve service groups, with no raw identifier leakage. C-COV1 is closed for this bounded continuation/coverage slice; no deployment is claimed. The candidate was subsequently deployed on December 10; see the current release above.

**Next:** extend the read-only recovery assessment with independent budget-continuity authority, writer fencing and external-store restore under C-REC1, then complete account/usage checks for a tiny synthetic R2 round trip and MotherDuck Lite setup under [the staged pipeline plan](PIPELINE_ROLLOUT.md). The existing sample dashboard remains available for review; object transport is implemented but real cloud execution remains unverified. The user has no MotherDuck account yet; setup and a tiny synthetic SQLMesh exercise precede remote execution. Cloudflare billing-read access is unavailable, so account allowances remain unverified. Continue to use [campaign ingestion](CAMPAIGN_INGESTION.md) for any separately bounded history expansion. The initial receipt allowance is exhausted; retain pending work and do not reset it. Completing all candidates or widening dates requires a separately reviewed bounded campaign/new warehouse under the current contract. Public service/workflow unknowns remain unresolved; growth/retention/funding expansion stays behind trustworthy usage coverage.

2026-12-09 catalog/coverage implementation: public service attribution now has a versioned catalog, explicit shared/unknown groups, service filtering/rankings and volume/movement attribution coverage. The canonical public directory moved from `mpp.sh` to `mpp.dev`; a bounded anonymous refresh normalized 141 services. Ten saved provider chain movements resolve to Parallel; the original funding movement remains unknown under this catalog. No private job join was used. [PR #21](https://github.com/MSilb7/tempo-mpp-dashboard/pull/21) owns source review and final browser/offline/container CI/merge acceptance; the hosted site still serves the prior layout/data release below.

**Current priority:** real usage over time and public evidence-backed service/source breakdowns, ahead of growth/retention and funding. A bounded finalized memo-discovery pilot verified 200 receipts / 422 canonical movements / 200 MPP movements, covering only November 18 00:00:54–02:22:56 UTC. Two log windows were queried; one completed, one has pending receipts and fifteen were not queried. The 200-receipt lifetime budget stopped further acquisition. SQLMesh exact replay preserves publication bytes. This is not multi-day coverage; do not publish it as a weekly trend. [Bounded acquisition](INGESTION.md#bounded-public-memo-discovery) records scope and continuation; [catalog maintenance](CATALOG.md) owns freshness/review. This pilot was superseded by the bounded three-day campaign and December 10 deployment above; broader acquisition remains outstanding.

2026-12-09 public service attribution: the public Parallel realm hashes to the server fingerprint on all ten selected provider movements; their client fingerprints match Mercator. No job log or private job mapping is needed for this qualified memo-identity interpretation. Shared gateway realms prevent blanket project resolution. [Service attribution findings](PUBLIC_ATTRIBUTION.md#public-service-attribution-without-a-job-log--2026-12-09) define the resolver/export gates. Public tool rankings are already absent, so no UI removal or deployment was needed. No paid calls or operator contact.

2026-12-09 live layout acceptance: **Tempo MPP Dashboard** release `410d986` is deployed and verified at the [public site](https://tempo-mpp-observatory.msilb7.workers.dev/), deployment `48a9c6d5514b4650bf345754a29b011c`. Hosted desktop/mobile checks cover the native calendar popup, presets/custom dates, tab switching with preserved filters, exact totals, unavailable growth/funding states and private-path 404s. All six served assets match the reviewed bundle; existing aggregate JSON and timestamps are unchanged. No data refresh, private disclosure, paid calls or runtime bindings. [Deployment runbook](PUBLIC_DEPLOYMENT.md) and [evidence](EVIDENCE.md#approved-layout-hosted-acceptance--2026-12-09) record verification. Broader history and public attribution remain separate unfinished work.

2026-12-09 approved layout: **Tempo MPP Dashboard** now implements the usage-first Overview, dedicated Growth & retention and Funding sections, and shared date presets plus inclusive calendar boundaries in both browser entry points. Growth/cohorts remain explicitly unavailable; public funding and attribution remain unavailable under the unchanged export contract. Public custom dates show only additive observed totals unless an exact precomputed window supports distinct counts. Local acceptance passes 16 browser, 69 Python and 52 Node/queue tests plus the offline system eval. [PR #18](https://github.com/MSilb7/tempo-mpp-dashboard/pull/18) owns remote CI/merge acceptance. This UI-only source change is now deployed as recorded above; no new data was published. See [accepted design](DASHBOARD_DESIGN.md#approved-usage-first-layout-and-calendar-controls--2026-12-09).

2026-12-09 public reverse-lookup experiment: the known receipt returns anonymous 200, but sample transaction hashes and memo references do not work as share IDs (404, matching a missing-ID control); job listing returns 401. Public docs/catalog/sitemap and the sample explorer supplied no reverse link. [Results and bounds](PUBLIC_ATTRIBUTION.md#anonymous-reverse-lookup-experiment--2026-12-09) record the remaining public-index dependency. No credentials, paid calls, private job reads or public export changes. C-PUB1 remains open.

2026-12-08 identifier follow-up: all ten saved Mercator provider payment references join uniquely to verified chain movements, with matching parties, token and registry-scaled amounts. This confirms the known-record join; a public transaction-to-job lookup remains unverified. The memo challenge reference is a truncated hash, not a raw job ID. [Public attribution](PUBLIC_ATTRIBUTION.md) records the distinction. No export or runtime behavior changed; C-PUB1 remains open.

2026-12-08 public-source investigation: a known Mercator public receipt and its card are accessible without login/cookies and expose service/category, call count and net token cost. Wallet history returned anonymous 401. The receipt did not expose a public chain-payment join or wallet ownership; discovery currently starts from a saved share URL. [Public attribution](PUBLIC_ATTRIBUTION.md) records access evidence and the user's aggregate-first/public-label policy. [C-PUB1](compounding/2026-12-08-2005.md) tracks the next ingestion/projection work; nothing was added to the live export. Exact prompts, outputs and credentials stay excluded. No paid calls or authenticated job-result reads.

2026-12-08: the compact BI overview is **deployed and verified** on the [public Cloudflare site](https://tempo-mpp-observatory.msilb7.workers.dev/). Release code `77a51d7` passed [browser, offline and network-disabled container CI](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/48193843037). Six served assets match the reviewed release; the real aggregate JSON is byte-identical to the prior approved snapshot. Hosted window/cadence/metric controls, exact totals, one-day limitations, headers and private-path 404s pass. [PR #14](https://github.com/MSilb7/tempo-mpp-dashboard/pull/14) owns source review and final merge checks. No paid calls, private details or new acquisition. The data is still a frozen selected sample, not a broader or fresher feed.

2026-12-08: [PR #12](https://github.com/MSilb7/tempo-mpp-dashboard/pull/12) **merged** as `4009236` after [browser, offline validation and the network-disabled container eval passed](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/48190540694) on final head `9da7462`. The local BI overview has compact KPIs, shared filters, time-series charts, tool drilldowns and separate funding evidence groups. Review fixed sparse count-axis labels and zero-value bars; local checks passed 52 Node and 11 Chromium tests. [C-BI1](compounding/2026-12-08-2230.md) is DONE for this scoped local overview.

Default preview uses an invented eight-week scenario; `--demo acceptance` retains the audited SQLMesh fixture and `--warehouse --private` retains the saved-production boundary. The public BI migration above preserves that snapshot’s data. Retention/cohort/valuation models and richer public serving remain unimplemented. [Dashboard design](DASHBOARD_DESIGN.md) preserves the business-analysis target and measurement prerequisites.

The user authorizes straightforward PRs to proceed through review, fixes, final-head CI and merge without another prompt; [merge policy](MERGE_POLICY.md) supersedes blanket no-merge guidance, including bounded safe daily fixes. The existing daily 06:00 New York automation was updated and read back ACTIVE with this policy, preserving its schedule and target chat. First scheduled execution is now recorded in the [daily receipt](quality/2026-12-09-1109.md). No paid tests, live acquisition or deployment occurred in this review.

Ordered merge handoff resolved: PR #10 merged as `8a414a7`; PR #11 as `6440938`; PR #12 as `4009236`. The GitHub connector recovered, so browser sign-in is no longer required. Older dated entries below describe historical scope and policy, not outstanding merge status or current merge restrictions.

2026-12-08: authorized [public aggregate dashboard](https://tempo-mpp-observatory.msilb7.workers.dev/) deployed and read back successfully through Cloudflare Static Assets. [PR #11](https://github.com/MSilb7/tempo-mpp-dashboard/pull/11) contains the exporter, separate public UI and deployment client; review and final CI/merge status are tracked in that PR, now based on main after #10 merged. Release code `cf03d23` passed [browser, offline pipeline and network-disabled container CI](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/48163843480); local validation passed three exporter tests, 49 Node tests and eight Chromium tests. Served JSON matches the reviewed release byte-for-byte; headers, private-path 404s and rendered totals/window/cadence controls pass. Private role/tool/funding assertions and identity/provenance references are excluded. This is a frozen selected sample, not a live or complete feed. No paid tests, new acquisition or cloud analytics backend. Review adds recursive upload-contract validation and synthetic cross-language acceptance. Next product work: plan bounded refresh/cloud execution. [Release runbook](PUBLIC_DEPLOYMENT.md).

2026-12-08: [PR #10](https://github.com/MSilb7/tempo-mpp-dashboard/pull/10) merged as `8a414a7` after [all three CI gates passed](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/48160224832), providing automated synthetic browser acceptance, with seven passing local Chromium tests and 46 passing existing Node tests. The separate `dashboard-browser` CI job covers filters, totals, funding evidence separation, provenance, exact multi-token formatting and narrow layout; a negative control verifies rejection of a misrendered inferred-paid label. [Browser runbook](DASHBOARD_TESTING.md) owns setup and boundaries. [C-UI1](compounding/2026-12-08-2000.md) is DONE. Live evidence stays private; no paid tests or runtime application changes.

2026-12-08: [PR #9](https://github.com/MSilb7/tempo-mpp-dashboard/pull/9) introduces the [daily zero-discrepancies loop](CONTINUOUS_QUALITY.md), canonical improvement queue and selector; its final checks and merge state are the acceptance record. Review requires queue keys in PR titles for selector visibility, isolated validation and inspection of receipts in open PRs. The loop checks synthetic behavior, explores rotating edge cases and repairs up to three safe findings through draft PRs; no automatic merge, live acquisition or paid tests. The [initial browser-CI gap](compounding/2026-12-08-2000.md) is now closed; that does not establish zero unknown discrepancies. The local daily 06:00 New York scheduler is ACTIVE; first execution is now recorded in the [daily receipt](quality/2026-12-09-1109.md). Scheduler execution and setup review are recorded separately from this portable contract in [quality receipts](quality/README.md).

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

Local daily plan registration persists retry identity in SQLite. Remote execution and scheduling remain disabled.

The local coordinator supports offline daily registration against verified campaign budget headroom. Scheduled dispatch remains disabled.

Phase 0 starts with the private append-only Usage evidence index. SQLMesh and the published dashboard still use the bounded composition path.

The hourly Usage planner is implemented locally. The supervised run below exercised dispatch separately from scheduling.

The hourly block resolver passes a synthetic cap and boundary test. The supervised result is recorded below.

Hourly block lookup now has a local durable reservation path. The later supervised run used bounded dispatch.

November 23 forward backfill queried 17/17 selected windows and verified 12 of 2,612 discovered candidates. The resulting evidence is private and the hosted dashboard still serves its prior release.

The supervised November 23 00:00–01:00 UTC Usage run verified 12 of 79 discovered candidates. It matched the overlapping day batch and added no new canonical facts. That supervised test preceded the local schedule below.

Real two-hour cursor and interrupted-retry acceptance passed. Automatic preparation now uses a pinned scope and lane caps. The separate November 23 day catch-up advanced to 24 of 2,612 candidates.

A local launchd job is configured for hourly private acquisition at minute 12 using the persistent cursor. Public dashboard deployment and earlier-history catch-up operate separately.

## Settlement and concentration · December 15, 2026

UI follow-up for [settlement and concentration](CLIENT_SERVER_ANALYTICS.md#reading-settlement-and-concentration) uses existing aggregates to include No ID in total USD shares. Deployed together with the shared time filter. No changes to data jobs or mappings.

## Mapping source verification

Mapping audit · December 15, 2026. [Replay the source trace](CATALOG.md#audit-a-mapping) without starting jobs. A fresh isolated catalog observation matched the approved bytes. This does not confirm a running refresh schedule. Recheck source pins with the next proposed mapping. No new labels or production changes.
