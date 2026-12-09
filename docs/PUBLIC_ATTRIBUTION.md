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

## Analytics design

Maintain public workflow observations at receipt grain, separately from canonical on-chain payment movements. Deduplicate a public receipt and version its mutable accounting state. Preserve token identity, observed/retrieved time, source URL/digest, public access basis and operator-reported confidence. Include only fields reproducibly available from the public source; keep missing call counts or costs unknown.

A service name or cost appearing on a receipt is eligible for public workflow analytics without an exact chain join. Joining it into existing payment/tool metrics requires a public, attributable link to the specific canonical payment leg. Do not match solely on equal amount, time proximity, or a private user association. Until a public join exists, show separate populations and label selected-receipt coverage; never add receipt net cost to gross chain volume or count both as customer demand.

Publicly sourced paid/free/refund labels follow the same rule. Public visibility does not remove reported-versus-inferred separation, FIFO assumptions, token isolation or the requirement to keep unknown origins unknown. Likewise, public ownership labels do not make address counts equivalent to people.

## Next delivery slice

Build a bounded public-receipt ingestion/projection path with synthetic parser and privacy regressions, then publish permitted service/category/call-count/cost aggregates with their own coverage. Establish reproducible extraction and source discovery before claiming automated or population-wide coverage. Record public payment-link evidence separately and expose attribution coverage among the selected chain population only when those joins are supported. The current deployed `public-chain-aggregates-v1` exporter remains unchanged until that new contract is tested and reviewed.

Optional transaction context comes later: a small largest-transfers table or explorer links behind a metric, scoped to the same filters and population. Default sorting remains per token until USD valuation is audited. No arbitrary wallet investigation, raw prompts or full account histories are part of that view.
