# Wallet funding and outflows

Implemented 2026-11-30: an offline, bounded research report over verified ingestion snapshots. This is separate from the positive MPP payment population, SQLMesh publication and synthetic browser. It includes mints, burns and non-MPP transfers. There is no scheduled wallet monitor or complete Mercator wallet registry yet.

## Evidence and interpretation

[Mercator docs](https://mercator.sh/docs) reviewed 2026-11-30 describe Coinflow purchases minting MACH, free MACH grants, and MACH refunds. MACH is merchant-restricted credit, not a freely withdrawable stablecoin. Neither a mint, its amount, nor an opaque memo proves a purchase. Never label all MACH holders as Mercator wallets: other approved merchants can accept MACH.

Keep four separate dimensions:

- Wallet membership: a chain/address and sourced effective-date interval. A wallet that paid a Mercator-attributed service is an observed payer candidate, not proof it was created by Mercator or exclusively uses it. Prefer an operator-published register; preserve candidate inference separately.
- Purpose: inbound `paid_top_up`, `free_credit`, `refund`, `unknown`; outbound `withdrawal`, `service_payment`, `fee`, `unknown`. Internal cohort transfers remain separate and count once. Burns remain outflows with unknown purpose unless explicitly labeled; they are not assumed cash redemptions.
- Immediate counterparty: exchange, onramp, bridge or other sourced identity. A Coinbase-labeled sender does not establish an Apple Pay purchase; unknown addresses are not automatically self-custody or user-owned. For minting, the transfer sender is zero: any issuer/provider label needs separate evidence.
- Payment method: Apple Pay/card/bank only with transaction-specific purchase evidence. Never generalize one user's checkout method to other transactions from that issuer.

Wallet and classification assertions remain separate from immutable receipt facts. Both operator-reported and model-inferred assertions are supported, and aggregates retain their evidence levels. The reporter rejects duplicate labels, overlapping membership intervals and direction-incompatible purposes. It does not authenticate assertions or resolve conflicting sources automatically.

## Run locally

Acquire bounded receipts with the existing ingestion command and a token allowlist including both credit and stablecoin contracts. Discovery must include ordinary transfers and mint events, not just MPP memos. Save all live snapshots, wallet registers and reports in ignored `.local/`; do not publish the user's wallet association.

Create an assertion JSON file with this shape (invented identifiers):

```json
{
  "schemaVersion": 1,
  "wallets": [{
    "id": "wallet-example", "chainId": "4217",
    "address": "0x2222222222222222222222222222222222222222",
    "validFrom": "2026-01-01", "validTo": null,
    "recordedAt": "2026-02-01T00:00:00Z",
    "evidenceLevel": "operator-reported", "source": "synthetic wallet register"
  }],
  "labels": []
}
```

Labels carry `id`, `transferId` (chain:transaction:canonical log index), `field` (`purpose`, `counterparty`, `paymentMethod`), `value`, `recordedAt`, `evidenceLevel`, and `source`. Use a separate assertion per dimension so provider identity cannot silently establish purchase purpose or payment method. Wallet intervals are UTC dates, end exclusive. Unmatched labels appear in `unusedLabelIds` for review.

```sh
.local/venv/bin/python -m analytics.funding \
  --assertions .local/funding-assertions.json \
  --output .local/funding-report-v1.json \
  .local/verified.json
```

Multiple snapshot paths are supported. Every input is replay-validated through the production canonicalizer; mixed live/synthetic input and conflicting canonical identities fail. Overlapping snapshots count each movement once. Exact integer amounts are aggregated daily per chain/token/direction/purpose/counterparty/method/evidence; no decimals or USD conversion is inferred. Report rows retain canonical facts, wallet evidence and every classification assertion. Observation digests and assertion digests make reruns reviewable. Output creation is exclusive; rerun into a new version after changing assertions. This is full bounded recomputation, not SQLMesh historical restatement or a serving publication.

## Demand metrics and next acceptance steps

The useful demand signals are evidenced paid top-up volume, distinct topped-up wallets, first observed versus repeat top-ups, and subsequent paid service activity. External stablecoin inflow is a separate funding signal until its purpose is evidenced. Preserve free-credit, refund and unknown buckets; never calculate paid volume as total inflows minus known free credits. Token amounts cannot be summed across MACH and stablecoins as dollars without a separately approved valuation policy.

The implemented report provides daily volume and wallet counts by classification. Conversion rates, repeat-funder cohorts, net funding, spend-through and historical first funding are not implemented. They need defined observation windows, sufficient history and wallet-registration coverage. A partial-history first observation is not lifetime acquisition. Recycled funds, internal transfers, subsidies and refunds can inflate apparent demand. Do not describe net flow as revenue or user count.

Next: establish a sourced wallet cohort and independently evidenced purchase/grant/refund samples; verify whether issuer callers or memo formats reliably separate these events, including negative controls. Add counterparty mappings with historical validity and reviewed provenance. Then implement bounded wallet-history discovery with explicit missing-provider/history coverage, persist assertions through the existing restatement workflow, audit derived metrics, and connect approved publications to UI. Withdrawal destinations use the same evidence discipline; a transfer to an exchange does not prove fiat cash-out.

## Mint-pattern investigation

[Mint-pattern findings and acceptance gates](MACH_PATTERNS.md) record the 2026-11-30 comparison of 101 verified mints across three transaction-sender clusters. A purchase-associated padded memo pattern is promising but unvalidated; opaque memos and shared senders do not yet distinguish claims/refunds. The new `analytics.mint_patterns` profiler keeps candidate wallet relationships and reported anchors separate from automatic classifications.

## Multi-token coverage update

The funding CLI applies the reviewed [token registry](../data/token-registry.json) by default; pass `--registry` for an explicitly reviewed alternative or synthetic fixture registry. Rows/daily groups carry sourced token metadata, registry digest, per-token selection/history flags, excluded-token counts and possible cross-token flow flags. [USDC.e findings and token coverage](TOKEN_COVERAGE.md) distinguish customer candidates from shared settlement payers and document current assets, future-source review and resumable scans.

## Optional confidence-qualified purchase inference

Use `--mint-rule data/mach-purchase-rule.json` to apply the [reviewed provisional rule](MACH_CLASSIFICATION.md). Generated labels remain model-inferred/low-confidence; explicit purpose assertions take precedence. Daily groups now include `purposeConfidence` (reported, low, unspecified or unknown for current inputs). Do not add inferred amounts to confirmed-paid totals or map `service_payment` directly to customer/provider roles.

## Durable integration

[The spend workflow](SPEND_ATTRIBUTION.md) now persists versioned funding policies, reuses this report and token registry, and adds conservative FIFO plus audited SQLMesh publication. User-reported evidence is accepted distinctly from operator reports; neither is chain proof. Inferred classifications cannot claim reported confidence. The standalone research CLI remains available. Refund restoration, verified conversion links and USD valuation are still unsupported.
