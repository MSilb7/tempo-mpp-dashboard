# Trustworthy spend breakdown: implementation plan

Status, 2026-11-30: wallet checkpoint `cd04aea` integrated as `309ac6c`, excluding unrelated ancestry. Role/tool models and durable corrections are implemented locally; the follow-up FIFO requirement is integrated through the shared funding policy and SQLMesh publication. See [runbook](SPEND_ATTRIBUTION.md). Valuation, refund/conversion adapters and account adoption remain pending. This plan implements [objective 2](OBJECTIVES.md), then integrates objective 3; [ADOPTION_CONTRACT.md](ADOPTION_CONTRACT.md) owns metric definitions.

## Intended outcome

Reconcile the private known workflow's funding and provider-payment legs without treating their sum as customer spending. Produce an audited breakdown by economic role and sourced tool identity, exposing exact token amounts, distinct transactions, payment-leg counts and distinct payer/recipient addresses. Preserve unknowns and evidence levels. USD values require verified token metadata and an explicit sourced valuation basis.

## Coordination checkpoint — completed

The wallet-funding workstream completed wallet membership, funding-purpose assertions, token metadata, mint-pattern research and bounded wallet discovery, then stopped at its clean checkpoint. Its research interfaces are reused by the integrated SQLMesh publication path; no competing registry or classifier was introduced.

The source handoff is [WALLET_FUNDING_HANDOFF.md](WALLET_FUNDING_HANDOFF.md), commit `cd04aea`, integrated as `309ac6c`. Documentation conflicts preserved current-main audit/adoption work. The seeded-experiment parent was excluded. Private evidence remains ignored; the original checkout was not edited. This branch now owns the combined implementation.

| Workstream | Ownership |
| --- | --- |
| Wallet funding | Wallet-cohort evidence, inbound/outbound classification, token registry/support coverage, mint-pattern investigation and wallet discovery |
| Spend attribution (this plan) | SQLMesh economic-role/tool facts and marts, durable assertion/backfill workflow, publication audits, synthetic regression/eval and private known-case acceptance |
| Joint integration | Canonical movement keys, assertion evidence/versioning, economic-role vocabulary, token-registry interface and corrections/retractions |

Integrated interfaces use canonical `chain:transaction:log` identity and sourced movement-level purpose labels. Its `service_payment` purpose alone must not choose customer-charge versus provider-settlement roles. Likewise, mint-pattern or wallet-membership candidates do not establish paid/free funding. The checkpoint contained no FIFO allocator; this work adds a conservative allocator with explicit history assumptions, independently specified synthetic outcomes and publication audits.

## Delivery sequence

1. **Reconcile interfaces.** Review the funding checkpoint against current main. Reuse its token registry and source assertions; document explicit mappings and unresolved semantics. Keep wallet-flow research and the primary positive-MPP population distinguishable. Preserve mint/burn and non-MPP evidence without silently expanding the primary mart.
2. **Add payment-role and tool assertions.** Classify specific canonical movements with independent role and tool dimensions, evidence level, source, recorded time and assertion identity. Roles distinguish funding, customer charge, provider settlement, refund, internal movement, fee and unknown, with final vocabulary agreed during integration. A fingerprint/tool match must not assign a role or originating interface. Begin with movement-specific mappings; defer broad address rules until sourced validity and scope are defined. Reject conflicting active assertions, support explicit correction/retraction, and retain history.
3. **Materialize audited SQLMesh spend facts and marts.** Preserve transaction identity, recipient and event time/order needed for counts and future milestones. Produce separate per-token role/tool aggregates and coverage measures. Never add customer and provider legs into customer spending; unknown amounts remain visible. Assertions submitted through the workflow schedule historical restatement, including dependent aggregates; failures preserve the last good publication and pending retry state.
4. **Add valuation.** Consume the reviewed token metadata rather than introducing a second registry. Add sourced event-time prices or an explicitly selected nominal valuation basis, with versions and freshness/coverage. Use exact arithmetic with stated precision/rounding. Credit face value and stablecoin price are distinct bases; unpriced amounts remain null/partial. No blanket dollar peg or cross-token sum.
5. **Integrate funding provenance.** Consume reviewed credit-lot/allocation outputs when available. Keep FIFO separate from facts; require deterministic ordering, balance conservation, opening-history uncertainty, refund and internal-transfer policies. Avoid creating a second allocator while the funding workstream is active.
6. **Accept the known workflow privately.** Reuse saved receipts and independently sourced operator linkage in a fresh isolated warehouse. Reconcile funding and ten provider legs, preserve unresolved customer-charge meanings, and verify replay, overlap, corrections and publication recovery. No new paid calls or public live fixtures.
7. **Then build adoption.** Establish authoritative account creation and identity/roster coverage before signup denominators. Implement account milestones and synthetic multi-week growth/cohort cases from the adoption contract. Dashboard polish, broader ingestion and cross-protocol comparison follow these gates.

## First implementation acceptance

Steps 1–3 and conservative FIFO integration are implemented locally. The combined follow-up preserves reported versus inferred paid origin and explicit complete-history assumptions. Unlinked refunds/conversion inflows stay unknown; supported refund-restoration/conversion adapters and valuation remain follow-on work.

- Invented funding + customer/provider payment patterns remain distinct; unknowns do not become customer spending by subtraction.
- Fixed independent expected values verify per-token amounts, payment/transaction counts and address unions; repeated equal payments remain separate and overlaps do not duplicate them.
- Tool identity and role can be corrected independently; corrections/retractions restate historical outputs without changing canonical receipt facts or total observed token flow.
- Assertion replay is idempotent; conflicting reuse fails; source-only changes use durable pending work, and failed publication/resume retains the last good artifact.
- Independent audits compare source evidence/assertions to modeled fields and aggregates. Negative controls corrupt roles, tool identity, counts and amounts to prove rejection.
- All existing Node/Python tests and the end-to-end offline eval remain green; extend the eval for this slice. A later review PR must pass the network-disabled container eval.
- Private known-case acceptance retains evidence provenance and incomplete coverage. Public tests and docs contain no user identifiers, authenticated responses, prompts, credentials or acquired fixtures.

No cloud deployment, paid validation or automatic publishing is included. Record actual validation and remaining limitations in STATUS and EVIDENCE when implementation lands.
