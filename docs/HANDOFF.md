# Start here · Tempo MPP

**Checked December 14, 2026** against [main at 3bed0e4](https://github.com/MSilb7/tempo-mpp-dashboard/commit/3bed0e4b20375f2d2bf96a0eddbec9986010fdaa). In GitHub, select **main** and check [newer commits](https://github.com/MSilb7/tempo-mpp-dashboard/commits/main/) before relying on this snapshot. The November wallet checkpoint describes an older prototype.

**Goal** — Show how payment activity on Tempo varies by app, tool and time, and how much of that activity we can reliably identify. Start with [Usage and its measurement limits](ARCHITECTURE.md). Growth and Funding follow Usage validation. See the [product decisions](PRD.md) and [technical design](TECHNICAL_DESIGN.md).

## What the screen shows

- **Public** — Open the [dashboard](https://tempo-mpp-observatory.msilb7.workers.dev/) and check the date range. The [last verified release](PUBLIC_DEPLOYMENT.md) covers November 18–22 only, a targeted sample with recipient drilldowns ([#58](https://github.com/MSilb7/tempo-mpp-dashboard/pull/58)). Refresh is manual. Payer rankings stay private. The [local preview](DASHBOARD_TESTING.md) defaults to invented data.
- **Private** — [Free batch verification](EVIDENCE.md#free-rpc-batch-validation--december-14-2026) completed 2,000 more receipts. Replay through December 15 at 02:00 UTC showed all 1,814 candidates verified across the last four hours. Check the [live status procedure](FREE_VERIFICATION.md) for newer progress. The supplement is separate from the original warehouse and release.

## Active work and blockers

**New historical discovery is paused while verification catches up.** The retained hourly queue and targeted November campaigns had 37,056 outstanding transactions after replay. The worker prioritizes new hours and spends spare free capacity on older receipts. Broad discovery searches native MPP-v1 across tokens and fingerprints. A completed targeted search still misses candidates.

1. **Check catch-up.** Require healthy fresh verification and zero outstanding receipts across both queues before resuming [broad history](FREE_VERIFICATION.md#resume-history). Preserve prior budgets and the free-only policy.
2. **Plan a separate comparison.** Inventory [search scope](CAMPAIGN_INGESTION.md#check-search-scope-before-backfill) for November 18–30 and include every targeted day in a future broad rescan. Keep the frozen release intact. Require verified coverage disclosures and review before promotion.

Keep facts, operator claims and inference separate. Addresses can be shared, settlement cannot prove delivery, and transfer volume cannot establish revenue. Keep unknowns visible and raw evidence, credentials and private identifiers out of Git.

## Find the discussion

In Codex, search the project by title. On the original worktree, open `.private/THREADS.md` in the editor for local shortcuts. If chats are unavailable, open the linked GitHub conversations.

- **Document data architecture and schemas** — [lineage #66](https://github.com/MSilb7/tempo-mpp-dashboard/pull/66), [broad discovery #67](https://github.com/MSilb7/tempo-mpp-dashboard/pull/67), [cutover #68](https://github.com/MSilb7/tempo-mpp-dashboard/pull/68) and [scope checks #69](https://github.com/MSilb7/tempo-mpp-dashboard/pull/69) landed on main.
- **Build Tempo MPP ingestion and decoding** — [history index #62](https://github.com/MSilb7/tempo-mpp-dashboard/pull/62) and [hourly campaigns #63](https://github.com/MSilb7/tempo-mpp-dashboard/pull/63). The earlier December 1 next step is superseded by the pause.
- [December 12 quality audit #64](https://github.com/MSilb7/tempo-mpp-dashboard/pull/64) was open at review. Check [open PRs](https://github.com/MSilb7/tempo-mpp-dashboard/pulls) for changes.

**Maintenance** — The change author updates this snapshot alongside [status](STATUS.md) when work lands. Replace stale bullets, date the check and link the PR or release evidence. Keep history in [evidence](EVIDENCE.md). A merge alone cannot confirm a running service.
