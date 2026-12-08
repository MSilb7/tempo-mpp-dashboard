# Spend attribution and funding workflow

Implemented locally, 2026-11-30. The integrated path is verified snapshots → sourced assertions/policies → SQLMesh → audited atomic publication. It reuses the [wallet funding](WALLET_FUNDING.md) classifier, cohort assertions and [token registry](TOKEN_COVERAGE.md). It makes no live requests, refreshes or purchases. Full publications remain private evidence artifacts, not approved public dashboard inputs.

## Run an offline example

Use a fresh warehouse, the pinned environment from START_HERE, and these entirely invented fixtures:

```sh
node scripts/demo-ingestion.mjs
.local/venv/bin/python -m analytics.cli --home .local/spend-demo load-snapshot .local/synthetic-ingestion.json
.local/venv/bin/python -m analytics.cli --home .local/spend-demo add-payment-assertions analytics/fixtures/payment_assertions.json
.local/venv/bin/python -m analytics.cli --home .local/spend-demo set-funding-policy analytics/fixtures/funding_policy.json
cp .local/spend-demo/latest.json .local/spend-before.json
.local/venv/bin/python -m analytics.cli --home .local/spend-demo add-payment-assertions analytics/fixtures/payment_assertions.json
.local/venv/bin/python -m analytics.cli --home .local/spend-demo set-funding-policy analytics/fixtures/funding_policy.json
cmp .local/spend-before.json .local/spend-demo/latest.json
```

The invented roles separate two equal payment legs in one transaction: funding and provider settlement. Each has 9007199254740993 atomic units; neither their sum nor their count is customer spending or tool-call count. The provider leg has `synthetic_search` as its tool. The funding policy has no opening/history assertion, so both outflows have unknown fund provenance. The mixed free/reported-paid/inferred-paid/refund integration fixture is in `analytics/tests/test_fifo.py`, with independently specified expected amounts.

## Role/tool assertions

`add-payment-assertions` takes an array of 1–1000 assertions. Every assertion contains exactly: `assertion_id`, canonical `transfer_id`, `attribute` (`role` or `tool`), `value`, timezone-aware `recorded_at`, `evidence_level`, `confidence`, `source`, `supersedes_id` (null initially), and `synthetic` matching the warehouse. Accepted role values: `funding`, `customer_charge`, `provider_settlement`, `refund`, `internal`, `fee`. Tool values are sourced stable lowercase IDs, independently of roles and the existing category labels. `unknown` is reserved for absent/retracted assertions.

Evidence may be user-reported, operator-reported or model-inferred. Reported evidence requires `confidence: reported`; inferred evidence requires low/medium/high. These are caller assertions, not authenticated identity or calibrated probabilities. A specific provisional rule's low confidence must not be promoted by an adapter. The current implementation does not automatically import classifier outputs into payment roles/tools.

Corrections name the currently active `supersedes_id`, use a new ID and cannot predate the predecessor's recording time. Set `value: null` to retract an assertion; retractions retain their provenance. Role and tool corrections are independent. Duplicate delivery with identical content is a no-op, ID reuse with different content or an unexplained second active assertion fails. The whole submitted batch is transactional. Targets must already exist in the positive-MPP analytical population; future-only assertions and broad address/fingerprint rules are not supported.

## Wallet funding policy and FIFO

`set-funding-policy` takes exactly: `policy_id`, timezone-aware `recorded_at`, `supersedes_id`, `synthetic`, `assertions`, `registry`, `mint_rule` (null unless explicitly selected), and `openings`. `assertions` uses the shared wallet-membership/purpose/counterparty/payment-method contract; `registry` embeds the reviewed registry version; optional `mint_rule` embeds the reviewed rule version. Their digests, confidence and source provenance survive into publication. Unmatched funding labels fail instead of silently disappearing. Replace the complete policy with a new ID naming its predecessor to correct/retract labels, change the registry, or disable a rule. Identical policy delivery is a no-op. Earlier versions remain retained in the database.

Openings are explicit per-wallet/token assertions with `chainId`, `wallet`, `token`, timezone-aware `asOf`, decimal-string `amountAtomic`, boolean `historyComplete`, `evidenceLevel`, and `source`. A nonzero opening balance has **unknown** origin. `historyComplete` is a sourced caller assumption about the selected history after the opening, never something inferred from exhausted API pagination. The public snapshot coverage flags remain incomplete. If that assumption is unavailable or false, all debit funding provenance stays unknown even if some observed credits are labeled. No user-live sample in this work was assigned complete history.

FIFO uses block order and block-global canonical log index per chain; ambiguous ordering fails. It allocates within each wallet/token and never spends later credits retroactively. A deficit under a complete-history assumption fails publication. Balance-changing outflows consume balances, including fees, burns, withdrawals and internal transfers. Self-transfers retain receipt evidence but produce no FIFO debit or lot reordering. Complete-history openings additionally require continuous wallet-membership coverage through the last selected event; gaps fail rather than hiding debits from the ledger. Internal same-token transfers carry allocated origin/evidence into recipient lots, available at transfer time. Wallet membership and its temporal bounds remain sourced assumptions; no address is silently treated as a person or exclusive Mercator account.

Origins are `free_credit`, `paid_reported`, `paid_inferred`, and `unknown`. `paid_reported` retains user versus operator evidence separately; it is not on-chain proof of paid demand. `paid_inferred` retains the source confidence. Each allocation itself is model-inferred FIFO, regardless of the funding-source evidence. Unknown opening balances, unlinked refunds and cross-token conversion-candidate inflows stay unknown provenance. No supported refund-restoration or verified cross-token conversion adapter exists yet; tokens are never pooled. The provisional mint rule remains opt-in, low-confidence and bounded by its existing exclusive event-time expiry; this workflow does not renew it.

## Models, audit and publication

- `tempo.payment_facts`: positive MPP facts plus transaction/recipient/timestamp/block/log context, independent role/tool assertions and evidence.
- `tempo.daily_spend`: per-token/date/role/tool amounts and distinct transaction/payer/recipient counts, segmented by both assertion evidence and confidence.
- `tempo.allocated_spend`: FIFO debit allocations joined to payment roles/tools where the movement is in the primary population. Wallet-purpose labels remain separate; `service_payment` never silently chooses a customer/provider role. Non-MPP/mint funding stays in the wallet report rather than being added to the primary MPP mart.

Publication adds `spend` and optional `wallet_funding` to snapshot JSON. It retains full assertions, policy, wallet report, FIFO lots/allocations and joined allocation rows. Current USD valuation is explicitly unavailable; amounts remain exact atomic units per token. Registry decimals alone do not establish dollar prices. Distinct counts and split-funded payment counts overlap across groups and cannot be summed. Funds added, provider settlement and customer charges must not be summed as demand.

Source changes create durable pending work. Snapshot/role/funding changes conservatively rebuild the bounded history and FULL attribution models. `resume` retries failures; the previous `latest.json` remains until all audits pass. Existing snapshot warehouses migrate additively on load/resume; demo-only warehouses cannot receive attribution policies. Audits independently check context and assertion-to-fact/model correspondence, exact aggregates, FIFO debit/lot conservation and joins. Funding policy results also replay against hashed saved snapshots; synthetic fixed-value tests independently check FIFO outcomes. This is not consensus verification or an oracle for label truth.

The browser now consumes a minimized projection through a localhost-only preview, synthetic by default with explicit private mode for saved production publications. Reported/inferred origins, source evidence, confidence, provenance references and unknowns remain visible. See [dashboard acceptance and privacy boundaries](DASHBOARD_TESTING.md). USD valuation, supported refund/conversion lineage and account milestones/cohorts remain pending. PR #7 passed container CI; later dashboard changes require their own review/CI acceptance.
