# Public address labeling workflow

Status: MVP specification and research runbook; workflow automation and resolver integration are not implemented. Confirmed user direction, December 10, 2026. Applies across chains; start with the dashboard Unknown recipient ranking. Existing catalog/memo resolution remains independent.

## Input and outputs

Input: chain namespace/ID, canonical address, selected period, USD valuation basis, amount, distinct transactions and coverage. Prioritize unresolved recipients by USD-equivalent value descending in the selected period, using exact underlying values. Transaction counts are supporting context, not an alternative research priority. Keep unvalued recipients explicitly unvalued rather than treating them as zero USD. Store live research/evidence under ignored `.local/address-labeling/`.

Maintain three separate outputs: accepted high-confidence labels, review proposals, and unresolved/rejected records. Only accepted high-confidence labels are eligible for a future public resolver. Unresolved is a valid result. User approval of a tentative candidate is a user-reported assertion, not independent public verification; preserve that distinction.

## Research procedure

1. Complete the mandatory baseline below: direct GitHub code search plus basic agent web search for every address. Use Exa or Parallel selectively for additional confirmation/deeper discovery, not both automatically. Log queries, dates, failures and negative results; absence from search is not evidence of absence.
2. Prefer explicit recipient declarations on an authenticated official domain or original operator repository. Follow directories/provider labels to their underlying evidence. Multiple sites copying one feed are one source, not independent corroboration.
3. For GitHub, inspect fork status, parent/source repository, canonical upstream, exact file and commit permalink, introducing commit and deployment/network context. Check whether the address is an example, test fixture or copied config. A fork's owner is not the wallet owner. Even upstream code does not prove deployment or current control.
4. For Arkham and similar providers, record provider, original label, chain, retrieval date, evidence and access/publication restrictions. Use ordinary browser access when permitted; do not bypass login, anti-bot controls or paywalls. Provider confidence is not automatically our confidence. No paid queries or jobs.
5. Separate entity/operator, gateway, service, endpoint, wallet role and originating interface. A shared recipient cannot identify downstream tool usage. Same address on another chain is a lead, not a cross-chain ownership fact.
6. Check temporal validity against the payment dates, conflicts, address rotation and shared recipients. Record observed time separately from valid-from/through; unknown historical validity stays unknown.
7. Propose ambiguous candidates to the user with the claim, direct sources, supporting facts, contrary evidence, confidence rationale, missing evidence and recommended next check. Decisions: accept as an assertion, reject, or needs research with context. Preserve reviewer/date/reason and prior versions.

## Acceptance and storage contract

High confidence requires explicit, chain-specific primary evidence supporting the exact relationship being labeled, with original source/deployment context verified and no unresolved material conflict. Secondary directory matches alone remain candidates. Do not use a numeric score to conceal missing evidence.

Record: chain/address, entity ID/name, relationship/role, service scope, evidence basis, confidence rationale, source URL and original upstream, source independence group, file/commit where applicable, observation and validity times, evidence digest/reference, conflicts, reviewer decision and version/supersession. Keep credentials, private prompts/jobs and authenticated responses out of Git and public exports.

Use a machine-readable evidence ledger with stable address, evidence and decision IDs; preserve accepted provenance. No Excel/spreadsheet workflow was requested. The ledger is the eventual source of truth; accepted labels require schema validation, explicit restatement and synthetic tests before feeding SQLMesh/publication. Test forks, copied sources, shared gateways, chain mismatches, stale labels, contradictions and rerun idempotency. No automatic label publication is implemented by this runbook.

## Required search coverage

Every address requires BOTH direct GitHub code search and basic agent web search. These are separate mandatory checks, even when the first returns a plausible label. Search the complete address (case variants when relevant) and chain; inspect relevant hits rather than accepting snippets. A blocked GitHub call is incomplete coverage, never a pass or a substitute web-indexed GitHub search. Keep pending/blocked records visible and resumable. A successful search with no hits completes the method but does not establish a label.

Record each method as completed, blocked, pending, or skipped with an escalation reason. Optional methods may be skipped; the two baseline methods may not. Record tool/provider, query, time, chain, inspected URLs, evidence references, result limits and outcome. Follow official documentation/OpenAPI and original repository links discovered by either baseline method. Provider/browser checks are conditional on useful leads, with ordinary access only. Bounded search is not exhaustive coverage.

### Escalation and stopping rules

- Baseline: initially up to two focused query variants per mandatory method, up to ten search results per query. Inspect the relevant original sources and contradictions. This is a proposed operating bound, not permission to spend.
- Confirmation: when baseline evidence is secondary, incomplete, conflicting or temporally uncertain, use ONE additional Exa or Parallel ordinary search directed at the missing evidence. Prefer a different index from the baseline provider and known included/free access. Skip this step when primary evidence already resolves the exact relationship and counterevidence checks pass. Finding the same copied source twice adds no confidence.
- Deeper investigation: use the other engine, source history, a labeling-provider browser page or a bounded research task only for an explicit unresolved question with material USD coverage impact. Record why ordinary search was insufficient and the expected cost. Never silently escalate ordinary search to a research-agent endpoint.
- Stop when the exact label is supported, a bounded pass yields no useful lead, a source/access block prevents confirmation, or the configured budget is exhausted. Return unresolved/proposed with the next check; do not force a label. Top USD rank affects investigation priority, not confidence.
- Cache method results by chain/address/query/source revision, retain observation time, and resume missing work. Reuse fresh source inspections across shared gateways without treating all routed tools as one service. Refresh when evidence changes or becomes stale; freshness policy is still an implementation decision.

### Acceptance examples

A baseline-only primary declaration can pass without Exa/Parallel escalation. A GitHub outage cannot mark an address researched. A fork-only hit, example address, wrong-chain hit or shared recipient must not create a unique service label. Conflicting labels produce a review proposal. A rejected proposal remains recorded. A repeated run reuses evidence and never duplicates accepted assertions. Current-only declarations cannot silently backfill historical periods.


A repository's `fork: false` only rules out GitHub-declared fork status. It does not prove the label is operator-authored or uncopied. A hardcoded known-service name is a source assertion, not exclusive ownership. Verify protocol scope too: a session-oriented UI mapping need not describe all charge transfers. Current operator declarations do not automatically establish historical validity.

## Search cost and routing — checked December 10, 2026

Prices are reference rates, not proof of this user's connector billing or a spending authorization. Basic host search and GitHub access may be included or rate-limited; account-specific marginal cost is unverified. Direct connector defaults may hide API modes. Current no-paid-execution constraint remains; free discovery/quotes are permitted, but do not create paid jobs. Configure per-address, per-run and daily caps before enabling paid automation; unknown cost is not zero. Track estimated, quoted and actual charges separately, including retries and fetched pages.

| Route | Reference USD per request | Basis |
| --- | ---: | --- |
| Exa API lite | 0.004 | Published, up to 10 results |
| Exa API auto | 0.007 | Published, up to 10 results |
| Exa Deep Search | 0.012–0.015 | Published; distinct from research-agent runs |
| Parallel API fast/turbo | 0.001 | Published, up to 10 results |
| Parallel API basic/advanced | 0.005 | Published, up to 10 results |
| Parallel personal Search MCP | Free within variable personal limits | Published Launch plan; do not assume every connector uses it |
| Mercator Exa auto, 5 results | 0.007 | Live read-only quote, no execution |
| Mercator Parallel fast | 0.010 | Live read-only quote, no execution |

Sources: [Exa pricing](https://exa.ai/pricing), [Parallel API pricing](https://docs.parallel.ai/getting-started/pricing), [Parallel plans](https://parallel.ai/pricing). Exa adds charges for results above ten and summaries; Parallel adds charges for results above ten. Contents/extraction is separately priced. Exa fixed-effort Agent runs range $0.012–$1, while metered modes have separate caps; Parallel Task processors range $0.005–$2.40 per successful run. Do not equate these with ordinary Search.

Mercator's quote at 2026-12-11T01:26:46Z (December 10 in America/New_York) had multiplier 1 and combined total $0.017; the Parallel route differs from direct API pricing. Quotes expire and must be refreshed for execution. No claim is made about direct connector invoices, remaining credits or plan enrollment. Prefer the least-cost permitted route that satisfies the evidence requirement, not a provider based on brand alone.

Illustrative API-only economics before credits, extraction, agent tokens and retries: one Exa auto confirmation for 20 of 100 addresses is $0.14; one Parallel fast confirmation for those 20 is $0.02 direct or $0.20 at the observed Mercator route quote. These are planning examples, not approved budgets.
