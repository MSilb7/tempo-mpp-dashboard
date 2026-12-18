# Start here · Tempo MPP

**December 18 UTC** Verify the AIsa funding notice on Overview and History against the unchanged published aggregate before recording deployment.

**December 18 UTC** [Registry 93](https://github.com/MSilb7/tempo-mpp-dashboard/pull/93) verified at midnight UTC. [Seven additional probable services](REVIEWED_IDENTITIES.md#service-evidence) await hourly activation. Verify the next accepted registry digest and rerank unknown IDs on those same observed hours.

**December 17 UTC · [Cloud cohort watcher](CLOUD_COHORTS.md).** Live in Cloudflare. [Deployment evidence](EVIDENCE.md#cloud-cohort-verification) confirms scheduled pickup. Publish reviewed hours to the private cloud feed. No eligible account bindings yet. Keep historical backfill paused.

**December 16, 2026 · [Reviewed identities](REVIEWED_IDENTITIES.md).** The broad production mapping and hourly policy now share an explicit registry. Check CI and live readback before calling the change deployed.

**December 16, 2026 · [Private cohort adapter](COHORT_ADAPTER.md).** The private adapter runs on configured builds or review refresh. Next, validate the first independently bound charge and account with the attribution owner. No live bindings yet. See [C-PATH1](compounding/2026-12-16-1500.md).

**December 16 · Payment lineage.** Payment lineage is a known limitation. Keep investigation paused. During routine reviews, flag a newly documented public link between customer and provider payments. No active probing or separate monitoring job.

**December 16 UTC · [History and recovery](HISTORY.md).** The initial hosted History release for #83 passed daily versus hourly reconciliation for 32 audited hours. Data remains provisional. Keep the local backlog separate from live scheduling. Use the capacity check before local index promotions. Recovery may reuse a neighboring block boundary only after verifying both sides. A failed local range stays pending.

**December 16 UTC · [Historical partitions](HISTORY.md).** History covers audited broad hours. Overview retains recent attribution. The initial local replay reconciled 18 prior broad hours and a 969-receipt gap hour. Use the new bundled reader and the two guarded pointers. Earlier static instructions are superseded.

**December 16 UTC · [Free RPC recovery](EDGE_USAGE.md).** After two throttles, separate hourly data boundaries from recovery attempts. Permit one closed hour per wake. Retry counters and effective delay are in private control stats. Tests cover provider cooldowns, request accounting and accurate publication while behind. Preserve the cursor and never race an active lease.

**Live December 15, 2026.** [Hourly release and rollback](PUBLIC_DEPLOYMENT.md#hourly-cloud-release) verified with 295 of 295 discovered receipts for 13:00–14:00 UTC. Public coverage rolls up to 24 hours and omits minute detail. The 06:00–13:00 UTC gap remains unmeasured. Check current coverage on the live site. Keep the legacy static publisher disabled.

**December 15 cloud cutover.** [Hourly Worker operations](EDGE_USAGE.md) supersedes the earlier device schedules. Local discovery, verification, history, refresh and publication remain paused. Keep free RPC, all-native discovery and the SQLMesh parity gate. The private schedule and public promotion have separate acceptance checks. Inspect control.json and the actual hosted UTC range for current status.

**Verified at 14:10 UTC, December 15.** [Recipient and time controls](PUBLIC_DEPLOYMENT.md#recipient-and-time-controls) are live. The UI release preserved the snapshot ending at 06:00 UTC. Local acquisition and automatic publishing were paused separately. Reconcile release state before any restart. Earlier job activation notes below describe the prior state.

**Earlier activation check · 06:29 UTC, December 15.** The two additional local five-minute jobs are loaded. The first production tick checked 27 manifests and skipped a duplicate release. The historical job verified all 548 candidates from November 18 at 02:00 UTC, using 12 initial, 74 replayed and 462 new receipts. The first three hours now total 1,443. The hourly hosted release task is scheduled on this device. Verify actual publication with [the release procedure](PRODUCTION_USAGE.md#hourly-hosted-promotion). The first scheduled promotion remains to be observed.

Start with [production Usage operations](PRODUCTION_USAGE.md). The central raw warehouse and SQLMesh release candidate supersede the prefix-only numbers below. Check hosted identity separately. See STATUS for the latest release gate.

## Current operation · December 15, 2026

[Public Usage](https://tempo-mpp-observatory.msilb7.workers.dev/) now serves broad v6 aggregates from SQLMesh. The first [hosted release](PUBLIC_DEPLOYMENT.md) verified 5,870 payments through 06:00 UTC. The next local candidate covers 13 hours. Inspect hosted.json and hosted bytes for current coverage. The earlier targeted release is a separate rollback and comparison. Keep payer rankings private.

Check all four local jobs, the hourly publication task, queue headroom, review.json and November cursor using the [operations guide](PRODUCTION_USAGE.md). Keep the runner checkout and dependent evidence roots intact. Historical discovery was paused after this checkpoint. The separate December gap was rescanned. Review changed service identities, unmatched tokens and future memo versions before changing mappings. Keep prior releases and compare equal populations.

Keep facts, operator claims and inference separate. Addresses can be shared, settlement cannot prove delivery, and transfer volume cannot establish revenue. Keep unknowns visible and raw evidence, credentials and private identifiers out of Git.

**Activity over time · December 15, 2026** — See [chart scope and mapping priorities](STATUS.md#activity-over-time). The UI reads existing aggregates. The [chart release](PUBLIC_DEPLOYMENT.md#activity-charts) passed hosted checks. Verify the next hourly promotion retains these controls.

## Find the discussion

In Codex, search the project by title. On the original worktree, open `.private/THREADS.md` in the editor for local shortcuts. If chats are unavailable, open the linked GitHub conversations.

- **Document data architecture and schemas** — [lineage #66](https://github.com/MSilb7/tempo-mpp-dashboard/pull/66), [broad discovery #67](https://github.com/MSilb7/tempo-mpp-dashboard/pull/67), [cutover #68](https://github.com/MSilb7/tempo-mpp-dashboard/pull/68) and [scope checks #69](https://github.com/MSilb7/tempo-mpp-dashboard/pull/69) landed on main.
- **Build Tempo MPP ingestion and decoding** — [history index #62](https://github.com/MSilb7/tempo-mpp-dashboard/pull/62) and [hourly campaigns #63](https://github.com/MSilb7/tempo-mpp-dashboard/pull/63). The earlier December 1 next step is superseded by the pause.
- [December 12 quality audit #64](https://github.com/MSilb7/tempo-mpp-dashboard/pull/64) was open at review. Check [open PRs](https://github.com/MSilb7/tempo-mpp-dashboard/pulls) for changes.

**Maintenance** — The change author updates this snapshot alongside [status](STATUS.md) when work lands. Replace stale bullets, date the check and link the PR or release evidence. Keep history in [evidence](EVIDENCE.md). A merge alone cannot confirm a running service.
