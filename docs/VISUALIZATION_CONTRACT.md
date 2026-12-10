# Visualization contract

User-confirmed December 10, 2026. Applies to public, synthetic and private analytical views and future charts. This is presentation policy; it never changes audited facts, valuation, evidence levels or coverage. [Dashboard design](DASHBOARD_DESIGN.md) owns the accepted BI layout.

## Numbers and units

- Use compact axis labels: `$11.2M`, `$1.1K`, `$50`; counts use `1.1K` without a currency sign. Use K/M/B/T suffixes and a meaningful level of precision, removing unnecessary trailing zeros. Never truncate a number with an ellipsis.
- Use rounded, evenly spaced tick intervals and a zero baseline for bars. Preserve nonzero sub-cent payments with additional precision (or short scientific notation at very small/large scales); never disguise activity as `$0`. Sparse count axes use distinct integer ticks.
- Show `$` only for a supported USD value. Native assets and atomic units retain their own unit context; a ticker that resembles a stablecoin is not valuation evidence. Peg/credit-face assumptions and partial valuation stay visible.
- Rounded labels are for reading magnitude. Keep exact atomic-derived amounts in details, tooltips/accessibility descriptions and tables. Do not round stored values, calculations, sort keys, chart coordinates or exports. KPI compaction, if later introduced, must also expose its exact amount.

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

## Analytical and visual rules

Start from the business question and selected population. Titles identify the metric and units; a claimed takeaway needs supporting coverage. Favor bars for magnitude/ranking and lines for ordered trends. Do not smooth away gaps, fill unknown periods with zero, imply causation, or manufacture growth from uneven acquisition. Distinct counts remain nonadditive.

Keep color restrained and consistent. Highlight selected data purposefully; distinguish reported, inferred and unknown with text as well as color. Retain material qualifications beside metrics. Light gridlines may support reading; remove decorative borders, unnecessary legends, repeated labels and redundant precision. Use direct labels when they reduce lookup effort, without labeling every point in a dense chart. Preserve readable contrast, keyboard access, accessible descriptions and a tabular alternative.

## Implementation and acceptance

`public-site/chart-format.mjs` is the shared display formatter used by both chart entry points. Public export includes this reviewed static module; no additional data endpoint or data fields are introduced. Formatting tests belong in `test/chart-format.test.mjs`; rendered acceptance belongs in `browser/tests/`. New chart work must check this contract, add relevant edge cases, and visually inspect desktop/mobile output. The daily quality loop includes formatting and visual regression checks. Passing numeric tests alone is not visual acceptance.

Acceptance cases: tiny positive/zero amounts, millions and values beyond JavaScript's safe integer range; USD versus native units; exact details after axis rounding; minute/hour/day/week/month; UTC midnight and cross-year dates; dense and sparse series; narrow-screen label bounds; unknown valuation and reported/inferred separation. Existing browser, offline and container gates remain required.

## Sources and interpretation

These are project defaults informed by Storytelling with Data, not a claim that every choice is prescribed by the book:

- [Declutter! (and question default settings)](https://www.storytellingwithdata.com/blog/2019/5/13/declutter-and-question-defaults), Elizabeth Ricks: remove non-informative decoration, label units clearly, simplify precision and date text, and use color intentionally.
- [Axis vs data labels](https://www.storytellingwithdata.com/blog/2017/8/2/axis-vs-data-labels), Cole Nussbaumer Knaflic: choose axis versus direct labels according to the audience's need for overall shape, exact values and emphasis.

Sources checked December 10, 2026. The compact-dollar and cadence-aware date preferences come directly from the user; thresholds, UTC examples and regression cases above are this project's implementation contract.
