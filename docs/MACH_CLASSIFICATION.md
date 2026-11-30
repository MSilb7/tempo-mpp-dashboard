# Provisional paid MACH classification

Reviewed 2026-11-30. The product distinction is paid versus free funding; identifying Apple Pay is unnecessary and is not attempted.

## Evidence and result

The earlier sender/memo hypothesis was checked against another 100 older MACH mints, verified through the production receipt/block parser. Together with the prior sample and follow-up purchase, the evaluation covers 202 distinct mints. Ten match the rule across nine recipient wallets; eight of those matches have no independent purpose label. The older 100-event addition includes four matching mints and 96 nonmatches. Neither group is ground truth merely because it matches a pattern.

There are four independent purpose anchors, all from one reporting wallet:

| Reported purpose | Provenance | Rule outcome |
| --- | --- | --- |
| Two paid purchases | User confirmation, reconciled to verified mints | Both match |
| One free-credit claim | User explicitly confirmed the earlier claim receipt | Does not match |
| One refund | Authenticated operator summary reports refund completed; settlement reference, wallet, token and exact amount match the verified mint | Does not match |

The free claim and refund share the other observed sender and opaque memo shape. Sender alone cannot separate those two purposes. Labeled evaluation counts are 2 true positives, 2 true negatives, 0 observed false positives and 0 observed false negatives. **These four examples do not establish population accuracy, a false-positive rate, or cross-wallet generalization.** The other-wallet observations only test structural recurrence. Confidence is therefore **low, provisional and uncalibrated**, not a percentage.

Only completed-refund accounting metadata was read; no pending refund was polled, no outputs were requested and no new job, purchase, claim or payment was created. All authenticated metadata, private references, wallet associations and anchor records remain in ignored `.local/`. Public fixtures are synthetic.

## Rule v1

[data/mach-purchase-rule.json](../data/mach-purchase-rule.json) pins the version, exact mainnet MACH contract and observed transaction sender, validity interval, recording time, source and limitations. `analytics.mint_classification.classify_mint` expects a verified canonical movement with its corresponding receipt; the evaluator and funding reporter perform receipt replay before invoking it.

A positive mint matches only if:

- Chain, token and transaction sender match the reviewed exact-address rule.
- Receipt identity/block identity match the movement, status is successful, type is 0x2 and the direct transaction destination is the MACH token.
- The memo has 20 zero bytes followed by 12 bytes; interpreting the first four of those 12 bytes as a big-endian Unix timestamp puts it 0–60 seconds before the block time.
- Event time is within the explicit UTC interval, November 18 inclusive through December 1 exclusive, 2026. The rule is not disabled.

The 60-second tolerance is a conservative engineering bound, not a fitted confidence interval; previously observed matches were within three seconds. Type 0x76, indirect/ambiguous routes, changed senders/tokens, missing memos, future/stale timestamp candidates, events outside the interval and zero values abstain. Every nonmatch remains **unknown**, never automatically free credit or refund. No amount threshold or payment-method inference is used.

Match output is `purpose: paid_top_up`, `evidenceLevel: model-inferred`, `confidence: low`, `confirmedPaid: false`, plus rule ID/version/digest and reason. The separate reported anchors are not rewritten as chain facts. A known negative matching the rule is a counterexample; the evaluation gate becomes false. Any such discovery requires disabling/revising the rule before reuse. The evaluator is a review gate, not a durable automatic revocation service.

## Evaluation and funding integration

```sh
.local/venv/bin/python -m analytics.mint_classification \
  --anchors .local/anchors.json \
  --output .local/classifier-evaluation.json \
  .local/verified-one.json .local/verified-two.json

.local/venv/bin/python -m analytics.funding \
  --assertions .local/wallet-assertions.json \
  --mint-rule data/mach-purchase-rule.json \
  --output .local/funding-with-inferences.json \
  .local/verified-one.json .local/verified-two.json
```

Classification is opt-in through `--mint-rule`; it does not change the primary MPP mart, mint profiler or browser. Only approved-token inbound movements without an explicit purpose assertion receive generated labels. Explicit labels always win, and disagreements with the pattern remain visible in `mintInference.conflictsWithExplicitPurpose`. Generated labels carry stable IDs, source, recording time and rule digest. Daily groups include `purposeConfidence` as well as evidence levels, so low-confidence inferred paid amounts remain separate from reported amounts. Consumers must not collapse those dimensions into a “confirmed paid” metric.

Exact user-reported anchors currently belong to the research evaluator; they are not automatically converted to `operator-reported` funding assertions. The funding assertion vocabulary remains operator-reported/model-inferred. The downstream attribution owner must preserve the distinct source basis if importing user-reported labels into durable assertions.

Re-evaluate a new rule version before extending validity or changing the sender/timestamp criteria. Preserve old rules/report digests and rerun the bounded report. Durable supersession/retractions, historical restatement and publication are owned by the SQLMesh attribution workstream; this checkpoint does not implement them. `service_payment` remains a purpose and does not choose customer-charge versus provider-settlement economic role.

## Validation and remaining uncertainty

Synthetic tests cover matching, wrong sender/type, mint versus transfer, zero amount, opaque/future/stale memos, exclusive validity end, disabled rules, reported-negative counterexamples, unlabeled evaluation, explicit-label precedence, persisted-label schema, token exclusion and confidence/evidence separation. Live evidence verifies the four labels and the broader structural pattern. More independently labeled wallets, other checkout routes, issuer rotations and independent provider completeness remain needed. No universal purchase detector or exhaustive history is claimed.
