# Which early payment paths predict durable demand?

December 16, 2026 · Research roadmap and executable synthetic example. See the [adoption contract](ADOPTION_CONTRACT.md) and [metric rules](METRICS.md). No live cohort estimates. No change to public totals.

## Decisions

| Decision | Evidence to seek | What to try |
| --- | --- | --- |
| Who to acquire | Future ecosystem spend per original entrant, reach and concentration by entry path | Test a specific workflow with a plausible audience. Enrichment could serve sales or recruiting. Validate intent independently. |
| What to teach first | Early actions disproportionately common among later repeat or high spend accounts, then validated forward | Randomly encourage the action among eligible entrants and measure incremental retention and spend by assignment. |
| What to recommend next | Sustained activity after adding a service relative to comparable accounts still eligible at the same age | Test a complementary service suggestion. |
| Which integrations to maintain | Same-path reuse, ecosystem return, expansion and absolute spend | Protect recurring destinations and entry points whose customers migrate elsewhere. |

## First runnable slice

Run `python -m analytics.path_economics` and `python -m unittest analytics.tests.test_path_economics` in the project environment. Inputs are invented, uniquely ordered positive gross customer charges in a single unit, with resolved account and client/service pair. No raw transfer reader. Day zero is the start of the observation sample. Select accounts first observed on days 0–6. Relative to each first charge, measure days 0–6 for early behavior, 0–29 for baseline and 30–59 for outcomes. Require all intervening days through the last entrant's follow-up. Missing coverage suppresses the comparison.

- **First path** assigns each entrant once. **Baseline path** includes everyone in that entry cohort using the pair at least once during baseline. Membership can overlap across pairs. An established-account calendar-month report would drop the entry-week filter and freeze all active accounts in the chosen calendar month.
- Freeze membership before follow-up. A first-time Apollo adopter in month two contributes zero to both sides of the month-one Apollo cohort comparison. Their activity can count toward the ecosystem outcome of another entry cohort. Service across clients is a separate grouping.
- Divide future ecosystem spend by original N, counting inactive members as zero. This equals return fraction times mean spend among returners when any return. Report path return and ecosystem return over the same N. Their difference is the fraction returning only elsewhere.
- Within that fixed set, divide follow-up path spend by baseline path spend. Separately divide follow-up ecosystem spend by baseline ecosystem spend. Use ratios of sums. A zero denominator is undefined. Expansion can exceed 100%. These are gross payment volume ratios. Revenue retention would need actual revenue and a refund policy.
- In the fixture two enrichment entrants spend 20 there and 5 elsewhere. One returns and spends 30 on search. The other stops. A search entrant subsequently spends 20 on enrichment. Enrichment cohort results are 15 future units per entrant, 50% ecosystem return, 0% same-path return, 120% ecosystem spend retention and 0% path spend retention.

## Work in order

1. **Done in the example** — first-path economics, gateway versus destination comparisons and early action prevalence among later high spenders versus others. The exploratory top fraction defaults to 10%, rounded up with all cutoff ties included. Report the realized group sizes and threshold. Suppress the comparison when the cutoff is zero or no comparison group remains. The three-account example tests arithmetic only.
2. **Next** — implement the revision boundary below. Exercise identity splits, merges, role changes, unknown paths and late first events on synthetic history. No acquisition or historical backfill authorized.
3. Compare first path with first-week most frequent, highest spend, capability and combinations. Keep ties explicit. Compare later top 5/10/20%, absolute thresholds, active in four of six subsequent weeks and sustained high spend. Show N, reach, median, largest and top 1% shares and results without the largest spender. Keep denominators stable across cuts.
4. Search activation candidates. Let AI propose testable definitions. Enumerate thresholds deterministically, including 2–7 distinct active days in week one, repeat use, breadth, funding and combinations. Log every candidate, window and exclusion. Measure later return and spend for adopters and nonadopters, including zero spend. Group nearby thresholds and prefer stable ranges. Predefine a useful effect and precision, adjust for multiple testing and confirm frozen candidates on later untouched entry weeks. Use account-level resampling for uncertainty. Avoid optimizing on the holdout. Compare within acquisition week, client, known prior funding and pre-action experience. Keep sophistication signals observable and time-bounded. Associations justify experiments.
5. Reconstruct journeys separately within an evidenced workflow and across an account's chronological history. For example, test weather → search → enrichment → extraction against shorter prefixes. Retain repeats, unknowns, elapsed times, drop-off and simultaneous unordered steps. Distinguish next distinct adoption from next charge. Compare equal follow-up from each eligible step. A batch of provider payments cannot establish an ordered customer journey.
6. Evaluate 60/90/180-day spend, expansion, contraction and churn alongside uncertainty, acquisition costs where known and intervention results. Publish a recommendation only with cohort dates, sample quality, evidence limitations and a falsifiable next experiment.

## Revision boundary

The study rebuilds from scratch on each call. Its digest identifies sorted inputs, coverage, revision and percentile. The caller supplies the revision. There is no automatic warehouse trigger yet.

For integration, consume a single validated projection of customer charges from the attribution owner. Retain canonical keys, time and evidenced order, typed identity, role, path, confidence, funding, valuation basis and coverage. Preserve facts, operator assertions and inferences separately. Quarantine unresolved identities and shared payers, report excluded counts and amounts, retain unknown path buckets and suppress unsupported comparisons. Never allocate one charge to every provider leg. Publicly visible samples can favor certain services. No inference of delivery, people or paid demand from settlement.

Pin source snapshot, attribution, identity, label, valuation, coverage and metric versions. On any change invalidate dependent results. Start with a complete rebuild from retained history. Recompute both old and new identities, first dates, path membership, outcomes, population percentiles and rankings together. Compare against clean replay, reconcile charge totals and exclusions, validate coverage and publish atomically only after review. Retain the prior audited revision for rollback. Distinguish reprocessing existing facts from acquiring missing history.
