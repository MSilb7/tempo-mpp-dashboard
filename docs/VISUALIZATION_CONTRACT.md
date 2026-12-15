# Visualization contract

## Population shares and flow inspection

Show USD and payment shares alongside their measures; label the denominator as the selected observed population, including unknowns, never chain-wide market share. Use a smaller signed pp change (43% to 46% is +3 pp), not relative growth. USD shares cover valued payments only; unavailable denominators/coverage stay explicit. Sankey tooltips have a clear name (app, app → tool, or tool), a scope subtitle, both USD and payment totals, accessible precision, cursor placement and keyboard/touch dismissal. The diagram states which metric controls width and which dates/filters apply.

## Activity time display

The shared Time zone filter sits beside Group chart by. UTC is the default. Local formats the broad coverage interval and minute and hour starts in browser time with the offset, including repeated hours, on axes, in inspection and in the observed-period table. The chart names the zone. Calendar periods, filters and acquisition records stay in UTC. Keep the underlying time scale and observed gaps when constraining a short plot.

## Cursor inspection and chart sizing

Pointer-triggered tooltips originate near the pointer (offset and flip/clamp at viewport edges), not the plot’s top. Hover inspection closes in blank space inside the chart and stays available when moving directly onto the tooltip. Keyboard inspection uses the selected mark, and touch can pin it. Chart axes inherit site typography at approximately 11 CSS pixels rather than enlarging with SVG width. At supported desktop/mobile sizes, plot, axes and bounded legend must fit in one viewport below navigation; detailed tables remain outside this chart budget. Use responsive coordinates and viewport-relative height limits.

## Compact chart inspection

Compact inspection tooltips show the selected period and bucket total first, then single-line ranked groups with matching swatches. Exact values use an expandable detail, not a permanent second line per group. Anchor pointer inspection at the cursor with edge-aware placement, cap collapsed width/height, and retain keyboard/tap dismissal. Single-series bars use the same date/value inspection without a group list. Dense line charts retain exact values in the paginated table.

User-confirmed December 10, 2026. Every information display is a visualization for this project. Applies to public, synthetic and private views: charts, tables, KPI cards, counters, percentages, badges, summaries, filters, legends, tooltips, detail panels, empty/error/loading states and human-readable reports. New components inherit this contract without a separate request. This is presentation policy; it never changes audited facts, valuation, evidence levels or coverage. [Dashboard design](DASHBOARD_DESIGN.md) owns the accepted BI layout.

## Choose the presentation for the task

| Surface | Reading task and default | Required context / exact-value access |
| --- | --- | --- |
| KPI cards and counters | Scan magnitude or status quickly. Use compact large amounts/counts where space warrants (`$11.2M`, `1.2M`); use grouped exact counts when they fit (`12,345`). Avoid strings of insignificant decimals. | Metric name, unit, selected period/population and material coverage; compact values have an accessible exact value in focus/tap details or an associated table. A hover-only title is insufficient. |
| Comparison/ranking tables | Compare values down a column. Align numbers right, labels left, use tabular numerals and consistent precision/units within each numeric column. | Clear column headers, readable dates and meaningful default sorting. Sort/filter using original values, never formatted strings. If compacted, exact values remain accessible. Do not truncate numbers or identifiers into ambiguous values. |
| Audit/detail tables | Inspect exact observations. Group integer digits and preserve meaningful atomic-derived decimal precision; trailing zeros need not imply extra accuracy. | Evidence, unit, time context and coverage remain available. Exact amount and identity values are readable/copyable; do not silently replace them with rounded summaries. |
| Charts and legends | Compare magnitude and time patterns. Compact ticks and readable cadence-aware dates; limit label density rather than data. | Same metric/population as related cards and tables, clear units, honest gaps and accessible exact details. |
| Percentages, deltas and progress counters | Show a rate or change with useful precision (usually 0–1 decimal places; more only when material). Counts remain integers. | Name the denominator/base and comparison period; distinguish percent change from percentage-point change. Missing/zero denominators or incomparable periods are unavailable, not a fabricated zero or infinity. |
| Filters, badges and summaries | Explain selected scope and current state in plain language. Use the same unit/date vocabulary as the results. | Native date inputs may use the browser's locale; selected-range summaries still state UTC semantics. Status is conveyed in text, not color alone. |
| Tooltips, details and human-readable exports | Supply the precision and qualifications omitted from the summary. | Keyboard/touch access, consistent units and readable timestamps with timezone. Machine exports retain canonical raw values and ISO times; presentation never rewrites them. |

USD summary preference clarified December 10: cards, coverage summaries and ranking/period-table summaries use a dollar sign and two decimal places below $1,000 (`$20.52`, `$20.00`). At $1,000 and above use compact K/M/B/T notation with useful precision (`$11.2M`). Positive sub-cent summaries use `<$0.01`, never `$0.00`; zero is `$0.00`. Full atomic-derived precision is available in keyboard/touch-expandable exact-value or row-detail panels. Native amounts without supported USD valuation keep their own units.

Compaction is contextual, not a requirement to abbreviate every number. A small exact count such as `11` needs no suffix. Do not force identical precision on unlike metrics; use consistent treatment for comparable values. Exact values must remain reachable without relying on a mouse. Nonzero small amounts must remain distinguishable from zero on every surface.

## Numbers and units

- Use compact axis labels: `$11.2M`, `$1.1K`, `$50`; counts use `1.1K` without a currency sign. Use K/M/B/T suffixes and a meaningful level of precision, removing unnecessary trailing zeros. Never truncate a number with an ellipsis.
- Use rounded, evenly spaced tick intervals and a zero baseline for bars. Preserve nonzero sub-cent payments with additional precision (or short scientific notation at very small/large scales); never disguise activity as `$0`. Sparse count axes use distinct integer ticks.
- Show `$` only for a supported USD value. Native assets and atomic units retain their own unit context; a ticker that resembles a stablecoin is not valuation evidence. Peg/credit-face assumptions and partial valuation stay visible.
- Rounded labels are for reading magnitude. Keep exact atomic-derived amounts in details, tooltips/accessibility descriptions and audit/detail tables. Do not round stored values, calculations, sort keys, chart coordinates or exports. Any compact card, counter or table cell must also expose its exact value through a keyboard/touch-accessible detail or associated exact table. Use digit grouping for readable full-value amounts and counts; retain all meaningful decimal precision in exact details.

## Calendar and time

| Grain | Axis example | Detail/table example |
| --- | --- | --- |
| Minute | Nov 18, 14:05 UTC | Nov 18, 2026, 14:05 UTC |
| Hour | Nov 18, 14:00 UTC | Nov 18, 2026, 14:00 UTC |
| Day | Nov 18 | Nov 18, 2026 |
| Calendar week | Week of Nov 16 | Week of Nov 16, 2026 |
| Calendar month | Nov 2026 | Nov 2026 |

Omit daily/weekly/intraday axis years only when all displayed buckets share a year and the selected range supplies the year. Show years across year boundaries; monthly labels always include the year. UTC is explicit for intraday values and bucket definitions. ISO timestamps remain in machine data and exact hover/accessibility details. Do not parse date-only data in the browser's local timezone. Label calendar weeks as weeks, not an unexplained Monday date or rolling WAU.

Use horizontal month names and a bounded set of non-overlapping labels that fit the available width. Reduce label frequency, not the underlying data. Dense series preserve all observations and missing-period gaps; exact detail remains available in the paginated table. Mobile labels must stay within the SVG bounds.

## Tables, states and interaction

Display each change as a smaller, readable subtitle directly under the metric in the same cell. Use signed percentages for relative changes (`+5%`), signed values with the metric’s own units for absolute changes (`+$1M`, `+120 payments`), and signed percentage points for differences between rates or shares (`+6 pp`). Define pp as percentage points in nearby text and name the comparison period and the relative base. Keep each column’s choice consistent. Use text for unavailable comparisons or an undefined relative base. Sort by the primary metric unless a separate sort control explicitly names the change.

Table captions/headings establish the population and units; a row count, subtotal and KPI must not silently refer to different selections. Totals use the underlying metric definition, including distinct-set unions where required. Rounded cells need not sum visually to an exact total; do not alter values to force a match. Keep reported, inferred and unknown funding separate in table rows/columns, counters, legends and accessible text as well as charts.

Use clear text for unknown, unavailable, no observations, loading and failed states. A dash is only acceptable with nearby context explaining it. Missing observations are not numeric zero; unavailable rates are not `0%`; a pending request must not leave stale values appearing current. Suppressed or inapplicable values need their own explanation when relevant. Signs and color communicate meaning consistently; an increase is not automatically good.

On narrow screens, use an explicitly scrollable table, sensible column priority, pagination or a detail view. Keep headers, units, labels and values associated; never clip the significant digits to make a layout fit. Use semantic table headers/captions, keyboard-operable sorting with its direction announced, readable contrast and tabular numerals for comparisons. Do not rely solely on color, a hover interaction or a tiny tooltip to explain material uncertainty.

## Analytical and visual rules

Start from the business question and selected population. Titles identify the metric and units; a claimed takeaway needs supporting coverage. Favor bars for magnitude/ranking and lines for ordered trends. Do not smooth away gaps, fill unknown periods with zero, imply causation, or manufacture growth from uneven acquisition. Distinct counts remain nonadditive.

Keep color restrained and consistent. Highlight selected data purposefully; distinguish reported, inferred and unknown with text as well as color. Retain material qualifications beside metrics. Light gridlines may support reading; remove decorative borders, unnecessary legends, repeated labels and redundant precision. Use direct labels when they reduce lookup effort, without labeling every point in a dense chart. Preserve readable contrast, keyboard access, accessible descriptions and a tabular alternative.

## Implementation and acceptance

`public-site/chart-format.mjs` is the shared display formatter used by both chart entry points. Public export includes this reviewed static module; no additional data endpoint or data fields are introduced. Formatting tests belong in `test/chart-format.test.mjs`; rendered acceptance belongs in `browser/tests/`. Any new or changed information display must check this contract, cover relevant edge cases, and visually inspect desktop/mobile output when rendering changes. Reuse shared display formatting rather than inventing a separate number/date convention per component. The public and local table/card paths also use its integer-safe exact number/amount, date/timestamp and share formatters. Public USD summaries use the shared `summaryUsd` formatter; expanded service/destination details and exact-value disclosures retain grouped full precision as selectable text. Native amounts and counts remain exact where they fit. No precision is hidden behind hover-only controls. Named, keyboard-scrollable tables retain semantic column headers and tabular numerals. The daily quality loop includes formatting and visual regression checks. Passing numeric tests alone is not visual acceptance.

Acceptance cases: tiny positive/zero amounts, millions and values beyond JavaScript's safe integer range; USD versus native units; exact details after axis rounding; minute/hour/day/week/month; UTC midnight and cross-year dates; dense and sparse series; narrow-screen label bounds; unknown valuation and reported/inferred separation. For rendered changes, exercise cards, counters, comparison/detail tables, tooltips, filters and states as applicable—not just chart axes. Check that a filter selects the same population across surfaces, exact values survive compaction, numeric sorting uses raw values, percentages name their bases, and touch/keyboard users can inspect precision. Verify table header alignment, tabular numerals, readable dates and horizontal overflow on mobile. Presentation review is separate from metric correctness; document unresolved deviations instead of treating passing chart tests as full contract compliance. Existing browser, offline and container gates remain required.

## Sources and interpretation

These are project defaults informed by Storytelling with Data, not a claim that every choice is prescribed by the book:

- [Declutter! (and question default settings)](https://www.storytellingwithdata.com/blog/2019/5/13/declutter-and-question-defaults), Elizabeth Ricks: remove non-informative decoration, label units clearly, simplify precision and date text, and use color intentionally.
- [Axis vs data labels](https://www.storytellingwithdata.com/blog/2017/8/2/axis-vs-data-labels), Cole Nussbaumer Knaflic: choose axis versus direct labels according to the audience's need for overall shape, exact values and emphasis.

Sources checked December 10, 2026. The compact-dollar, cadence-aware date and all-information-display scope preferences come directly from the user; thresholds, UTC examples and regression cases above are this project's implementation contract.

## Multi-series readability — confirmed December 10, 2026

Default to the **top ten categories plus Other**, ranked by the selected additive metric over the entire selected/filtered chart period. Freeze membership and colors across buckets; use stable entity keys to break ties. Other is the exact aggregate of the remaining categories, not omitted volume. Keep Unknown/missing and shared/ambiguous identity categories explicitly separate even when this creates more than eleven legend entries. Tables remain complete and paginated/searchable; filters and ranking use underlying values. Concentration is calculated before display bucketing.

For a client/server Sankey, independently select the top ten on each side, aggregate original edges once into Other clients / Other servers, retain Other→Other and unknown links, and verify flow conservation. Use additive USD or payment movements for stacked charts/Sankey; distinct transactions and addresses can overlap between groups and must not be presented as an additive stack. Provide exact-value and accessible tabular alternatives. This principle applies to future analytical projects and every group-by visualization unless a task-specific reason justifies a documented exception.

## Business-facing terminology — confirmed December 10, 2026

Lead with the business question or familiar entity name. Put the technical mapping in a short subtitle or definition, not the main heading. Apps & clients maps to the memo `client` field (an app, SDK, agent or backend claim, not necessarily a frontend). Tools & services maps to `server` identity (possibly a shared gateway, not necessarily an exact endpoint). Apply this to headings, tables, controls, counters and details; understandable wording must preserve evidence and identity uncertainty.

## Stacked-bar tooltips — confirmed December 10, 2026

Hovering any segment of a stacked bar shows one whole-bucket breakdown: a readable x-axis title (for example Oct 5, 2026), the selected metric/unit, then groups ranked descending by their exact value in that bucket. Each row pairs its group name with the same color swatch as the chart/legend and a consistently formatted value. Preserve the chart's stable top-ten membership and exact Other aggregate; Unknown/missing/shared remain explicit. Tooltip ordering is per bucket, not the chart's overall ranking. Use exact identity keys for deterministic ties.

Dollar summaries follow the two-decimal/compact convention, counts remain integers, and exact USD values remain readable in the tooltip. Never sort formatted strings or round calculations. State excluded unvalued activity and observed-only coverage. Keyboard focus and tap provide the same breakdown; Escape, repeat tap and leaving the chart dismiss it. Keep the tooltip within the viewport, scroll long lists, and avoid hover-only precision or color-only group identity. Global app/tool breakdowns and expanded row charts share this interaction. Test ordering, totals, color matching, metric changes, focus/tap/dismissal, filter redraw and narrow-screen bounds using synthetic data.
