# Token coverage, payer candidates and wallet flows

The [broad Usage campaign](CAMPAIGN_INGESTION.md#broad-mpp-discovery) separates native token discovery from metadata review and valuation. The wallet funding policy below remains separately scoped. Registry membership is not required for Usage acquisition.

Updated 2026-11-30. Token breadth, wallet membership and historical completeness are separate questions. None of the current reports claims exhaustive Mercator or chain coverage.

## Reviewed token universe

[data/token-registry.json](../data/token-registry.json) is the reviewed chain/address allowlist, with display metadata, asset type, scope, sources and review date. Symbols are display labels, never identity or approval criteria. The default funding CLI now applies this registry; custom synthetic fixtures need their own synthetic registry. The lower-level Python function retains optional registry-free research compatibility and explicitly emits null registry provenance in that mode.

| Asset | Scope supported by the reviewed evidence |
| --- | --- |
| USDC.e | Mercator-denominated payments and wallet flows |
| MACH | Purchased/granted/refunded merchant credit and wallet flows; not a cash-equivalent stablecoin |
| pathUSD | Documented Mercator auto-swap funding path; also network fees |
| OUSD | Recognized Tempo asset monitored for wallet funding; direct Mercator acceptance not established |
| USDT0 | Recognized Tempo asset monitored for wallet funding; direct Mercator acceptance not established |

[Mercator docs](https://mercator.sh/docs) name USDC.e, MACH and pathUSD. Exact identities and decimals are corroborated against the [official Tempo token list](https://tokenlist.tempo.xyz/list/4217), documented in [pinned Tempo source](https://github.com/tempoxyz/docs/blob/b028c2ad545ecadd36b06eda04505f84c70e1887/src/pages/docs/quickstart/tokenlist.mdx). The official list currently contains 46 entries, including assets beyond ordinary stablecoins. The other 41 are visible review candidates, not approved Mercator payment assets and not automatically called spam. Adding all listed yield/wrapped/non-USD assets as interchangeable stablecoins would misstate scope.

No contract gets approved because its symbol resembles USDC, because a wallet receives it, because an API calls it a stablecoin, or because someone forges an MPP memo. Unapproved-token candidate rows are counted separately during discovery and cannot introduce receipt selections by themselves. Raw receipts can contain unapproved logs, but the funding report excludes unapproved canonical movements too. Spam using an already approved real token is a different problem: receipt alone does not establish paid top-up purpose, so unattributed/dust receipts remain unknown rather than evidence of demand.

## Catching future assets and support changes

Run a free trusted-source refresh as part of future ingestion/review operations:

```sh
.local/venv/bin/python -m analytics.tokens \
  --refresh-home .local/token-sources \
  --output .local/token-review-new.json
```

The command reads only the official mainnet token list and Mercator's public documentation; redirects are rejected, reads are bounded, and no payment/authentication is attempted. It stores content-addressed source copies and reports new identities, changed decimals/symbols, missing entries, source-access failures and whether Mercator's support document changed. Unknown or changed sources produce review work, never automatic promotion. A source fetch failure is explicitly incomplete, not “no changes.” Offline replay uses `--tokenlist saved-list.json` instead of `--refresh-home`.

Review new candidates against operator support evidence and exact chain/address metadata, classify stablecoin versus credit/other, then update registry scope and review date. Additions must trigger historical re-acquisition for that token as well as report recomputation: old snapshots with a narrower allowlist are not magically complete. Registry digests accompany reports. Token removal must preserve historical evidence and review the historical interpretation rather than silently relabeling old flows. The initial registry is a current research inclusion policy, not proof of acceptance on every historical date; temporal support transitions remain future modeling work.

This refresh command is implemented and was exercised successfully. It is not yet scheduled or connected to a deployed cloud ingestion loop. Its initial run queued 41 unreviewed official-list identities and found no change to the saved Mercator support document.

## What USDC.e memos revealed

The initial USDC.e query returned 50 indexer rows over roughly 45 seconds on November 30. Receipt verification with the expanded allowlist produced 72 canonical movements from 32 receipts. Five USDC.e transfers carried the documented Mercator server fingerprint, but all five had the same settlement payer. In each transaction, another address transferred MACH to that payer, an equal MACH amount was burned, and an equal atomic USDC.e amount went out with the Mercator memo. MACH and USDC.e both have six decimals in the reviewed registry.

`analytics.wallet_cohort` preserves this as a model-inferred three-leg relationship. It requires one positive credit transfer, one matching burn and one matching realm payment within the same transaction, with matching credit identity/amount and equal declared decimals. Ambiguous multi-leg cases remain unresolved. It separates settlement participants from customer candidates, and recognizes direct realm-attributed payer candidates separately. Realm memos remain unauthenticated claims, not proof of application ownership. Amount equality here is a narrow linkage check, not a general valuation/exchange-rate rule.

These five matches yielded two retrospective customer candidates. The shared settlement address was excluded from that customer cohort. A direct payer can still be an intermediary when supporting evidence is missing; no candidate is promoted to confirmed Mercator membership automatically.

```sh
.local/venv/bin/python -m analytics.wallet_cohort \
  --realm 0x83a8a0213f44e8352fbc \
  --output .local/cohort.json .local/verified.json
```

Review candidates before building sourced wallet assertions for the funding report. Preserve the cohort's transfer references and source-snapshot digests. Looking backward at these selected wallets is a retrospective cohort, not a claim they were registered with Mercator at the start of that history.

## Inbound and outbound comparison

For the same two candidates, bounded discovery selected the latest 100 outbound and 100 inbound rows each, with a fixed maximum block. Four batches totaling 400 selected transactions were receipt-verified. The combined selected evidence covers wallet events dated November 24–30, with different observation windows per wallet/direction. All four scans hit their page cap and have more history; this is not a full-period or lifetime accounting statement.

| Token | Observed wallet inflow | Observed service-payment outflow | Confirmed withdrawals |
| --- | ---: | ---: | --- |
| MACH | 91.755050 (200 mints, purpose unknown) | 1.685000 across 131 payments | None established in the selected sample |
| USDC.e | None observed in this selection | 1.296000 across 69 payments | None established in the selected sample |
| pathUSD, OUSD, USDT0 | No selected wallet movements | No selected wallet movements | None established in the selected sample |

Service-payment classification is model-inferred from direct Mercator memos or the narrow credit-redemption relationship. Inbound MACH is not automatically free credit, paid funding or a refund. Absence of selected USDC.e inflows despite outflows is evidence that the history is incomplete, not evidence that the wallet spent nonexistent money. Some pathUSD fee movements occur elsewhere in acquired receipts; they were not movements of these two wallets. Treat unobserved wallet/token combinations as missing history, not proven zero balances or lifetime activity.

The funding report segments by exact token identity and sourced symbol/decimals/asset type. It retains inbound/outbound/internal direction, economic purpose, counterparty, method and evidence level. It marks same-wallet, same-transaction cross-token in/out candidates so gross receipts are not blindly treated as new external funding. No cross-token USD total or conversion netting is performed. USDC.e spent by the settlement intermediary must not be added to the customer's MACH spend as a second customer purchase. Outflows remain unknown unless separately labeled; a service payment is not a withdrawal, and an exchange destination is not proof of fiat cash-out.

## Resumable discovery and coverage gaps

`scripts/discover-wallet.mjs` wraps `lib/wallet-discovery.mjs`. Request JSON contains `chainId`, `wallet`, reviewed `tokens`, inclusive `fromBlock`/`toBlock`, and a page budget. It queries both `sender` and `recipient`, checks every returned row against the requested address/window, deduplicates transactions and splits approved-token receipt selections into batches of at most 100. Unknown tokens are listed by chain-scoped request/address, never promoted from metadata.

```sh
node scripts/discover-wallet.mjs .local/request.json .local/discovery.json
```

Each result records exhausted/capped pagination independently by direction. When capped, `resumeRequest` retains the fixed window and opaque cursors for unfinished directions; save it as the next request. Verify each nonempty `selections` entry with `scripts/ingest.mjs`, then combine snapshots in the funding report. Empty selections remain acquisition evidence and must not be sent to the nonempty receipt CLI. Repeated cursors and filter mismatches fail closed; HTTP 402/429 or other errors stop without payment. The saved cursors are local evidence and stay ignored.

The live investigation saved refreshed resumable manifests for both wallets, with receipt selections matching the original acquisitions. Exhausting those cursors will still only establish indexer pagination exhaustion, not independent provider completeness. This wallet discovery is a local resumable candidate scan, not yet integrated into the SQLite durable ingestion coordinator; operators must preserve manifests and verify batches explicitly.

Remaining coverage gates: drain outstanding wallet history, reconcile provider/token coverage, validate other independently identified wallets, review additional token support and historical changes, and separate missing off-chain data. Mercator's Stripe USD rail is not recoverable as a token-transfer cohort; its Base USDC provider spending is a separate downstream population, not customer wallet funding. Complete Tempo token selection would not make either of those populations complete.
