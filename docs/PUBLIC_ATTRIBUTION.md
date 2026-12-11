# Public attribution and aggregate-first publication

User clarification, 2026-12-08: prioritize useful aggregates. Publicly documented service, funding and wallet labels are eligible public inputs; do not exclude them just because an earlier copy came from an authenticated tool. Exact prompts, provider outputs, credentials and private job capabilities stay excluded. Transaction links may later explain metrics or identify the largest selected transfers; this is a BI dashboard, not a block explorer.

## Classify each claim, not an entire source category

Publication visibility and evidential confidence are independent:

| Claim/source | Publication treatment | Evidence treatment |
| --- | --- | --- |
| Public chain transaction, amount, address or memo | Public; omitted by the current aggregate schema for scope, not inherently confidential | Chain fact within verified acquisition coverage |
| Public operator receipt naming a service and cost | Eligible selected public workflow observation | Operator-reported; not proof of delivery or a chain payment join |
| Public service/funding label or wallet ownership statement | Eligible with the actual public source and retrieval evidence | Preserve issuer, confidence, validity and conflicts; public availability does not prove correctness |
| A label learned only from a user confirmation or account history | Not promoted into public output without an independently public source or explicit publication authorization | Preserve user/operator basis; do not relabel it as chain-derived |
| Model inference over public inputs | May be eligible, with assumptions and confidence visible | Model-inferred, never confirmed/reported paid |
| Exact prompts, provider outputs, secrets, private job IDs or signed artifact capabilities | Excluded | Public-source eligibility does not override these exclusions |

If a claim appears publicly online, use that public source. Do not require the user to approve the same public label again. Verify that the source actually supports the claim: a public service name does not establish wallet ownership, and a public receipt does not make every privately known payment relationship public. Generated task titles are unnecessary for aggregate analytics and should also be omitted to avoid carrying prompt-derived context.

## Mercator access findings — verified 2026-12-08

Sources: [API documentation](https://mercator.sh/docs), [OpenAPI](https://mercator.sh/openapi.json), [privacy summary](https://mercator.sh/privacy.md).

- `GET /jobs/shared/{shareId}` is explicitly a public accounting receipt, separate from a private job ID. The known saved example returned HTTP 200 with no Authorization header or cookies. Its image endpoint also returned PNG/200 anonymously. Browser inspection confirmed service/category, tool-call count, net token cost, completion status and date. Raw inputs and provider outputs were not requested.
- The observed HTML supplies service and net-cost text in image metadata; the card carries additional accounting fields visually. Do not assume a complete structured receipt API exists or blindly OCR production cards into trusted facts. A versioned parser needs fixed synthetic fixtures, validation and explicit unsupported/missing-field states.
- Neither the inspected receipt HTML nor the rendered card exposed a transaction hash or wallet owner. The connection to the user's original payment is known from separate evidence, not publicly established by this page. A private join cannot be laundered into a public chain attribution merely because both endpoints of the proposed join are independently public.
- `GET /v1/jobs` returned 401 without authentication. Docs require the payer's authentication for hosted job/result reads; some other job types use a private job ID as an access capability. **No login required is not by itself proof of public visibility:** a private capability can be the credential. The explicitly public summary route is a different contract.
- The share URL was discovered in saved account-specific evidence. Its contents are intentionally public, but this does not establish anonymous discovery of all receipts. No public receipt-list or transaction-to-receipt lookup route was identified in the inspected specification; no shared-receipt links appeared in the fetched homepage Markdown. This is a bounded observation, not proof no other public discovery source exists. Receipts may expire or change settlement state.

Raw responses, source-specific receipt URLs and local verification records remain in ignored `.local/public-attribution/`. No private job/result endpoint, paid job, new claim, refund poll or credential was used for these checks.

## Exact identifiers and sample joins — verified 2026-12-08

An exact known-job-to-chain join **does exist**. Offline comparison of the ten saved Mercator provider legs matched `payments.legs[].reference` to `transactionHash`, with payer, recipient, token and amount agreeing for ten distinct canonical movements. The records specify MPP on Tempo; the verified snapshots use chain 4217. Decimal conversion uses the reviewed exact-chain/address token registry because these older snapshots have null decimals. This is saved operator evidence joined to chain facts, not a new anonymous API response or proof of service delivery.

| Identifier | What it supports | Limitation |
| --- | --- | --- |
| Payment-leg `reference` | Exact transaction-hash join in the ten-leg Tempo MPP sample | One transaction can contain multiple movements; validate chain, token, parties and amount, retain canonical movement identity, and reject ambiguous candidates. Do not assume every protocol uses transaction hashes here. |
| Memo `challengeReference` | Compare a known full challenge ID with its seven-byte Keccak prefix | A truncated hash, not a reversible job ID or a globally unique join key. The saved payment expectations contain no full challenge ID. |
| Memo server/client fingerprints | Compare known service/client identity strings with their ten-byte Keccak prefixes | Identity hints, not workflow IDs or authenticated ownership statements. |
| Mercator `jobId`, node ID and public `shareId` | Identify a job, node or intentionally public receipt in the corresponding API contract | No documented mapping from these memo fields to those IDs was found. A private job capability remains excluded. |

The [MPP SDK attribution implementation](https://github.com/wevm/mppx/blob/main/src/tempo/Attribution.ts) defines the memo hash layout. The inspected [Mercator OpenAPI](https://mercator.sh/openapi.json) lists only cursor, limit and status filters for job listing; job reads take a job ID and public receipts take a share ID. No transaction/challenge reverse-lookup parameter was identified. Do not invent lookup parameters: a server may silently ignore unknown queries.

These findings distinguish **joining records we already have** from **discovering the corresponding record publicly from a transaction**. The ten downstream joins do not independently establish the original customer funding-to-workflow link. That relationship and the node/service assignments retain their operator/account evidence basis. The public receipt still lacks an observed payment reference. A publicly sourced payment reference or documented public reverse lookup would resolve that publication gap; equal amounts, nearby timestamps or a shared client fingerprint would not.

## Anonymous reverse-lookup experiment — 2026-12-09

**Result: no working public transaction-to-job/receipt lookup established.** This is a bounded negative result, not proof that no undocumented integration exists. All successful requests below used an isolated HTTP client with no cookies, Authorization header or payment handling; redirects were disabled. No job was created or paid service invoked.

| Probe | Result | Interpretation |
| --- | --- | --- |
| Known sample public receipt, using its saved share URL | HTTP 200 | Positive control: the receipt is retained and anonymously readable. Knowing that URL is still a separate prerequisite. |
| Original funding transaction hash and one verified downstream provider hash as `shareId` (remove `0x` to fit the documented 64-hex format) | Both HTTP 404, `not_found` | Neither transaction hash is the sample's share ID. This tests direct substitution only, not every possible mapping. |
| Funding and provider memo challenge references as `shareId` | Both HTTP 404, `not_found` | These short hashes are not accepted receipt identifiers; they also do not satisfy the documented share-ID length. |
| All-zero 64-hex missing-share control | Same 404 response body as the four substitutions | A failed lookup is not an empty accounting result. |
| Anonymous `GET /v1/jobs?limit=1` | HTTP 401 | Job listing cannot supply public discovery through this route. |

The refreshed OpenAPI, semantic docs, API catalog and agent resource directory supplied no transaction/challenge lookup route. The sitemap contained no job/shared-receipt URLs. The receipt HTML had no embedded JSON or application data fetch; its only script was analytics, and its links led to the card, canonical receipt and account page. The sample explorer HTML exposed no Mercator job/share link. A web search for the user-supplied funding hash found no relevant indexed result; search absence is not proof of nonpublication.

The public `tempoxyz/tempo-apps` tree contains explorer receipt code but no Mercator application. The [plugin source manifest](https://github.com/tempoxyz/plugins/blob/main/skills.json) points to `tempoxyz/mercator`; its GitHub repository metadata returned anonymous 404, so server implementation was not inspected. A private known-job-ID read was not executed: it would test possession of an account-sourced capability, not public reverse discovery. No private job capability, login, prompt or provider output was sent in the completed probes.

Raw documents, response bodies/digests and sanitized status matrices remain ignored in `.local/public-attribution/reverse-lookup/`. This research adds no public attribution or dashboard metrics. The existing ten exact provider-leg joins remain valid with their saved operator/account evidence basis.

**Next external dependency:** establish whether Mercator offers a public index from `(chain_id, transaction_hash)` to an intentionally public receipt, or can expose public payment references on receipts plus bounded discovery. Any proposed index should distinguish customer charges from provider payments, retain movement-level ambiguity and token amounts, and exclude job capabilities/prompts/outputs. A challenge lookup would additionally need collision handling for truncated memo references. No operator contact has been sent. Public receipt-only aggregates remain possible separately, subject to the extraction and selected-coverage gates below.

## Public service attribution without a job log — 2026-12-09

**A public job log was not found, but service-level memo attribution is feasible for some payments.** This is independent of the still-unresolved transaction-to-job/receipt lookup. Do not contact Mercator; the user explicitly selected public-source investigation instead.

The free [Mercator Parallel catalog record](https://mercator.sh/v1/services/parallel) and [MPP service directory](https://mpp.sh/api/services) both name `parallelmpp.dev` as Parallel's realm. Parallel's own [launch article](https://parallel.ai/blog/tempo-stripe-mpp) identifies this gateway. Hashing that public realm with Keccak-256 and taking the first ten bytes exactly matches the server fingerprint on all ten selected provider movements. All ten client fingerprints similarly match the public string `mercator.sh`. The original funding movement instead has the Mercator server fingerprint. The public RPC hash function was used only on public strings, with the known MPP tag as a control; no transaction submission, paid endpoint or login was used.

This comparison uses public catalogs and previously verified on-chain memo fields, **not** the private job-to-payment mapping. The saved job records remain an independent known-case check, not the publication basis for these identity labels. Result digests/counts are retained in ignored `.local/public-attribution/service-identification/`.

| What can be supported | What remains unsupported |
| --- | --- |
| Catalog-supported interpretation of a server fingerprint as Parallel's payment realm | Authenticated proof that Parallel delivered a service |
| Memo-declared Mercator client identity on those downstream transfers | Proof of a particular Mercator job, customer, originating UI or prompt |
| Per-token amounts and movement/transaction/address counts for uniquely resolved realm groups | Exact endpoint, search versus research call, successful tool-call count or net customer spending |

There are material resolution limits. The same public directory lists multiple services under shared realms such as `mpp.tempo.xyz` and `mpp.orthogonal.com`; do not choose a downstream project from those fingerprints alone. Preserve shared gateway/ambiguous states and raw identity. Catalogs describe current identities, not automatically their historical validity. Record retrieval and validity basis; historical use without historical corroboration remains explicitly qualified. Memos are unauthenticated declarations, so exact hash equality is not cryptographic authentication of a merchant or client. Keep source assertions and model-derived labels separate from the chain fact of the memo bytes.

Recipient labels are complementary only when independently sourced, chain/token scoped and time-valid. The ten sample provider payments have ten distinct recipients, so one fixed destination list does not resolve this case. Do not propagate a label by amount/timing similarity or assume a shared intermediary identifies its downstream service.

**Dashboard disposition:** inspection confirms the deployed public UI has no tool ranking, project filter or tool-call metric; it exposes an unavailable-attribution note. Keep unsupported breakdowns absent. Preserve synthetic tool charts as explicitly invented acceptance fixtures. The service-analysis goal should remain: enable a public **memo-attributed services** view only after a versioned resolver and public export contract pass synthetic ambiguity, unknown, temporal, evidence-separation and rendered coverage tests. Do not turn the present sample research into a production label backfill or expose saved job links.

**Next delivery slice:** build the public realm dictionary/resolver independently of receipt discovery. Resolve only unambiguous public identities, retain gateway and unknown buckets, and publish attribution coverage alongside per-token transfer metrics. This can make project-level analytics useful without waiting for a global job log; workflow-level reporting still needs its own public linkage evidence.

## Analytics design

Maintain public workflow observations at receipt grain, separately from canonical on-chain payment movements. Deduplicate a public receipt and version its mutable accounting state. Preserve token identity, observed/retrieved time, source URL/digest, public access basis and operator-reported confidence. Include only fields reproducibly available from the public source; keep missing call counts or costs unknown.

A service name or cost appearing on a receipt is eligible for public workflow analytics without an exact chain join. Joining it into existing payment/tool metrics requires a public, attributable link to the specific canonical payment leg. Do not match solely on equal amount, time proximity, or a private user association. Until a public join exists, show separate populations and label selected-receipt coverage; never add receipt net cost to gross chain volume or count both as customer demand.

Publicly sourced paid/free/refund labels follow the same rule. Public visibility does not remove reported-versus-inferred separation, FIFO assumptions, token isolation or the requirement to keep unknown origins unknown. Likewise, public ownership labels do not make address counts equivalent to people.

## Public receipt delivery slice

Build a bounded public-receipt ingestion/projection path with synthetic parser and privacy regressions, then publish permitted service/category/call-count/cost aggregates with their own coverage. Establish reproducible extraction and source discovery before claiming automated or population-wide coverage. Record public payment-link evidence separately and expose attribution coverage among the selected chain population only when those joins are supported. The current deployed `public-chain-aggregates-v1` exporter remains unchanged until that new contract is tested and reviewed.

Optional transaction context comes later: a small largest-transfers table or explorer links behind a metric, scoped to the same filters and population. Default sorting remains per token until USD valuation is audited. No arbitrary wallet investigation, raw prompts or full account histories are part of that view.

## Implemented catalog path — 2026-12-09

[CATALOG.md](CATALOG.md) now owns the versioned resolver, daily refresh/review and public v2 release contract. A fresh anonymous canonical catalog observation resolves all ten selected provider chain movements as Parallel; the original funding movement remains unknown in this directory. No private job response was consulted for this test. This is service identity interpretation, not public proof that the ten movements belong to the funding payment's workflow. The former `mpp.sh` directory redirects to `mpp.dev`; acquisition explicitly pins the new canonical URL and still refuses redirects.

The public BI implementation displays separate named/shared/unknown groups, service filters, coverage and catalog provenance. Synthetic multi-week browser tests cover filtering, custom-date nonadditivity and token isolation. Publication and hosted deployment remain separately gated. Public receipt discovery/workflow linkage in C-PUB1 remains unresolved; catalog attribution does not close that different gap.

## Recipient mapping priority — 2026-12-10

Unknown service drilldowns rank public recipient aggregates by selected USD-equivalent volume or distinct transactions. For labeling research, prioritize unresolved recipients by USD-equivalent value descending; transaction sorting remains an exploratory dashboard control, not the research queue ordering. Use Exa and Parallel for public-source research. Work down the USD ranking; retain the selected period, token/valuation basis, sample coverage and original unknown status in research notes. Concentration is triage evidence, not a service label. Search public operator documentation/catalogs and explicit onchain recipient declarations; record source, observation/validity dates, chain/address, evidence basis and conflicts before proposing a mapping. A transfer counterpart, client fingerprint or shared gateway alone cannot identify the originating interface or downstream tool.

This release implements the investigation surface and ranking, not an automatic address-to-service classifier. Current catalog/memo service resolution stays unchanged. A future address assertion/resolver must have reviewed temporal/provenance rules and restatement tests; do not silently attach a guessed name to every payment at an address. Public chain addresses are authorized context, while exact prompts, private job joins and account-only wallet associations remain excluded.

The reusable [address labeling runbook](ADDRESS_LABELING.md) defines source/fork checks, high-confidence acceptance and the separate user-review proposal queue.

## Identifier follow-up — 2026-12-10

Saved public chain evidence confirms service identity need not equal recipient identity. The known Parallel set has ten memo-matched payments across ten recipients; every server fingerprint equals the ten-byte Keccak prefix of `parallelmpp.dev`. Its ten receipts contain no decoded same-transaction transfer onward from those payment recipients. This bounded receipt check does not inspect execution traces, later sweeps or a complete recipient history. Fee payer, transaction sender, token contract and routing contracts identify transaction mechanics, not necessarily the downstream service.

The existing frozen shared-recipient subset contains 207 payments / 17.943448 nominal USD with eight server fingerprints. Hashing service-specific hostname candidates derived from the saved public Tempo proxy route names matches all eight: anthropic, fal, fal-queue, firecrawl, millionverifier, openai, openrouter and serper under `.mpp.tempo.xyz`. Amount/movement partitions reconcile exactly. This is a promising resolver gap, not an approved mapping: validate declared realm/hostname provenance, collision/shared-service handling and historical validity before adding aliases and restating models. The currently pinned directory resolver does not include these matches. Detailed results remain ignored in `.local/address-labeling/identifier-analysis.json`.

Next acceptance: verify each candidate against public endpoint/realm declarations, extend catalog source/provenance support with synthetic collision and restatement tests, then review an aggregate backfill. Retain movement-level server/client/challenge fields separately from recipient labels. A challenge reference is only a seven-byte hash prefix, not a reversible URL/job pointer. Later transfers may reveal treasury routing but cannot be linked to individual tool calls by amount/time coincidence. No private job data, new payment acquisition, trace scan or paid call was used in this follow-up.


The [tool-attribution SOP](TOOL_ATTRIBUTION.md) now defines catalog-v2 hostname matching, pinned SQLMesh facts/daily marts, independent audits and explicit restatement. Address ownership labels and unauthenticated memo identity remain separate evidence types.
