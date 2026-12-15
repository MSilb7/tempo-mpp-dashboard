# Client → server analytics: ontology, metrics and delivery spec

User direction, December 10, 2026. The [five-day release](PUBLIC_DEPLOYMENT.md#five-day-composition-release--2026-12-11) serves the v5 app/tool graph. Earlier design and sample notes below retain their original scope. See [attribution SOP](TOOL_ATTRIBUTION.md), [dashboard design](DASHBOARD_DESIGN.md) and [visualization contract](VISUALIZATION_CONTRACT.md).

## What the public evidence can establish

The December 8 [Tempo charge draft, §4.4–4.6](https://paymentauth.org/draft-tempo-charge-00.html#name-attribution-memo) defines one server fingerprint and one optional, self-chosen client fingerprint in each attribution memo. Client identity is not authenticated by challenge matching. Its ten-entry recommendation concerns split payments, not ten servers or a chain-wide transaction cap. A charge can include recipient splits; its main memo must not be copied onto other transfers. Custom memos and optional-memo modes mean tagged transfers are only a subset of MPP activity. Multiple transfers do not necessarily mean multiple tool calls.

[Tempo TIP-0001](https://github.com/tempoxyz/tempo/blob/main/tips/tip-0001.md) defines an atomic call list and distinguishes transaction sender from fee payer. Therefore a transaction can carry several independently tagged movements. We must support multiple client/server pairs within one transaction, whether or not our current sample exhibits them. Whether a server accepts a particular batched credential is a separate verification question. This model describes settled evidence, not all supported payment execution flows.

The [MPP SDK encoder](https://github.com/wevm/mppx/blob/main/src/tempo/Attribution.ts) hashes the configured client ID and challenge realm independently. These are claims written into public memos, not signatures proving a named application's participation. Public catalog matches remain model inferences; current labels applied historically remain historically unverified.

### Observed sample versus invariant

In the earlier three-day audit, the sample has 3,000 transactions, each with exactly one eligible tagged non-self movement. 2,282 movements match the hash of `mercator.sh`, 543 carry a different nonzero fingerprint and 175 omit client attribution. The separate ten-payment Parallel control has ten distinct transactions, all with the `mercator.sh` hash. No private job join was used. These observations do **not** establish transaction-level uniqueness or global Mercator coverage.

The synthetic `test/payment-cardinality.test.mjs` exercises one receipt with twelve tagged movements, two clients, three servers, a shared recipient and a separate untagged transfer. It proves the decoder preserves per-movement attribution without a ten-payment cap; it is not evidence that this synthetic transaction was broadcast or accepted by a live server.

## Ontology and identity contract

```mermaid
erDiagram
  TRANSACTION ||--o{ PAYMENT_MOVEMENT : contains
  PAYER_ADDRESS ||--o{ PAYMENT_MOVEMENT : debited_by_transfer
  RECIPIENT_ADDRESS ||--o{ PAYMENT_MOVEMENT : credited_by_transfer
  CLIENT_FINGERPRINT o|--o{ PAYMENT_MOVEMENT : declares
  SERVER_FINGERPRINT ||--o{ PAYMENT_MOVEMENT : declares_for_tagged_subset
  IDENTITY_ASSERTION }o--|| CLIENT_FINGERPRINT : interprets
  IDENTITY_ASSERTION }o--|| SERVER_FINGERPRINT : interprets
  PAYMENT_MOVEMENT ||--|| CLIENT_SERVER_EDGE_FACT : contributes_once
```

| Entity / relationship | Key, cardinality and meaning |
| --- | --- |
| Transaction | `(chain_id, tx_hash)`; one transaction sender when retained. Contains zero or many relevant movements. Do not assign one client/server by taking the first memo. |
| Payment movement | `(chain_id, tx_hash, canonical Transfer log index)`; paired `Transfer` + `TransferWithMemo` events are one movement. Preserve token, exact amount, payer, recipient, memo fields and evidence indexes. |
| Client fingerprint | Optional 10-byte value on a movement. A client entity can use multiple fingerprints/versions; public evidence and validity intervals are required to merge aliases. Missing means unattributed, not one anonymous application. |
| Server fingerprint | One value on each supported tagged movement, potentially unresolved or shared across services. A service can have multiple fingerprints; one fingerprint can be ambiguous. Endpoint/tool category is a separate label, not assumed from a gateway. |
| Client → server edge | One ordered pair per eligible movement, with explicit absent/unresolved/shared buckets. It means a memo-declared payment relationship, not an independently proven API request, route, request count or successful delivery. |
| Recipient | A settlement destination. Multiple servers may share it; a server may use many recipients. It remains a useful drilldown dimension, never the exclusive tool key. |
| Payer address | Chain-scoped address debited in the token `Transfer` event. Default public participation metric is **payer addresses**, not users. |
| Sender / sponsor / signer | Keep transaction `from`, fee payer, access-key signer and contract/account metadata in separate nullable fields when directly supported. Never substitute one for another or fill absent data from guesswork. |
| Account/person | Only a separately evidenced identity relation with provenance/validity. An omnibus wallet can hide many users; many wallets can belong to one user. No universal public “unique users” identity exists here. |

Default to transfer payer for economic-source participation. A contract wallet can be a valid payer account while transaction `from` is a relayer; an operator wallet can pay on behalf of customers. Add verified account-cluster metrics only as a separate view with linked/unlinked coverage. Neither fingerprint nor address counts identify people. Smart-wallet detection alone does not resolve ownership.

## Human-readable attribution SOP

1. Verify the selected public receipts and normalize canonical movements. Exclude failed effects, zero-value transfers, mint/burn and self-transfers from the existing positive-tagged payment population; retain excluded evidence separately.
2. Decode **each movement's own memo**. Preserve client/server fingerprints, version and challenge reference; do not propagate attribution to sibling transfers. A plain transfer, fee, split or later settlement stays unlinked unless independent public evidence ties it to the specific charge.
3. Resolve client and server separately against reviewed, versioned public dictionaries. Keep raw fingerprint, resolved entity key, match basis, source/digest, observation and validity time, confidence, ambiguity and rule version. Client dictionary is a separate pinned prerequisite; do not reuse server catalog entries as clients. `mercator.sh` hash matches can be described as Mercator-declared, not authenticated originating UI.
4. Construct one client/server edge fact per included movement. Label absence/unresolved/shared statuses explicitly. Do not create a Cartesian product from all client and server identities found in a transaction. Preserve unknown fingerprints separately internally for distinct counts even if their public names are collapsed.
5. Compute amount/payment metrics from edge facts; compute transactions and addresses with distinct unions at the actual selected scope. Roll client, server and edge views from the same facts. Audit their additive totals against the headline population; per-group transaction/address counts can overlap and cannot be summed.
6. Keep funding, charge, fee, split and settlement roles orthogonal to identity. Gross transfer USD stays gross transfer USD. A workflow's funding plus downstream payments must not become one invented customer-spend total. Tool calls require separately linked public request/receipt observations.
7. Apply label corrections through explicit restatement of client/server/edge marts and downstream publication. Reruns must preserve canonical IDs; source changes must change provenance and audit records. No partial rebuild is served.
8. Export only reviewed aggregates. Internal address/fingerprint sets used for exact unions do not require exposing payer identities in public files. Add sufficient exact aggregate cells or a reviewed query service before enabling arbitrary cross-filters; legacy static daily cells cannot supply arbitrary union counts, Gini or client/server links; v5 adds exact-window graph aggregates.

## Measures at every level

| View | Core measures | Additional dimensions / concentration |
| --- | --- | --- |
| Overall | Payment movements, distinct transactions, nominal USD, payer addresses | Attribution and valuation coverage; server/client reach |
| Client | Same four measures | Distinct server fingerprints and resolved server entities; payer concentration; server mix |
| Server | Same four measures | Distinct client fingerprints and resolved client entities; client concentration and payer concentration |
| Client × server | Same four measures per ordered pair | Share of client's volume and share of server's volume, each with named denominator; payer concentration |

“Payments” initially means canonical positive tagged non-self transfer movements, not distinct HTTP charges. Show both movements and transactions. Amounts use the reviewed nominal USD basis and exact atomic arithmetic; unvalued movements remain counted with valuation coverage. No monetary concentration should silently include unvalued amounts as zero.

Client reach has two explicitly different measures: **distinct declared client fingerprints** (exclude missing, include distinct unresolved nonzero values), and **resolved client entities** (after reviewed alias mapping). Neither is automatically a verified number of organizations. Provide the corresponding server measures symmetrically.

### Concentration

Lead with **largest share**, **top-five share**, **HHI** and **effective counterparties** (`1 / HHI`). These directly answer “is one client/payer responsible for most volume?” Provide Gini as secondary detail, not the only score. Choose USD volume or payment movements as weight, label the choice, and calculate before top-N display bucketing.

For nonnegative weights `x` over observed active counterparties, `p_i = x_i / sum(x)`, HHI is `sum(p_i²)` on 0–1. Gini uses ascending weights: `sum((2i-n-1) * x_i) / (n * sum(x))` for 1-based `i`. Record active population size and no finite-sample normalization. Zero total/no observations yields unavailable. For a single observed counterparty show HHI=1, effective count=1, top-one=100%; display Gini as unavailable/single-counterparty rather than presenting its mathematical zero as diversification. Keep rounding in presentation only.

Missing client identities are **not** one real counterparty. Concentration among identified/nonzero fingerprints must disclose omitted payment/USD share; coverage is not renormalized away in the main totals. Unresolved fingerprint groups remain distinct internally; shared-gateway entities remain explicit. For resolved-entity concentration, exclude unresolved identities and label the conditioned population. Payer concentration uses chain-scoped addresses and cannot establish actual customer concentration.

## Comparison periods

Default comparison horizon: **7 completed UTC days versus the preceding 7**. Dropdown: 7, 28, 90 or 365 days; call the last “365 days,” not a calendar year. Use a common anchor at the selected Through date (inclusive); show the two actual date ranges. Chart grouping (minute/hour/day/week/month), main selected-range totals and comparison horizon are separate controls. If comparison requires dates before From, disclose that lookback explicitly. Do not silently relabel the selected-range total as the comparison-period total.

Each table shows percent change for payments, transactions and nominal USD, with current/base exact counts in details. Growth = `(current - previous) / previous * 100` for a positive previous value. Previous=0/current>0 is “New”; both zero is “— (no activity)”; missing/incomparable coverage is “Unavailable”; current=0 with positive previous is −100% only for a genuinely observed complete zero period. A shorter final period, incomplete acquisition, changed source selection or token coverage, or unmatched comparison footprint blocks headline growth claims. A common-source matched subset may be supported later as an explicitly different population, never substituted silently.

The current three-day, capped/partial live sample cannot support these comparisons. Keep growth unavailable there; exercise all horizons with separate synthetic multi-period fixtures. Historical label corrections restate both periods with the same reviewed rules. Rank entities over the selected chart period, not over a changing daily top-ten or each comparison window independently.

[Open the concrete invented-data layout preview](design/client-server-overview.html). This static design checkpoint predates the current table change subtitle convention.

## Overview layout and interactions

Maintain shared token, dates, cadence, metric and evidence/coverage controls; add comparison horizon. Cascade: **headline metrics and trend → Clients → Servers → Client × server connections → Client-to-server Sankey**. Every section has a sortable table, change subtitles under amount, payments and transactions and row expansion with exact values, scoped activity, payer concentration and attribution detail. Reuse existing expandable server/recipient mechanics; filter action is separate from expansion.

Expanded section charts show the selected metric stacked by the top ten named entities over the entire selected period, then one Other bucket. Use stable membership through time. Show Unknown/unattributed and Shared gateway separately from Other. Tables remain paginated, searchable and complete; the top-ten limit is presentation, not data truncation. Nonadditive transaction/address series may overlap across clients/servers, so show grouped lines/small multiples or explicitly overlapping counts rather than a misleading additive stack. Stacked area/bar charts and Sankey use additive USD or movements.

Sankey: top ten clients and top ten servers ranked independently by the selected additive metric over the same filtered period; collapse tails on each side into Other clients / Other servers and aggregate original edges once. Retain Other→Other, missing-client→server and client→unknown-server links. Unknown/shared categories are explicit additional nodes. Node totals and links must conserve the selected valued USD subtotal or movements. Display exact link metrics and attribution coverage; distinct transaction/payer counts in details are nonadditive. This is **memo-attributed payment flow**, not a traced proof of actual request lifecycle or intermediary fund routing.

Representative task: choose the last complete 28-day window, compare seven-day changes, find the client responsible for increased USD, expand its server mix, inspect the largest client/server edge, and check whether payer concentration explains the increase. Every view must retain the same selected population and reveal when the comparison is unavailable.

## Models and acceptance

Extend canonical public facts with client fingerprint and separate source-supported transaction actor fields; add versioned client assertions/dictionary and validity policy. Build movement-grain client/server edge facts, window client metrics, server metrics, edge metrics, counterparty distributions and comparison-readiness metadata. Exact window unions/concentration must be calculated before aggregate publication. The implemented client and edge marts retain these identities; [DATA_SCHEMA.md](DATA_SCHEMA.md) remains the implemented schema reference.

Synthetic acceptance must cover: multiple clients/servers within one transaction; repeated equal-value transfers; absent client versus unresolved fingerprint; shared recipient and shared realm; alias corrections; distinct unions; split/memo-less/fee noninheritance; more than ten series, tied ranks, Other→Other and Unknown conservation; missing USD; partial periods and zero bases; one-counterparty Gini; known closed-form concentration; sender/payer/sponsor disagreement; and reported-versus-inferred funding separation. Browser tests exercise client/server/edge filters, stable legends, Sankey conservation, exact values and mobile/keyboard interactions. No paid tests, private job data or speculative user clustering.

## Implemented contract and deliberate limits

Business labels are **Apps & clients**, **Tools & services**, **App → tool connections**, and **App → tool payment flow**. Subtitles explain the memo fields and their unauthenticated nature. The approved preview supplies hierarchy, not fixture values.

`raw.public_client_state` pins the reviewed public hostname registry. `raw.public_client_map` resolves raw fingerprints; facts preserve raw fingerprint, source, registry digest and unknown/missing status. `tempo.public_daily_client_metrics` and `tempo.public_daily_client_server_metrics` compute distincts from movement facts, never sums of group distincts. Applying the catalog explicitly refreshes the pinned client registry and restates downstream full models. Ingestion continues using the pinned registry. A changed registry is not silently applied by export. Temporal ownership ranges are not established by hostname evidence: historical validity remains unverified.

The optional v5 public export (`--include-public-destinations --include-client-server`) requires the audited pinned registry for live inputs and contains aggregate app/tool/edge cells for each published token/window, daily series, distributions summarized into concentration statistics, and comparison metadata. No payer identities, transaction identifiers, raw client fingerprints or private assertions are exported. Source/counterparty sets are consumed before publication. Each graph tool total is checked against the independently exported service breakdown before upload.

Existing exact window counts remain exact, including cross-token unions. Custom ranges aggregate USD/payments only; distinct counts and concentration are unavailable. Shared app/tool filters update the overview and graph. App-filtered recipient distinct counts are unavailable. App-filtered weekly/monthly chart distincts are unavailable where multiple days would require a union; daily values are retained. Expanded breakdown/mix charts explicitly use daily buckets; the overview cadence control continues to govern the top chart. Full intraday app/tool cells and arbitrary-range exact unions remain future extensions, not invented values.

Comparison horizons are 7/28/90/365 days. Only the explicitly invented complete synthetic scenario enables comparisons in this version; real complete-footprint evidence is not yet implemented, so real growth is always unavailable. Unknown and missing app buckets are separate. Client concentration uses distinct nonzero declared fingerprints, including unresolved ones, and discloses omitted missing identity weight. Payer concentration is address-based. Sankey uses USD or payment movements, with one common geometric scale and independently conserved collapsed links.

Existing destination research remains available below the graph with its explicit scope before app/tool filters. Funding publication remains excluded; reported/inferred funding acceptance in the private synthetic dashboard is unchanged.

## Approved address drilldown preview

December 11, 2026. [Public settlement destinations](design/address-drilldown-public.html) and [private payer mapping](design/address-drilldown-private.html) are separate local, invented-data previews. The operator’s task is to open Unknown, rank the settlement destinations by USD or payments, and identify the first address to investigate. Open a known row to check its attribution basis. In the private preview, choose Apps & clients or Tools & services to perform the same investigation over payer addresses.

- Public tools can use existing service-level recipient aggregates. Preserve that scope with active app filters. Display chain/address, exact amounts, valued USD share, payments and distinct transactions when supported.
- Private app and tool breakdowns can group approved chain receipts by payer before aggregating. Keep payer rows and raw identity sets out of the public asset bundle, registry, and serving contract. Exact transaction counts are identity unions.
- Show Largest payer share in comparison tables using the row’s valued USD. Use a pp subtitle only for comparable windows and keep Gini in concentration details. Split attribution basis from dates and exact values. Known records can show reviewed source links when present.
- Acceptance checks row caret and sort via keyboard and touch, ranking swaps when metric changes, an unavailable comparison state that retains observed metrics, and no private address in the public page or its loaded assets. Registry publication remains a separate follow-up.

### Run the private app/tool view

Start it from the repository root using the pinned analytics environment and an existing audited snapshot warehouse and reviewed catalog.

```sh
.local/venv/bin/python scripts/preview.py --private --app-tool \
  --warehouse .local/WAREHOUSE --catalog-home .local/CATALOG --port 8000
```

Open http://127.0.0.1:8000. Expand an app or tool row, then open **Payer addresses**. The query follows the selected token, dates, app and tool and counts distinct transactions before returning ranked address aggregates. It returns no transaction IDs, wallet ownership assertions or funding evidence. Payer rows stay in this session and out of the JSON download. The existing spend/funding localhost view still uses `--private --warehouse` without `--app-tool`.

**Settlement destinations** uses the existing public service-level recipient aggregates. It follows date and token selection and explicitly discloses its all-app scope under an active app filter. Custom date ranges preserve amounts and payments, with distinct transactions unavailable unless exported for that exact window. Largest payer share uses the row’s valued USD. Comparison subtitles remain unavailable when either window lacks comparable concentration or includes unvalued payments. Gini remains in concentration details.

## Reading settlement and concentration

The address is where tokens settled. The server fingerprint is a separate memo field. Hash candidate directory realms and hostnames and [verify the source](CATALOG.md#audit-a-mapping). Wallet ownership and downstream service identity require independent evidence.

For recipients, compare the leaders by share of volume and share of payments. Rank the complete list by the question under investigation, then copy the full address and retain the network separately. These totals span all apps in the selected dates and token.

Payer concentration describes the funding side of the selected row. Client shares use the entire valued USD total. Keep absent identifiers in No ID and present but unnamed IDs in the ranking. If $25 of $100 has no client ID, a client responsible for 80% of the remaining $75 accounts for 60% of the total. No ID accounts for 25%. HHI, Gini and effective count still describe the distribution among recorded IDs because missing declarations may represent many clients. This cannot establish customer dependence. Compare periods and investigate shared intermediaries before interpreting the distribution.
