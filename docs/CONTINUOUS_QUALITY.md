# Zero-discrepancies loop

Target **zero known unresolved defects and unexplained discrepancies in the implemented system**, supported by fresh evidence. Passing tests cannot prove the absence of unknown bugs. Missing checks, blocked access, open reviews and stale evidence are not successes. Preserve legitimate unknown attribution and incomplete coverage; never change a number or evidence label just to make the dashboard reconcile.

This contract is portable. The scheduler only wakes a worker; it does not replace CI or deploy the analytics pipeline. The initial cadence is daily at 06:00 America/New_York, attached to the current Codex chat. Local execution requires the machine and repository to be available. The first scheduled run must verify its actual execution and record a receipt; saving a schedule alone is not execution evidence.

## Sources and scope

- [PRD](PRD.md), [technical design](TECHNICAL_DESIGN.md), [status](STATUS.md), [evidence](EVIDENCE.md): intended and implemented behavior.
- [Evaluation](EVALUATION.md), [decoding gates](DECODING_CONFIDENCE.md), [spend attribution](SPEND_ATTRIBUTION.md), [dashboard testing](DASHBOARD_TESTING.md): accounting and acceptance oracles.
- [Improvement queue](compounding/SOP.md): one durable register for defects, missing verification and proposals. Use distinct descriptions; a planned feature is not automatically a defect. Existing USD, adoption/cohort and cloud-delivery roadmap items remain in their maintained contracts.
- [Run receipts](quality/README.md): inspected revision, checks, findings, limitations and next actions. An empty eligible queue is not zero unresolved findings.

The installed queue assets are canonical v8. Repository policy takes precedence over their generic examples: our PRD and technical index stay at their existing paths above, no journal auto-merge workflow is installed, and eligible reviewed SAFE-FIX PRs may now be merged under [the user-authorized merge policy](MERGE_POLICY.md). Use `codex/quality-<date>` for a hygiene batch and put **every claimed queue key in the PR title**; the selector does not read PR bodies and does not recognize this branch prefix as a claim. Repeat the keys with detail in the body. Verify current PRs and branches independently before pickup; the selector is advisory and may have incomplete remote visibility. Its 200-PR query is not exhaustive history, so explicitly look up an item's linked prior review before retrying it.

## Daily procedure

1. Read AGENTS.md and this contract. Verify the remote is `MSilb7/tempo-mpp-dashboard`, fetch `origin/main`, inspect local changes and open maintenance PRs. Do not reset, stash, switch or overwrite another chat's dirty work. Use an isolated worktree based on current main for validation as well as repairs, and reread that revision's instructions. Reuse an existing matching review instead of duplicating it; continue only in a worktree you own. Read the latest receipts on main and in open maintenance PRs before choosing a scenario. Resolve any unmerged prerequisite PR under the current review/merge policy; do not recreate its implementation.
2. Run `node scripts/compounding-status.mjs --json`. Separately verify remote branch/PR access; a warning or failed lookup means coordination is incomplete even if the selector exits successfully. Inspect failed CI on the current revision, unresolved queue items and recent feedback. Do not interpret unavailable GitHub/browser/dependencies as a clean scan.
3. Run the local gates below, including generated schema/lineage freshness, then inspect one new bounded scenario from the rotation. Follow the [daily map checklist](PIPELINE_MAINTENANCE.md#daily-review-and-automated-checks) and record the reviewed revision, maps, release evidence and any gaps; schema generation does not verify narrative or live topology. Record exactly what was exercised. Triage findings as **SAFE-FIX** (small, well-understood, reversible and verifiable) or **PROPOSE** (semantic, uncertain or larger). Deduplicate against existing queue IDs and reviews. Every unresolved finding needs expected/observed behavior, synthetic reproduction, owner, next action and acceptance criteria in a dated queue entry. Reopen the same finding on recurrence; preserve prior resolution evidence.
4. Repair at most **three** SAFE-FIX items sequentially. Existing queue items must also be ready, low-effort and unclaimed; do not bypass `Ready: no`, operator-action, stale or closed-review gates. Reproduce a behavioral defect with a failing regression, implement the narrow fix, then pass the regression and affected gates. Before requesting review, run the full local gate on the final candidate and check for unrelated changes. Never delete/loosen tests, change golden totals or renew verification dates merely to get green. New accounting semantics, labels, supported tokens and classifier validity require a reviewed decision; they are not housekeeping.
5. Commit exact reviewed paths and open/update one **draft PR** with the punch list, fixes, regression evidence and deferred items. Scan the complete diff for credentials and private/live evidence before pushing. CI must pass `offline-validation` and `container-smoke` on that exact PR head, including the network-disabled container eval. Watch the result; fix failures within scope or record their concrete blocker. After a separate diff review, resolve all findings and verify `dashboard-browser`, `offline-validation` and `container-smoke` on the exact candidate. If every change qualifies under MERGE_POLICY.md, mark ready and merge through the PR with an expected head SHA; do not wait for a further user prompt. Otherwise leave it for the missing decision. For an eligible merged serving change, complete the existing static-site release under [the merge/deployment policy](MERGE_POLICY.md#merge-to-verified-deployment--confirmed-2026-12-10), or record the concrete release blocker. This narrow exception does not refresh data or provision resources. Never push main directly, force-push, provision, acquire live data or run paid/remote database tests from this loop.
6. Keep repaired-but-unmerged findings OPEN, referencing the PR. Mark DONE only after verifying the fix landed on main with applicable checks. Record a sanitized receipt even for a no-change, failed or blocked run. Update canonical docs when facts change; capture findings instead of writing repetitive status prose. Report meaningful fixes, failures or decisions, with before/after unresolved counts. Continue independent checks when one area is blocked, without claiming full verification.

If another run already owns a repair, inspect its progress but do not start a competing implementation. If skills are available, invoke `repository-hygiene` in run mode and use the canonical `compounding` tools; this document supplies the repository-specific contract and works without those skills.

## Recovery priority and objective audit — confirmed 2026-12-10

The user wants the audit/fix loop to surface and advance this work without repeated manual prompts. While [C-REC1](compounding/2026-12-09-1630.md) is OPEN, keep recovery and single-writer coordination as an explicit daily priority alongside the weekday rotation. This is a test/repair priority, not permission to provision resources, acquire payment data or choose an unresolved distributed-authority design.

1. Reconcile the current acceptance criteria in C-REC1, [campaign authority](CAMPAIGN_AUTHORITY.md) and [recovery](RECOVERY.md) with main, recent receipts and open PRs. Distinguish implemented local guarantees, missing tests and unimplemented cloud guarantees. An empty SAFE-FIX queue does not complete the pipeline objectives.
2. Confirm the full daily gate actually exercised `test/campaign-authority.test.mjs`, `analytics.tests.test_acquisition_recovery`, `analytics.tests.test_recovery` and `analytics.tests.test_acquisition`. These cover local consumed-budget continuity, interruption/restore, ownership loss, overlap and audited SQLMesh publication. Do not repeat the same suites separately when the full gate already ran them.
3. In addition to the weekday case, choose one bounded deterministic synthetic fault composition that prior receipts have not exhausted: an interrupted reservation/ledger/checkpoint write; an old campaign restored after later requests; two candidate writers or ownership loss; or a failed rebuild/publication with overlap on retry. State the independent expected dispatch/write counts, payment identities/totals and last-good publication before running it. Do not claim stages were fenced merely because an acquisition lock exists.
4. Add a durable regression and repair a demonstrated small defect under the existing three-item SAFE-FIX limit. A small test gap with established behavior can be addressed without another prompt; larger design changes remain PROPOSE with a concrete decision and next action. Respect existing ownership and Ready: no. Do not reset counters, expire locks, promote private labels, weaken assertions or fabricate freshness to get a pass.
5. Record the tested guarantee, expected/observed outcome, untouched gaps and next untested case. Reuse the existing finding for related failures; close it only after its entire acceptance is satisfied. Once C-REC1 closes, keep its regressions in the normal gate and return exploration to the ordinary rotation.

Review outstanding product/technical next actions each run, including stale release or validation claims. Carry eligible repairs through review, exact-head browser/offline/container CI, merge and applicable verified deployment. Ask for steering only when a specific missing decision or access blocks progress; continue independent authorized work. This loop does not imply unattended production ingestion or a guarantee of zero unknown defects.

## Scheduler health and prompt drift

The existing **Tempo zero-discrepancies review** is a local heartbeat attached to this chat, scheduled daily at **06:00 America/New_York**. Preserve one schedule; update it instead of creating competing workers. Use the supported automation tool to verify active state, repository/chat binding, cadence and saved prompt. Reconcile stale copied restrictions with the current user-authorized merge/deployment contract; do not silently broaden privileges. Inspect actual run receipts/history and report missed or blocked execution. The machine, repository and required tools must be available; this is not a cloud runner, and the task cannot prove its own availability while offline.

The December 10 configuration audit found the saved prompt still prohibited deployment after the repository had adopted verified post-merge serving releases. The prompt now carries that narrow exception and the recovery priority above. Saving/readback verifies configuration only; the next scheduled run must record actual execution of the updated instructions. Retain the separately authorized catalog-only GET and its persistent-store boundaries; catalog refresh never becomes payment ingestion or a data release.

## Daily public catalog maintenance

The user separately authorized keeping the public service catalog current. This is a narrow exception to the loop's no-live-acquisition rule: one anonymous bounded GET of the fixed public catalog, using `analytics.catalog refresh`; no chain acquisition, wallet/job access or paid endpoints. Follow [CATALOG.md](CATALOG.md), retain snapshots and reports in the runner-owned ignored store, and report failures/staleness. Integrity-checked unchanged semantic mappings may be explicitly approved with compare-and-swap. New/changed/removed mappings are staged for review; do not silently approve them as housekeeping. Catalog refresh does not authorize deployment or change payment-data freshness.

Keep a persistent owned checkout/store for this step. Verify its remote, cleanliness and revision; never update another chat's dirty checkout. If the existing store cannot safely be used, report maintenance blocked rather than overwrite it or silently lose catalog history. The isolated synthetic-check worktree remains separate. A scheduler update is recorded independently from its first successful scheduled execution.

## Local gate

Use the pinned Python 3.13 environment from [onboarding](START_HERE.md). All inputs below are synthetic; reports remain ignored. Run commands separately and record exit codes. A missing executable, timeout or skipped command is a failed/incomplete gate, not a pass.

```sh
python3 -m json.tool data/demo.json
python3 -m json.tool data/dashboard-demo.json
node --check app.js
node --test test/*.test.mjs scripts/compounding-status.test.mjs
node scripts/demo-ingestion.mjs
.local/venv/bin/python -m analytics.schema_reference --check
.local/venv/bin/python -m unittest discover -s analytics/tests -v
.local/venv/bin/python -m analytics.evaluate --report .local/quality/system-eval.json
npm --prefix browser test
git diff --check
```

Create `.local/quality/` first. Install the pinned browser test package/Chromium following DASHBOARD_TESTING.md before running the browser gate; missing dependencies block that gate. A shared read-only pinned venv may be used from an isolated worktree; record its path/version, do not copy credentials or existing warehouses. Unit tests/eval use disposable warehouses. Exercise the fresh-warehouse onboarding/repeat-import commands in CI as well. For UI/projection changes, pass the automated synthetic browser gate and any applicable manual restatement/restart checks in DASHBOARD_TESTING.md; Node aggregation checks alone do not verify rendering. Require the separate `dashboard-browser` job along with offline-validation and container-smoke. Container acceptance is obtained from CI or a local network-disabled image run; an unavailable local Docker runtime is not a container pass.

## Explore beyond existing tests

Use the New York weekday and choose an edge case not already exhausted by the previous receipt. Record the chosen case and remaining gaps. Prefer deterministic synthetic inputs and independent expected outcomes.

| Day | Scenario family |
| --- | --- |
| Monday | Receipt decoding, duplicate log aliases, malformed/future memos and exact token amounts |
| Tuesday | Checkpoint interruption/resume, overlapping acquisitions and incomplete windows |
| Wednesday | Source correction/retraction, SQLMesh backfill, failed publication and last-good recovery |
| Thursday | FIFO mixed origins, self/internal transfers, fees/withdrawals, incomplete history and token isolation |
| Friday | Rendered dashboard filters, set-union counts, reported/inferred separation and visible provenance |
| Saturday | Preview privacy/access boundaries, tracked artifacts, docs/implementation drift and stale rules |
| Sunday | Queue/review age, missed runs, acceptance gaps and coverage/unknown-denominator honesty |

The synthetic checks need no live endpoints, wallet accounts or ignored production evidence. External actions are limited to the separately authorized catalog-maintenance step (its fixed public endpoint and own catalog store) and eligible serving releases under the merge/deployment policy; neither permits payment acquisition. HTTP 402 must remain fail-closed. The provisional mint rule's exclusive end remains `2026-12-01T00:00:00Z`; elapsed time never authorizes extending it. Unknown origin is not free funding. FIFO remains an accounting assumption, and funding/customer/provider legs must not be summed into demand.

## Before saying “zero”

A zero claim requires all of the following for the stated revision and scope: no OPEN findings (including blocked and review-pending ones); all local gates passed; exact-head offline/container CI passed; applicable rendered synthetic checks passed; today's exploratory review completed; and a receipt no older than 48 hours with no missing checks. The claim is **zero known discrepancies within that inspected scope as of that time**, never complete-chain coverage, complete funding history or absence of unknown defects.

A fixture matching itself, an empty queue, a passing subset or yesterday's CI on a different revision cannot satisfy this contract. If a future run is missed, evidence becomes stale; this scheduler cannot guarantee its own availability. Inspect its run history when resuming. The standing permission in MERGE_POLICY.md authorizes completion of eligible reviewed SAFE-FIX PRs after all gates; it does not authorize blind merging, production repair or new operational scope.

Review every changed information display against the [visualization contract](VISUALIZATION_CONTRACT.md): charts, tables, KPI cards, counters, percentages, filters, tooltips and loading/empty/error states. Check readable units/dates, appropriate precision with accessible exact detail, raw-value sorting, named denominators, cross-surface selection consistency, narrow-screen layouts and truthful gaps/evidence distinctions. Chart-only acceptance is insufficient for table/card changes; record unresolved deviations in the queue.
