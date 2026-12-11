# Public tool attribution and metrics

This workflow answers **which tool a public MPP memo identifies**, how many observed transactions carried that identity, and their nominal USD equivalent. It does not prove a tool call succeeded, exclusive address ownership, customer spending, originating UI, or complete ecosystem usage. Address-label research follows [ADDRESS_LABELING.md](ADDRESS_LABELING.md); a shared recipient is not a tool label.

## Evidence-to-model SOP

1. Import verified public receipts/blocks into an isolated snapshot warehouse. Preserve movement identity (chain, transaction hash, log index), positive MPP-v1 eligibility, selected coverage and exact atomic amounts. Exclude self-transfers from this public payment population. Deduplicate before aggregating; overlapping acquisitions add observations, not payments.
2. Review the public catalog snapshot. Keep source URL, raw content digest and observation time. Schema v2 fingerprints the declared realm and, separately, the DNS hostname from an explicitly published HTTPS `serviceUrl`. Never guess aliases from route names, destination addresses or display names. Preserve v1 snapshots unchanged. An upgrade requires explicit catalog approval.
3. Decode the memo's 10-byte server fingerprint and match it using Keccak-256, not SHA3-256. Multiple matching bases for one catalog service count once; multiple service identities remain a shared gateway. No match remains unknown. Client fingerprints and truncated challenge references do not establish originating interfaces or public job joins.
4. Apply the approved catalog with `python -m analytics.public_metrics --home .local/<isolated-warehouse> --catalog-home .local/<approved-catalog>`. The warehouse pins the complete catalog and reviewed token registry. SQLMesh restates historical facts and dependent daily models. New ingested fingerprints use that pinned catalog; changing catalog/registry requires explicit reapplication, not a silent current-file join.
5. Verify per-movement identity, labels, catalog digest and nominal valuation against an independent reconstruction. Verify daily partitions, movement/amount conservation and distinct transaction/payer/recipient counts. Reapply the same snapshot and overlapping receipt selections: totals and identities must be unchanged. Test a conflicting label correction moving historical facts into the shared bucket.
6. Publish only after audits pass. The immutable internal publication contains `public_tools` facts/daily rows and pinned catalog/registry. This is **not** the public website payload; it stays local with other evidence. The existing public exporter independently resolves chain-only fields using an explicitly supplied reviewed catalog, excludes private assertions and requires a fresh catalog. Reconcile its tool totals with the pinned marts before any refreshed public release. Retain coverage and unknown/unvalued amounts.
7. Rank remaining unknown recipients by exact USD descending for investigation. Complete GitHub code search and basic web search; record primary/upstream evidence, contradictions and temporal scope. Exa/Parallel confirmation is selective and spending remains disabled. Propose ambiguous labels to the user; do not convert their confirmation into independently verified public evidence.

## Physical models and metric definitions

`tempo.public_payment_facts` has one row per eligible non-self movement. It retains chain-scoped transaction, payer, recipient and token; atomic amount; service key/name/status; catalog digest; model-inferred evidence and unverified-memo confidence; historical validity; nominal valuation basis and integer `usd_micro`.

`tempo.public_daily_tool_metrics` groups by UTC day, token and service. `movements` counts eligible transfers. `transactions`, `payers`, `recipients` are distinct identifiers within that cell. They are **not additive across cells**: a transaction may contain multiple tool payments. For arbitrary ranges, calculate distincts from facts, never sum daily distinct counts. Addresses are not people.

USD equivalent = `usd_micro / 1,000,000`, based on reviewed $1 stablecoin pegs or credit face values, not market pricing. Atomic sums are comparable only within a token. The current exact micro-USD implementation supports tokens with at most six decimals; applying a registry with a valued higher-decimal token fails explicitly pending a wider exact scale. Unvalued facts have NULL `usd_micro`; daily `unvalued` counts must accompany sums (zero subtotal does not mean zero value).

Example analysis, preserving unvalued coverage and exact integer micro-USD (format the result with decimal arithmetic in the presentation layer; DuckDB division can return floating point):

```sql
SELECT service_name, attribution_status,
       COUNT(*) AS movements,
       COUNT(DISTINCT transaction_id) AS transactions,
       COUNT(DISTINCT payer) AS payer_addresses,
       SUM(usd_micro) AS nominal_usd_micro,
       COUNT(*) FILTER (WHERE usd_micro IS NULL) AS unvalued_movements
FROM tempo.public_payment_facts
WHERE event_date BETWEEN DATE '2026-11-18' AND DATE '2026-11-20'
GROUP BY service_name, attribution_status
ORDER BY nominal_usd_micro DESC NULLS LAST;
```

## Lineage and publication boundaries

```mermaid
flowchart LR
  R[Saved public receipts and blocks] --> V[Offline verified transfers and context]
  C[Reviewed catalog realm and published hostname] --> M[Pinned public service map]
  T[Reviewed token registry and nominal USD basis] --> F[SQLMesh public payment facts]
  V --> F
  M --> F
  F --> D[Daily tool metrics]
  F --> A[Independent fact and aggregate audits]
  D --> A
  A --> P[Immutable local publication]
  P --> E[Chain-only public exporter]
  C --> E
  E --> G[Release reconciliation and privacy guard]
  G --> W[Public dashboard aggregates]
```

Current catalog identities interpreting older memos remain explicitly **historically unverified**. These links are useful public inferences, not high-confidence wallet ownership labels. Private job associations, user prompts and reported funding classifications never enter this resolver. See [generated physical schema](DATA_SCHEMA.md) for columns and SQLMesh dependencies.

## Client/server extension

[CLIENT_SERVER_ANALYTICS.md](CLIENT_SERVER_ANALYTICS.md) is the human-readable ontology and next delivery specification. A memo supplies one optional client and one server fingerprint per movement, not a unique pair per transaction. It owns client-label provenance, payer/sender distinctions, edge aggregation, concentration and growth comparisons. The existing server-only implementation remains the current release.
