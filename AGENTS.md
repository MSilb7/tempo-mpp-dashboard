# Agent entry point

Read the [current handoff](docs/HANDOFF.md) first. When a change affects the release, scope, blockers or next action, refresh the dated summary and evidence links in the same PR. Record deployment only after verification.

This public repository builds a Tempo MPP analytics dashboard. Teammates start with [docs/START_HERE.md](docs/START_HERE.md) and [system diagrams](docs/ARCHITECTURE.md).

Read docs/STATUS.md, docs/PRD.md, docs/TECHNICAL_DESIGN.md and docs/EVIDENCE.md before substantive work. Maintain those sources alongside implementation changes. Keep provider-specific instructions as pointers to this file.

Pipeline/schema changes must follow [docs/PIPELINE_MAINTENANCE.md](docs/PIPELINE_MAINTENANCE.md): update affected diagrams/dictionary in the same PR and run `.local/venv/bin/python -m analytics.schema_reference --check` (use `--write` to regenerate). Keep cloud proposals separate from verified deployments.

Run `node scripts/compounding-status.mjs` at session start; preserve concurrent claims and treat unavailable remote coordination as incomplete. Capture actionable gaps in docs/compounding/ under its SOP. Follow docs/CONTINUOUS_QUALITY.md for the daily bounded zero-discrepancies loop: at most three safe fixes, draft PR review, then merge eligible reviewed changes after all final-head CI gates pass under docs/MERGE_POLICY.md. Do not wait for another user prompt for straightforward in-scope PRs. Complete eligible merged serving changes through the verified deployment workflow in docs/MERGE_POLICY.md and docs/PUBLIC_DEPLOYMENT.md; a source merge alone is not a deployed release. Keep PRD/design, validation evidence, queue status and next actions current in the same substantive change; route repeated procedures into a maintained runbook or skill. Zero eligible items is not zero unresolved findings.

Never commit credentials, private job IDs, user prompts, outputs or authenticated API responses. Use synthetic fixtures unless publication is explicitly authorized. Do not spend funds or submit paid jobs for validation.

Separate chain facts, operator assertions and model inferences in both storage and UI. Report dataset coverage and publication bias. Do not equate addresses with people, transfer volume with revenue, or successful settlement with service delivery.

Validation: `python3 -m json.tool data/demo.json`, `node --check app.js`, and `node --test test/*.test.mjs`. Exercise offline ingestion with `node scripts/demo-ingestion.mjs`. Preview using the command in README.md. Node.js 22+ ingestion and the static prototype have no dependencies or build step. Live snapshots belong in ignored `.local/`; the default UI is synthetic; explicit localhost-only private preview accepts minimized audited publications (docs/DASHBOARD_TESTING.md).

Analytics uses pinned SQLMesh + DuckDB on Python 3.13; setup and local label workflow are in analytics/README.md. Run `.local/venv/bin/python -m unittest discover -s analytics/tests -v`. Use `load-snapshot` in an isolated warehouse for verified ingestion JSON; `init-demo` remains synthetic-only. Never mix live and synthetic data. Source-label changes require explicit restatement; serve validated publication files, not partially rebuilt internal tables.

The default local BI preview uses an explicitly invented eight-week scenario; `--demo acceptance` selects the audited SQLMesh synthetic fixture. Keep these provenance modes separate and never enable scenario comparisons for incomplete real data. See docs/DASHBOARD_DESIGN.md. Follow [docs/VISUALIZATION_CONTRACT.md](docs/VISUALIZATION_CONTRACT.md) for every information display, including tables, KPI cards, counters, filters, tooltips and states—not only charts. It owns numeric/date formatting, units, precision, accessibility and visual acceptance.

Rendered acceptance uses the test-only pinned Playwright package in `browser/`: follow docs/DASHBOARD_TESTING.md for installation, then `npm --prefix browser test`. Use only the bundled synthetic fixture and owned loopback preview. Require CI's `dashboard-browser` job in addition to offline validation and the container eval; browser artifacts stay ignored under `.local/browser-tests/`.

Durable acquisition uses `python -m analytics.ingestion` with separate checkpoint and warehouse directories; see docs/INGESTION.md. Completed work is not complete-chain coverage. Keep checkpoint databases, discovery output and acquired snapshots in ignored `.local/`.

Usage history must use [broad search](docs/CAMPAIGN_INGESTION.md#check-search-scope-before-backfill). Keep historical backfill on hold until resumed explicitly. Inspect each source with `node scripts/memo-campaign.mjs scope PATH`. Targeted days need a separate broad scan even when their jobs completed. Preserve pending work and verify receipt coverage separately.

For multi-day expansion use [bounded campaigns](docs/CAMPAIGN_INGESTION.md): immutable scope and cumulative limits, explicit new batches, fsynced all-request accounting, and audited manifest-to-snapshot publication. Never reset consumed budgets or publish partial staging; requested/unqueried/verified coverage and unknown services stay explicit.
