# MACH mint patterns and wallet identification

Research date: 2026-11-30. This page preserves the initial bounded observations. A later [low-confidence provisional classifier](MACH_CLASSIFICATION.md) now uses an expanded sample and independent claim/refund anchors; it is not a complete wallet register. Raw acquisitions, recipient identities and the user's purchase association stay in ignored `.local/funding-research/`.

## Initial sample and observations

Two anonymous Tempo transfers API pages selected the latest 100 MACH mints available to the probe, spanning November 28 21:43:35 UTC through November 30 18:55:12 UTC. The supplied wallet's three indexed mints added one older event on November 18; the other two overlap the 100-event sample. The production receipt/block verifier checked all selections against finalized RPC blocks. A separate 50-movement sample from 26 recent MACH transactions included two overlapping mints and 24 transfer/burn pairs. Combined evidence contains 149 distinct canonical movements, including 101 mints to 38 distinct recipient addresses.

The API still returned a cursor after page two. This is a recent, activity-selected sample, not full history, a random sample, or proof of indexer completeness. Wallet-specific pagination exhaustion is not proof of complete history either. Preserve sample limits when discussing the counts.

Sender aliases below are local research clusters, not verified operator identities. Full sender addresses and per-movement provenance are in the ignored report; no customer association is published here.

| Cluster | Observed mints | Recipients within cluster | Memo shape | Interpretation |
| --- | ---: | ---: | --- | --- |
| A | 5 | 5 | 20 zero bytes followed by 12 nonzero-capable bytes | Includes the one user-reported paid purchase. Four other events remain unconfirmed. |
| B | 73 | 12 | Full-width opaque bytes32 | Mixed amounts, including seven 5,000,000-atomic-unit events. Purpose unresolved. |
| C | 23 | 23 | Full-width opaque bytes32 | Every amount is 5,000,000 atomic units. Grant-like distribution, not proof of free claims or of Mercator membership. |

Recipient counts overlap between groups; do not add them as unique wallets. In cluster A, interpreting the first four bytes of the trailing 12-byte value as a big-endian Unix timestamp yields a value 0–3 seconds before the block timestamp in all five observations. This is consistent with a timestamp-bearing identifier (possibly an ObjectId-like layout), but the encoding and meaning are unverified. Never decode it as an Apple Pay flag or a purchase receipt without independent evidence.

The supplied wallet's earlier 5,000,000-unit mint and later 300,000-unit mint both came from cluster B. Their purpose has not been independently confirmed in this investigation. Even a later confirmation would be two labeled examples, not a validated universal rule. A five-million-unit threshold cannot distinguish purchases from grants: the known purchase itself has that amount. Opaque memos have no observed common purpose prefix. No hashing/preimage guess is treated as an explanation of them.

Three representative public transaction objects were inspected, one per sender. Cluster A's example uses transaction type 0x2; B and C use 0x76 with explicit call arrays. Each selected call targets MACH with the same selector and matching recipient, amount and memo words. Transaction-type differences are additional observations, not funding purpose labels. The receipt's top-level sender is distinct from the zero address in a mint Transfer event, and is not generally proof of an internal caller. The profiler calls it `transactionSender`; it does not silently use it as an issuer identity. Transaction-body probes are supplementary public RPC evidence and are not part of the canonical snapshot schema.

## Second reported purchase follow-up

A subsequent user-reported purchase was matched to a unique new mint in the supplied wallet's bounded inbound history and verified through the existing finalized receipt/block pipeline. It has the same transaction sender, type 0x2 and left-padded 12-byte memo shape as the first reported purchase, with a different amount and memo. Its candidate timestamp is one second before its block timestamp. This is a new observation matching the previously described pattern, not a rule fitted after the fact.

The combined research report now contains 102 distinct mints (151 movements including the prior activity sample and the new fee transfer). Cluster A grows from five to six mints, still across five recipients, with two user-reported paid-purchase anchors and four unanchored events. Both confirmed-method examples came from the same reporting wallet; this does not validate other wallets, other checkout methods or specificity against grants/refunds. Apple Pay remains user-reported metadata, not a decoded chain attribute. No automatic classifier is approved. The original sample counts above are preserved as the earlier baseline.

New private artifacts are in ignored `.local/funding-followup/`: inbound candidate page, verified snapshot, two sourced purchase anchors (including user-reported method) and recomputed pattern report. No wallet association, transaction ID or raw memo from the new example is published here.

## Mercator wallet identification

Three different relationships must remain separate:

1. MACH mint recipient: established by selected chain events; establishes neither the application that created a wallet nor its merchant affiliation.
2. Observed Mercator-attributed payer candidate: positive ordinary transfer with a sourced Mercator realm fingerprint. The public docs identify `mercator.sh`; a free RPC `web3_sha3` calculation gives the first-ten-byte fingerprint `0x83a8a0213f44e8352fbc`. A memo is unauthenticated attribution, not proof of control or exclusive use.
3. Operator-confirmed account wallet: a register or account-specific operator record, with provenance and effective dates. No public complete register was found or acquired in this investigation.

The 24 observed recent MACH payment transfers have no MPP memo, and each is paired with a burn. They therefore supply zero Mercator realm matches. The optional realm matcher cannot recover identity from these events. The shared recipient/redemption route is not by itself a Mercator-specific identity. The inspected public docs say MACH supports approved merchants, including Mercator; broad MACH holders must not become a Mercator cohort by default.

## What can establish reliable classifications

[Mercator's published OpenAPI](https://mercator.sh/openapi.json), inspected 2026-11-30, provides useful reconciliation contracts:

- `Claim` includes status, wallet, amount and `transaction_hash`. The status endpoint requires a claim capability; it is not a public enumeration API. The schema supports 5,000,000 and 100,000,000 atomic-unit grants, so a five-million-only heuristic would also miss supported campaigns.
- `FundingOrder` includes status, wallet, cents and `mint_transaction`. Account funding routes require an authenticated wallet session. Successful order creation alone is not a completed purchase.
- [Mercator docs](https://mercator.sh/docs) describe MACH refunds and independently pending/failed refund settlement. An execution status or merely nearby payment does not prove a refund settled.

No authenticated claim/order/job records were fetched, no claims were initiated, and no purchases or jobs were submitted. No public server-side mint-purpose implementation was located in the inspected sources. The repository searches and public client/docs are insufficient to establish how opaque memos are constructed.

Next acceptance step: reconcile independently labeled purchases, claims and settled refunds to exact canonical mint identities, including examples from shared senders and historical rotations. For claims/orders, check completed/funded state, wallet, token, amount and mint receipt; transaction hashes with multiple mints require leg-level disambiguation. For refunds, require an explicit settlement reference, not an amount/timing guess. Preserve user-reported versus operator-reported evidence. Hold back separate examples for testing, report false positives and unknown coverage, and test other MACH merchants as negative controls before promoting any rule. Until then all pattern-derived purposes remain unknown. Apple Pay still needs payment-method evidence beyond a generic purchase classification.

## Reproduce the comparison

`analytics.mint_patterns` accepts the existing verified snapshots, checks them through offline replay, deduplicates movements, rejects conflicting evidence/source-mode mixing and groups mints by chain/token/transaction sender/destination/memo shape. It retains source digests, exact amounts, raw memos and optional reported anchors. It never emits automatic paid/free/refund labels or confirmed Mercator membership. The funding reporter's explicit assertions remain a separate input.

```sh
.local/venv/bin/python -m analytics.mint_patterns \
  --output .local/mint-pattern-report.json \
  .local/mints-verified.json .local/other-verified.json
```

Optional `--anchors` accepts a JSON array of `{transferId, purpose, basis, source}` records. Purpose is `paid_top_up`, `free_credit` or `refund`; basis is `user-reported` or `operator-reported`. Anchors must uniquely reference observed mints. Purpose collisions within a sender/shape group are surfaced, not resolved. Absence of a collision with zero or one labeled example proves nothing. Optional `--realm` accepts `{fingerprint, source}` and adds unconfirmed payer candidates from matching MPP transfers; it never infers membership from minting. Output creation is exclusive and owner-only. Use a new path when recomputing with revised evidence.
