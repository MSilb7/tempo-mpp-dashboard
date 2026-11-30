# Wallet-funding checkpoint handoff

Prepared 2026-11-30 for the ingestion/spend-attribution workstream. This checkpoint finishes the bounded wallet-funding investigation and reusable research interfaces. Stop this workstream here; the receiving chat owns SQLMesh role/tool assertions, durable correction/backfill, audited marts and publication.

## Git integration boundary

Branch: `codex/wallet-funding-checkpoint`. The exact checkpoint commit is supplied in the final handoff response and can be found with `git log -1 -- docs/WALLET_FUNDING_HANDOFF.md`.

The checkout started from local commit `71d9ae8` (seeded experiments). **Cherry-pick only the wallet-funding checkpoint commit; do not merge its branch ancestry or copy that unrelated parent.** No seeded experiment implementation, AGENTS instructions, existing SQLMesh model or durable workflow change belongs to this checkpoint. The receiving checkout is newer and includes PR #6 adoption/audit objectives; preserve its documentation when resolving shared STATUS/PRD/design/evidence conflicts. This checkpoint did not edit the receiving worktree or its spend implementation plan.

No push, PR, deployment or cloud scheduling is included. Review described here is local author review and tests, not an independent external review or new remote CI run.

## Interfaces to reuse

| Interface | Contract |
| --- | --- |
| Canonical movement | Existing chain + transaction hash + canonical log index. Transfer/TransferWithMemo aliases count once. All added reports replay verified snapshots before analysis and reject canonical conflicts/source-mode mixing. |
| `data/token-registry.json`, `analytics.tokens` | Schema v1; exact chain/address, symbol, decimals, assetType, approval status, scopes, review date and sources. Five approved research assets. Official-source refresh queues new/changed/missing identities and support-doc changes; it never approves automatically. Registry is a current research policy, not historical acceptance proof. |
| `analytics.funding.build_report(snapshots, config, registry=None, mint_rule=None)` | Research report with per-movement evidence, wallet assertions, independent purpose/counterparty/payment-method labels, exact per-token daily amounts, confidence/evidence groups, unknowns, excluded tokens and incomplete coverage. CLI defaults to the reviewed token registry; library registry-free mode is explicitly marked null and is for research/tests. |
| Wallet assertion | `id`, `chainId`, lowercase nonzero `address`, UTC `validFrom`, exclusive `validTo` or null, timezone-aware `recordedAt`, `evidenceLevel`, `source`. Evidence is operator-reported or model-inferred; overlapping intervals fail. No address-to-person or exclusive-use claim. |
| Movement label | `id`, `transferId`, `field` (`purpose`, `counterparty`, `paymentMethod`), `value`, `recordedAt`, `evidenceLevel`, `source`; optional confidence. Duplicate active movement/field labels fail. No supersession/retraction persistence yet. |
| Purpose vocabulary | Inbound: `paid_top_up`, `free_credit`, `refund`, `unknown`. Outbound: `withdrawal`, `service_payment`, `fee`, `unknown`. Internal: `unknown`. **`service_payment` does not choose customer-charge versus provider-settlement role.** Funding/mint quantities are not revenue or delivery evidence. |
| `analytics.wallet_cohort.derive_cohort` / CLI | Sourced realm fingerprint plus reviewed tokens; separates shared settlement participants from direct/intermediated payer candidates. Single same-transaction credit transfer/burn/payment matching only; ambiguous legs remain unresolved. Every membership result is unconfirmed/model-inferred. |
| `analytics.mint_patterns.profile` / CLI | Sender/destination/memo-shape profiling with optional independently reported purpose anchors and realm candidates. Research only; no automatic classification. |
| `analytics.mint_classification` | Rule validation, per-mint provisional inference and replay-validated labeled evaluation. `data/mach-purchase-rule.json` v1 is exact-identity, type-0x2/direct-destination and memo-time bounded; low confidence only. It expires at the exclusive December 1 event-time boundary. No auto-renewal or payment-method inference. |
| Funding classification opt-in | `--mint-rule` generates labels only for unlabeled approved-token inbound mints. Explicit labels win; disagreements remain visible. Generated labels carry stable ID, recording time and rule digest. Daily `purposeConfidence` plus evidence level prevents inferred/reported totals merging. No rule file means the earlier explicit-only behavior. |
| Reported evaluation anchors | Canonical mint ID, purpose, `basis` user-reported/operator-reported and source. These are separate from funding label schema; do not misrepresent a user report as an operator report when adding durable assertions. |
| `lib/wallet-discovery.mjs` / CLI | Pinned-window sender/recipient scans, row/filter validation, bounded pages, unknown-token exclusion, deduplicated selections split to 100 tx maximum, per-direction gaps and `resumeRequest`. Cursor exhaustion is not provider completeness. Not yet wired into the durable SQLite coordinator. |

`build_report` adds `purposeConfidence` to daily groups and `mintInference` to rows, with rule/registry digests at report level. Treat those as new research schema fields. These artifacts are not validated SQLMesh serving publications and must not be served by the existing browser.

## Findings and uncertainty

- Broad mint evaluation: 202 verified mints, ten pattern matches across nine wallets. Two user-reported paid anchors match; one user-confirmed claim and one operator-confirmed completed refund do not. All four labels come from one wallet; eight matches are unlabeled. Low confidence is deliberate; no calibrated accuracy or cross-wallet validation claim.
- The refund's operator settlement reference, wallet, token and exact amount reconcile to an existing verified mint. No pending refund was polled. Private history summaries and all user associations remain ignored.
- USDC.e realm memos exposed a shared settlement payer; matching MACH transfer/burn legs identified two retrospective customer candidates. The current 400-wallet-movement history comparison is truncated in all four wallet/direction scans; saved resume cursors remain outstanding.
- Supported/documented Mercator assets are USDC.e, MACH and pathUSD. OUSD/USDT0 are recognized wallet-funding assets without established direct acceptance. Another 41 official-list assets are review candidates, not automatically supported or spam.
- Rule evaluation surfaces negative counterexamples but does not automatically revoke rules across publications. A discovered counterexample requires disabling/versioning the rule and explicit historical recomputation. Historical token-support transitions, durable assertion retractions, source freshness scheduling and public serving remain unimplemented.
- No FIFO allocator, opening-balance reconstruction, credit-lot attribution, customer/provider role taxonomy, USD valuation or exhaustive wallet roster is implemented. Do not infer any of these from the research report names.

## Touched files

Production research modules: `analytics/funding.py`, `analytics/mint_patterns.py`, `analytics/mint_classification.py`, `analytics/tokens.py`, `analytics/wallet_cohort.py`.

Acquisition/config: `lib/wallet-discovery.mjs`, `scripts/discover-wallet.mjs`, `data/token-registry.json`, `data/mach-purchase-rule.json`.

Synthetic tests/fixtures: `analytics/tests/make_snapshot.mjs` (optional multi-token/caller/memo cases), `analytics/tests/make_cohort.mjs`, `analytics/tests/test_funding.py`, `analytics/tests/test_mint_patterns.py`, `analytics/tests/test_mint_classification.py`, `analytics/tests/test_tokens.py`, `analytics/tests/test_wallet_cohort.py`, `test/wallet-discovery.test.mjs`.

Documentation: `docs/START_HERE.md`, `docs/STATUS.md`, `docs/PRD.md`, `docs/TECHNICAL_DESIGN.md`, `docs/METRICS.md`, `docs/EVIDENCE.md`, `docs/WALLET_FUNDING.md`, `docs/MACH_PATTERNS.md`, `docs/MACH_CLASSIFICATION.md`, `docs/TOKEN_COVERAGE.md`, this handoff.

## Validation and review

Working-checkout validation: 50 Python tests, 23 Node tests, demo/rule JSON, app syntax, offline ingestion and whitespace checks pass. The Python suite includes existing SQLMesh and offline system/recovery acceptance. Focused live validation exercised only free/public acquisition, source refresh and private read-only completed-refund accounting, then offline replay/reporting. No paid tests or new remote CI/container run.

Local review focused on exact token identity/spoof exclusion, preserved uncertainty, settlement-versus-customer roles, generated assertion schema, explicit-label precedence, confidence segregation, rule expiry/disable/counterexamples and privacy. It caught and repaired a cursor-variable shadowing error and added source-failure reporting; those fixes are regression-tested. The staged checkpoint was exported to a temporary directory without private `.local/` evidence: 50 Python and 23 Node tests, app syntax, JSON validation and offline ingestion passed there too. The 28-file staged inventory excludes seeded-experiment implementation, and a staged-content scan found none of the known private wallet/purchase identifiers.

Private evidence locations are `.local/funding-research/`, `.local/funding-followup/`, `.local/token-coverage/`, and `.local/funding-validation/`. They are not part of the commit and are not required for the synthetic suite. Do not copy raw authenticated responses, user wallet associations, private job IDs, inputs or outputs into repository fixtures. The public documentation preserves aggregate findings without those identities.

## Receiver's next action

Review/cherry-pick the single checkpoint commit, preserve current-main adoption/audit documentation, and map these interfaces into movement-level economic-role/tool assertions. Keep evidence basis, purpose confidence, token metadata, canonical identity and temporal validity distinct. Implement correction/retraction and audited historical restatement in the owned SQLMesh layer before using these research labels in serving publications. Coordinate any semantic changes through the maintained contracts rather than creating a competing registry or classifier.
