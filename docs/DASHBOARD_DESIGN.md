# Business intelligence dashboard design

## Approved app/tool overview

User approved the [concrete preview](design/client-server-overview.html) December 10, 2026. Implementation uses business headings with technical subtitles, shared app/tool filters, expandable exact values, daily mix charts and app→tool flow. Keep the [documented limitations](CLIENT_SERVER_ANALYTICS.md#implemented-contract-and-deliberate-limits) visible; no additional wireframe approval is required.

## Client/server overview extension — user direction 2026-12-10

Preserve the compact BI style; cascade totals/trend → Clients → Servers → Client × server connections → payment-flow Sankey. Use [the specification](CLIENT_SERVER_ANALYTICS.md) for measures and interactions and [the concrete invented-data preview](design/client-server-overview.html) as the approved visual reference. Top ten plus Other applies to multi-series charts, while Unknown/shared remain explicit; tables keep the complete population. Growth defaults to seven completed days versus seven prior days, with 28/90/365-day options and coverage gates. The extension is implemented on the release branch; hosted acceptance is recorded separately.

User-confirmed direction, 2026-12-08. Build an interactive business analysis dashboard for Mercator adoption and agentic payments, using BI tools, DefiLlama and Artemis as design references. These are references for analytical information hierarchy and interaction, not a requirement to copy their branding or a claim of feature parity. The initial public static page was a data-publication/validation prototype. Its BI migration reuses the accepted compact overview while preserving the narrower public aggregate contract.

[PRD](PRD.md) owns product scope, [objectives](OBJECTIVES.md) owns outcomes, and [adoption contract](ADOPTION_CONTRACT.md) and [metrics](METRICS.md) own definitions. This document owns presentation and interaction acceptance. It does not mark missing models or data as implemented.

## Questions the interface must answer

| Business question | Analytical view | Key measures / breakdowns |
| --- | --- | --- |
| Is adoption growing, and what changed? | Overview: compact KPI strip, multi-period time series and period comparison | Payment volume, transactions, active payer addresses or evidenced accounts, active services/operators; DAU/WAU/MAU explicitly distinguished from calendar chart cadence; configurable spend thresholds |
| What are people using, and where is spending going? | Sortable tool/service rankings, share and trend charts, tool drilldowns | Customer tool spend and provider settlement shown as separate populations; token amounts, valued USD, payment/transaction/address counts; service category and unknown attribution |
| Is activity funded by trial credits or paid top-ups? | Funding composition and trends, top-up and repeat-top-up analysis | Free, user-reported paid, operator-reported paid, inferred paid and unknown; FIFO allocations retain evidence/confidence; inbound funding stays separate from spending |
| Who returns, leaves or comes back? | Weekly growth accounting and retention cohort heatmaps | Acquired, retained, resurrected, churned and censored; weekly signup cohorts where creation events exist; maturity and incomplete-history treatment |
| Where do accounts progress or stall? | Conversion paths and milestone timing distributions | Signup, first funding, first use, repeat/retained use and paid top-up; configurable X→Y intervals; optional $1-spent milestone; completion and censoring |
| Which segments explain differences? | Shared filters and comparative breakdowns | Token, tool/service category, spend tier, payer/operator tenure, role, evidence basis; protocol comparison later |

A paid top-up can occur before first use, retention or $1 spent. The conversion UI must allow these paths; do not force all users through a single ordered funnel. Thresholds and tenure bands follow the measurement contracts and remain configurable rather than inventing new fixed definitions here.

## Information hierarchy and interaction

- Use a compact application header and navigation for Overview, Usage/tools, Funding, Retention/cohorts and Conversion/milestones. This is a proposed organization of the confirmed analyses; detailed navigation can evolve.
- Put a concise global filter bar first: population, date range, daily/weekly/monthly analysis, token and segment. Distinguish rolling activity windows from chart grouping. Keep selections visible and consistent across cards, charts and tables.
- Lead with a restrained row of KPIs, useful trend charts and period comparisons. Desktop users should see primary metrics and a chart without scrolling through an introduction or methodology block. Use aligned numbers, readable axes, units, legends and sortable analytical tables; avoid oversized promotional headlines and large mostly-empty cards.
- Use tooltips, inline definitions and expandable methodology/evidence panels for detail. Keep a compact, always-visible coverage/freshness indicator and material per-metric qualifications: partial USD valuation, inferred funding, incomplete periods and unavailable account linkage must remain apparent beside the relevant values. Friendly dates belong in the main view; exact timestamps belong in details.
- Drilldowns should explain changes by tool, token, cohort or funding origin while retaining the same population and filters. Detail available in a private preview must never become public merely because the UI supports a drilldown.
- On mobile, prioritize KPIs and the primary chart, collapse secondary filters into a clearly labeled control, and contain wide tables in scrollable regions. Maintain readable labels, keyboard access and evidence distinctions at narrow widths.
- Show concise unavailable states with the missing prerequisite when a metric cannot be supported. Never invent growth, USD values, account counts, tool labels or retention from a small sample. A single observed day is not a trend; insufficient comparison coverage must not produce a percentage-change claim.

## Data and publication boundaries

The same analytical design principles apply to the public and private views, but their data contracts differ. The existing public release permits only chain-derived aggregates. Tool attribution, funding provenance, account milestones and cohorts require additional audited models and an explicitly reviewed public aggregate export before appearing publicly. Public privacy controls must be preserved during redesign.

Keep calculations in audited models/publication contracts and use the browser for presentation and supported interactions. Cross-filtered distinct counts must be computed at the selected population grain; never sum daily distinct counts or per-tool counts into an all-user total. New filters may require additional aggregate cells or a serving API; the current fixed-window file cannot support every planned analysis by itself.

## Delivery and acceptance

1. Build the compact BI shell and overview using synthetic multi-period data first. Reuse the existing semantic metric contracts and browser tests; keep the existing small public sample honest about its limits.
2. Add usage/tool and funding panels as their permitted publication inputs become available; keep reported and inferred paid funding separate in rendered charts, legends, tables and totals.
3. Implement and validate weekly growth accounting, signup cohorts and milestone/path marts, then connect their views. Do not imply this work is complete because navigation or placeholder panels exist.
4. Verify representative business tasks in browser tests: change date/cadence/segment, explain a trend through a ranked breakdown, inspect funding evidence, and read cohort/path measures with correct denominators. Use synthetic multi-week histories and negative controls, not live evidence fixtures.
5. Review both desktop and mobile against this design: metrics and charts lead, filters are usable, the interface supports comparison and investigation, and methodology does not overwhelm the default view. Keep browser, offline pipeline and container eval gates. No paid tests are required.

The full BI product remains incomplete until the relevant models, data coverage and rendered analysis are accepted. A successful ingestion run, privacy-safe deployment or green CI does not by itself meet this product-design goal.

## Public overview slice — 2026-12-08

Reuse the accepted blue/slate compact BI shell and shared typography. The first viewport has a concise frozen-sample coverage strip, token/precomputed-window/calendar controls, four KPIs, a metric-switching activity chart and a small availability panel. A sortable observed-period table supports inspection; detailed methodology is collapsed. On mobile, filters collapse while the selected token/window, metrics and chart stay primary. No new visual direction or new public data fields are introduced.

Representative task: switch token and observed window, group by week, compare the exact window total with its period rows, sort periods by volume, and inspect coverage. Window distinct counts must remain unchanged by cadence and must not be sums of period counts. Charts preserve calendar spacing and never fill gaps or show growth percentages. A single observed day must say no trend is established. Tool, role, funding, retention and conversion inputs remain unavailable publicly. The saved real JSON is unchanged by this UI-only release.

## Aggregate-first exploration — 2026-12-08

User clarification: aggregates matter most. Prioritize publicly sourced tool/service and workflow accounting over explorer-like transaction browsing. Later, offer a small largest-transfer table or links behind a selected metric, with the same filters and population; rank within tokens until USD valuation exists. Public labels are eligible with provenance, not automatically private. Exact prompts and outputs stay excluded. [Public attribution](PUBLIC_ATTRIBUTION.md) separates public workflow observations from verified public payment joins and private account annotations.

## Approved usage-first layout and calendar controls — 2026-12-09

User approved the revised wireframe for implementation with **Tempo MPP Dashboard** as the display name. General usage and where it comes from lead the Overview: compact usage KPIs, a time series, comparison drivers when supported, and tool/service rankings. Growth accounting and retention are secondary and have their own **Growth & retention** tab. **Funding** is a separate tab. This supersedes any interim proposal to lead the overview with adoption metrics. The approved design does not imply missing models or data exist.

Keep token, role/tool (where supported), cadence and date selections shared across tabs. Provide common period presets plus native calendar start/end pickers. Dates are inclusive UTC; frozen-data presets end at the last observed date and disclose that anchor. Clearing a date or reversing the range must clear stale results and show a useful validation message.

The public aggregate contract is unchanged. Exact precomputed ranges retain audited distinct counts. Other custom ranges sum observed daily volume and movement counts; transaction/payer distincts and corresponding chart/sort options remain unavailable. In the opt-in v4 destination extension, selected-service recipient counts remain available from chain/address unions in the detail panel. Never sum daily distinct counts. Gaps remain unobserved, and arbitrary calendar selection establishes no new completeness or freshness.

Growth accounting and cohorts are explicitly unavailable until audited models, complete enough history, censoring and maturity handling exist. Signup cohorts additionally need authoritative account creation records. Funding uses the existing evidence-separated local publication when available; the public chain-only view labels it unavailable. Purchased services do not identify originating interfaces, and transfers do not prove delivered tool calls.

Acceptance task: choose a preset, edit both calendar boundaries, inspect usage and tool contribution, move through Growth & retention and Funding without losing the selection, and return to Overview. Verify unavailable states, exact range counts, custom-range nonadditivity, invalid/empty dates, narrow-screen navigation and separate reported/inferred funding. The review wireframe used invented values; those values are not production fixtures or implementation ground truth.

## Persistent navigation, intraday analysis and all-token USD — 2026-12-10

The accepted layout remains unchanged. Keep the top navigation sticky on mobile and desktop so tabs remain reachable while scrolling. Token defaults to **All tokens**. Lead volume with peg/face-value USD; retain native units for individual tokens and disclose the valuation basis. Unknown token valuation must stay visible rather than silently become zero or $1. Aggregate distinct counts must come from cross-token source-set unions.

Offer Minute for fewer than 31 inclusive UTC days and Hour for fewer than 366, only where genuine retained timestamps support the selection. Keep sparse readable axis labels and bound chart/table DOM size without changing totals or pretending missing buckets are zero. Switching dates must disable an unsupported cadence and select a supported fallback with a visible explanation.

Acceptance: with synthetic two-token data and overlapping payer/transaction identities, All is the initial selection, USD totals scale correctly across decimals, and distincts do not double-count. Exercise minute/hour boundary ranges, timestamp-unavailable data, narrow-screen scrolling/tab switching, unknown valuation, public service coverage and shared gateways. The real three-day export remains frozen, selected and incomplete. Funding evidence distinctions and unavailable adoption states must survive the UI changes.

## Readable chart values and dates — 2026-12-10

The user requests compact currency axes and cadence-aware readable dates throughout. Follow the maintained [visualization contract](VISUALIZATION_CONTRACT.md), including exact detail values and synthetic desktop/mobile acceptance. This is a refinement of the accepted BI design, not a new layout direction.

## All information displays — 2026-12-10

The user treats all information displays as visualizations. Apply the [visualization contract](VISUALIZATION_CONTRACT.md) to tables, cards, counters, filters, tooltips and states as well as charts. This extends the existing BI design standards without changing the approved layout or measurement semantics.

## Service and unknown-recipient exploration — confirmed 2026-12-10

The immediate analytical question is **what comprises Unknown, and which recipients should we map next?** Extend the accepted BI table with expandable rows, retaining the surrounding ranking. Expanding the service name/row is exploration; a separate “Filter dashboard to this service” action changes the global service filter. Keep token/date scope and grouping visible. Reuse the activity chart with a service-specific title and metric selector; no new page or promotional layout.

Each expanded row contains exact totals, its observed activity chart, recipient count, largest-recipient and top-five shares of volume, and five recipient rows per page. Rank recipients by raw USD-equivalent volume, transactions or movements; full chain/address and exact amounts remain selectable. Summary USD columns use `$20.52` and compact large amounts per the visualization contract. Keyboard expansion, focus retention, touch scrolling and desktop/mobile layout are acceptance requirements.

Recipient concentration is not service concentration: shared gateways can pool unrelated tools and one service may have multiple addresses. The service's catalog evidence remains model-inferred with unverified historical validity. Unknown never becomes identified merely because an address dominates volume. Partial valuation shares use the valued subtotal, missing history is not zero, and destination transaction/payer counts are nonadditive. Custom ranges preserve amount/movement sums but leave transaction/payer distinct counts unavailable. Legacy snapshots lacking recipient rows say so explicitly.

Representative task: expand Unknown → inspect largest/top-five shares → compare USD versus transaction ordering → inspect full recipient identities and exact values → optionally filter main activity. A synthetic fixture includes a transaction paying two recipients, repeated payers, cross-token payments, a shared gateway and unvalued activity. Public recipient aggregates require the explicit v4 export contract; richer private labels and user prompts are not inputs.
