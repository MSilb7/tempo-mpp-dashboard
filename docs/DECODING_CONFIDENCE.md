# Decoding confidence gate

Goal: establish trustworthy payment facts and explicit evidence limits before scaling Mercator ingestion or publishing adoption metrics. A larger selected sample improves exercised coverage, not proof of full-chain accuracy.

| Layer | Acceptance | Remaining limitation |
| --- | --- | --- |
| Receipt parsing | Independent raw-log amounts, addresses, token, alias adjacency and memo byte offsets agree with saved canonical movements; synthetic invalid/unsupported layouts fail closed | Provider may omit logs; no independent consensus proof |
| Typed facts | Retained eligible movement evidence agrees exactly with typed identity/date/payer/token/amount/fingerprints and population inclusion | Evidence lineage must stay immutable; this is not external source authentication |
| Models | Independent audits match daily and rolling metrics; no fanout; per-token conservation | Current narrow category models, not account adoption models |
| Replay/recovery | Exact rerun preserves publication bytes; overlap preserves metrics while adding provenance; failures retain last good publication | Local single-writer durability; cloud coordination untested |
| Tool/customer meaning | Sourced role/tool/account mappings, with unknowns retained | Payment settlement is not delivery, tool call count or customer spending |
| Adoption | Complete roster, activity history, valuation and funding lineage meet ADOPTION_CONTRACT.md gates | Selected live windows cannot establish signup/weekly growth denominators |

Every live expansion records fixed block bounds/token allowlist, page/receipt budgets, acquired/rejected/empty/pending windows and source timestamps in ignored local storage. Budget failures leave requested work pending; do not mark the whole interval covered or silently increase budgets. A targeted narrower pilot is a new selection, not completion of the failed wider job.

Reviewers independently assess decoder and metric semantics. Confirmed gaps get a failing synthetic regression and a reviewed fix. Run offline tests/eval, independent saved-receipt checks, exact reruns and overlapping imports before increasing acquisition budgets. Never copy live snapshots or authenticated job summaries into public tests. Confidence statements must identify supported formats and tested layers; unresolved identities, USD prices, funding classes and account events stay unknown.

## Latest assessment — 2026-11-30

The bounded local pass and three reviewer roles (decoder, publication acceptance, metric semantics) completed. Receipt observations agree with the independent checker; the publication conversion gap was fixed with negative synthetic regressions; replay and fresh overlap preserve canonical metrics. All 31 Python tests, 19 Node tests and 14 offline eval checks pass. [EVIDENCE.md](EVIDENCE.md) records sanitized counts and incomplete coverage. This supports high confidence in the exercised formats and pipeline boundaries. Economic-role/tool mapping, USD valuation, account events, funding provenance and discovery completeness remain open gates; do not expose adoption metrics or infer ecosystem coverage from this pass.
