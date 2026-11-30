# Mercator adoption and payment measurement contract

Confirmed direction, 2026-11-30: get Mercator right first, then support other agentic-payment protocols through shared measurement contracts. This document refines METRICS.md for implementation. **This is the complete target contract, not a claim that all metrics exist.** The [local spend/funding slice](SPEND_ATTRIBUTION.md) now implements role/tool assertions and conservative FIFO; valuation and account adoption metrics remain pending. Weekly calendar periods are the initial adoption cadence; configurable daily/monthly analysis remains in scope.

## Questions and measurement boundaries

Measure activation, repeated useful activity, retention and paid funding independently. For every spend view expose USD value, exact token amount, canonical payment-leg count, distinct chain-scoped transaction count, distinct payer addresses and distinct recipient addresses. Report linked account counts separately when supported. Addresses are not people; a provider payer may be an orchestrator rather than its customer. Counts are not additive across tools or overlapping periods.

| Measure | Required evidence / definition |
| --- | --- |
| Gross MPP flow | Positive tagged ordinary transfers; excludes mint/burn; roles may be unknown. |
| Customer tool spending | Identified customer charge legs, excluding wallet top-ups, internal transfers and duplicate provider settlement legs. Gross charges and linked refunds reported separately; net spending only with a stated refund policy. |
| Provider/tool spending | Identified provider settlement legs, grouped by sourced tool/service identity. Parallel, Exa and other labels require dated mappings; fingerprint alone is unresolved. Never sum this with customer charges into a customer-spend total. |
| Successful tool calls | Operator-reported execution events; separate from payments and settled transactions. A charge does not establish delivery. |
| USD spending | Exact atomic amount / 10^verified_token_decimals × sourced price at event time. Store price source, timestamp, stale tolerance, valuation version and availability. Stablecoin nominal USD is a separate explicitly selected basis, never a silent $1 price assumption. |
| Paid top-up | Confirmed externally funded credit to the account, excluding free claims, refunds and internal transfers. Token inflow alone is insufficient. |
| Account created | Authoritative account creation event. Earliest observed address activity is an explicitly named proxy and never silently substituted. |

Unpriced or unresolved amounts stay unknown, not zero. Show valued/unvalued counts and per-token totals, mapping coverage and identity linkage coverage with every aggregate. A partially valued USD sum is labeled partial. If a payment is allocated to multiple tools, preserve a sourced allocation bridge with exact value conservation; do not fan out the full amount to every tool. Tool categories (search, extraction, inference, etc.) are a separate versioned dimension from tool identity, originating interface and orchestrator.

## Funding attribution interface — separate funding workstream

The [wallet-funding checkpoint](WALLET_FUNDING_HANDOFF.md) is integrated through the [durable spend workflow](SPEND_ATTRIBUTION.md). Its conservative FIFO implements part of the following target contract. Opening/history assumptions are explicit; unlinked refunds and conversion inflows remain unknown. Verified restoration/conversion adapters are still pending:

- `funding_lot`: chain/account/wallet/token, source event key, available timestamp and deterministic event order, exact original/remaining atomic units, source class (`free_claim`, `paid_topup`, `refund`, `internal`, `unknown`), source evidence and classification version.
- `spend_allocation`: spend key, lot key, allocated atomic units, rule/version, evidence links, history coverage and uncertainty. Keep source facts separate from FIFO inference.
- FIFO allocates oldest **available** eligible lots first within token and account/wallet scope. Use chain transaction/log order for ties; cross-chain ties need an explicit policy. Do not retrospectively fund an earlier debit with a later top-up.
- Example policy: a confirmed 5-unit free claim funds the first 5 units of eligible spend, then the next confirmed lot. This is an accounting assumption, not tracing of fungible coins or proof of user intent.
- Reconcile all balance-affecting events (fees, refunds, transfers, swaps, burns/mints), not just MPP spends. Preserve lot lineage through verified internal transfers; unlinked transfers remain unknown. Do not call a swapped/refunded free balance paid funding. No cross-token pooling without evidenced conversion lineage.
- For incomplete opening history, allocate the unknown portion to unknown provenance; never force it to paid/free. Allocations must sum to each debit, balances cannot go negative, and allocated + remaining amounts reconcile to adjusted lot credits. Refund restoration/reversal rules must be defined by the owner before production use.

Display free-funded, paid-funded, mixed and unknown spending with basis/version. A split-funded payment can touch both groups: allocate value, but publish mutually exclusive payment classes for additive counts. Distinct addresses/accounts across funding groups overlap and must not be summed. A later funding-class correction triggers affected subsequent allocation/milestone/cohort restatement.

## Weekly growth accounting and cohorts

Calendar weeks are Monday 00:00 UTC to the next Monday, end exclusive. Define activity as at least one eligible customer tool charge in that week for the Mercator account view; expose provider-payer and general MPP-address views separately. Successful-call activity can be a separate selectable, operator-backed predicate. Keep predicate, identity policy and scope fixed across comparisons.

For active set A(w): retained = intersection with A(w-1); acquired = first eligible activity in w with sufficient prior history; resurrected = active now, inactive last week, active in an earlier week; churned = active last week, inactive now. With complete classification require:

- active(w) = acquired + retained + resurrected;
- active(w) - active(w-1) = acquired + resurrected - churned.

If current active entities have uncertain prior history, include a disjoint censored bucket in both identities: active = acquired + retained + resurrected + censored; delta = acquired + resurrected + censored - churned, only when the prior active set itself is fully observed. Otherwise suppress the growth identities.

Uncertain first activity is `newly_observed/censored`, not true acquisition. Suppress new/resurrected splits or carry an explicit censored bucket when history is missing. Missing activity coverage cannot establish churn. Rates with zero denominator are null. Current partial weeks are provisional, and comparisons require matched complete coverage. The present bounded receipt sample cannot support ecosystem growth accounting.

Signup conversion requires a complete authoritative account roster, including never-funded and never-active accounts; creation events only for observed payers are insufficient.

Maintain distinct cohorts: authoritative signup week, first eligible activity week, first paid-top-up week. Signup retention at week offset k uses the original signup cohort denominator, including accounts that never activate. First-use cohorts must not be named signup cohorts. Unmatured offsets and incompletely observed periods are null, not zero. Report cohort size, identity/coverage exclusions, activation fraction and active/paid-funded activity by offset. Elapsed 1/4/8-week conversion windows run from each account’s creation timestamp, separately from calendar-week cohort offsets. A full signup cohort is mature only after its latest signup has had the entire elapsed window. Keep cohort membership fixed under a model version; late history can legitimately move membership and requires a versioned rebuild.

## Event milestones and flexible conversion paths

Proposed `account_milestone` grain: account + milestone definition/version + threshold/value basis (where applicable). Fields include event timestamp, observed/recorded timestamp, source event key, evidence class, identity mapping version, coverage start/end, censoring state and supersession history. Keep underlying events for repeat top-ups and repeated activity; a first milestone must not erase later events.

Initial milestones: account_created, first_free_claim, first_funded (qualifying free or paid credit), first_paid_topup, first_tool_charge, first_successful_call, first_valued_usd_1_spent, second_active_week, and retained_X_of_Y_weeks. Publish X/Y as parameters; proposed exploration is 2 of 4 and 4 of 8 complete weeks, not an already-confirmed universal definition of a real user. Distinguish first **paid top-up** from second funding event: free claim → free claim does not imply paying.

Compute any ordered X→Y latency with explicit eligible population, observation horizon and completion fraction. Missing Y is right-censored, not zero latency; missing X or earlier Y has an explicit reason. Report median/p75/p90 among completers alongside censored counts; do not present completer-only latency as all-user experience. A general pairwise signed interval may retain earlier-Y values, but an ordered conversion metric must disclose/exclude those paths rather than clamp to zero.

The $1 milestone requires valuation completeness sufficient to establish the first threshold crossing; unknown historical prices must not produce a false crossing time. State whether the threshold uses gross charges or net linked refunds and whether a historical crossing remains achieved after a later refund.

Use a state/path view, not a mandatory linear funnel: signup → funded → used → retained, with **paid top-up available before or after first use/retention**. Spending $1 is an optional milestone, not a gate to paying status. Report trial-to-paid within 1/4/8 weeks (only matured cohorts), paying-before-use, repeat top-up, retained-but-free-funded, paid-but-inactive and paid-funded tool usage separately. Account creation and usage can be observed out of order; report those exceptions.

## Additional diagnostics and broader protocol scope

Useful companion measures: time to second use; distinct tools per active account; repeat-tool versus cross-tool usage; concentration of tool spend; unknown-attribution/valuation shares; free-claim exhaustion; time to repeat paid top-up; refunds and execution failure rates when operator events exist. Exclude known internal/test activity only through sourced versioned assertions, never heuristics disguised as facts.

Preserve protocol, protocol version, chain, token and evidence source in canonical facts. Future x402/other-protocol comparisons require matched coverage, comparable customer/provider roles, valuation, identity and time windows. Protocol and orchestrator adoption overlap; never add them as disjoint populations. No claim of ecosystem market share follows from a Mercator-first selected sample.

## Delivery and acceptance gates

1. Decoder: independent receipt checks, alias pairing, supported memo offsets/versions, exact amounts, duplicate/overlap safety, evidence conservation; no unexplained discrepancy before increasing acquisition budgets.
2. Enrichment: sourced tool/role mappings, token decimals/prices, authoritative account events and identity links. Missing inputs remain explicit unavailable metrics.
3. Funding: integrate the funding workstream's reviewed lot/allocation interface; test free→paid, paid-before-use, mixed debit, partial history, refunds, internal transfers, same-block ordering and price gaps. No paid funding inferred solely from an inbound transfer.
4. Adoption: synthetic multi-week histories covering new/retained/resurrected/churned, year/week boundaries, no-use signups, partial weeks, censored histories and users topping up before $1 spend. Validate growth identities, cohort maturity, unioned distincts and milestone ordering.
5. Publication: independent exact oracles and negative controls, source-only label restatement across later affected periods, atomic last-good publication, eval plus reviewer approval. Retain a confidence matrix of validated behavior and unresolved evidence; finite passing cases are not proof of universal correctness.

Core source shapes to add: account events/identity links, operator tool executions/payment links, temporal tool/role assertions, token metadata/prices, funding lots/allocations, account milestones, account-week membership, signup/activation/paid cohorts and publication marts. These feed shared metric definitions; dashboards should not implement accounting rules.
