# Product objectives and delivery gates

User-confirmed direction, 2026-11-30: understand Mercator adoption, what services accounts use, and how trial usage develops into sustained usage and paid funding. Start with Mercator and MPP; extend to broader agentic commerce only after the first case is trustworthy. This index records priorities and success criteria, not completed capabilities or numerical business targets.

[PRD](PRD.md) owns product scope; [adoption contract](ADOPTION_CONTRACT.md) owns measurement definitions; [current state](STATUS.md) owns implementation and validation status. Update these together when a confirmed decision changes.

| Priority / objective | Evidence of success | Current boundary / next action |
| --- | --- | --- |
| 1. Trust payment decoding before scaling | Independent receipt checks, exact amounts and identities, explicit population exclusions, stable replay/overlap metrics, negative controls and reviewed fixes | Bounded checks pass; full discovery completeness and unsupported formats remain open. Use the [confidence gates](DECODING_CONFIDENCE.md) before each expansion. |
| 2. Explain spending and usage | Separate customer charges, provider costs, funding and refunds; expose USD, token amounts, payment legs, transactions and distinct addresses/accounts by tool | Add sourced economic roles, tool mappings, token metadata/prices and account links; publish unknown/partial coverage. Settlement does not establish successful calls. |
| 3. Explain free versus paid funding | Versioned, conserving allocations that distinguish free, paid, mixed and unknown provenance | Integrate the separate funding workstream's reviewed interface. FIFO is an accounting inference; incomplete history must remain unknown. |
| 4. Measure adoption over time | Weekly acquisition, retention, resurrection and churn; signup cohorts with never-active accounts and correct maturity/censoring | Obtain authoritative creation events and complete account/activity coverage; validate synthetic multi-week cases before production metrics. |
| 5. Understand conversion paths and time to value | Reusable account milestones and arbitrary X→Y intervals, completion fractions and censoring; trial, retained and paying states can occur in different orders | Paid top-up may precede use or $1 spending. Retention X/Y and spend thresholds remain configurable proposed policies, not fixed definitions of a real user. |
| 6. Make improvement repeatable | Acquisition→parsing→models→publication evals, independent expected results, regression fixtures for discovered bugs, review and CI including the offline container | Follow [evaluation](EVALUATION.md). Proposed automated improvements must preserve independent ground truth; no unattended repair/merge service is deployed. |
| Later. Compare agentic-payment ecosystems | Comparable protocol, economic-role, valuation, identity and coverage definitions | Preserve extensibility now; broader protocol benchmarking and ecosystem market share remain deferred. |

Useful companion analyses include time to second use, repeat versus cross-tool use, repeat paid top-ups, free-claim exhaustion, paid-but-inactive and retained-but-free-funded accounts, refunds/failures where execution evidence exists, and attribution/valuation coverage. The adoption contract specifies their prerequisites.

The first dashboard can use cards, charts, date ranges, cadence selectors and segment filters over audited marts. Weekly adoption comes first; daily/monthly options, token/spend-tier/tenure/service-category segmentation and evolving labels remain required scope. Detailed UX follows reliable data. Keep a stable typed fact core with temporal extensible attributes and relationships; new labels must trigger tested historical restatement.

Operational constraints: private live evidence and credentials stay outside Git; public tests use synthetic fixtures. No paid validation or provisioning without explicit authorization. Cloud execution is future delivery work; local acceptance is not a deployed product. Advance only with recorded evidence and explicit remaining gaps, not a single universal confidence score.
