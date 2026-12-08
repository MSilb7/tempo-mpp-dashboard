# Testing the dashboard

The browser reads a versioned, minimized projection of an audited SQLMesh publication. It can show the bundled synthetic acceptance sample or a selected private saved-production warehouse. This is a local inspection tool, not a deployed service or public-data release.

## Start with synthetic data

From the repository root:

```sh
python3 scripts/preview.py --port 8000
```

Open http://127.0.0.1:8000. The default `data/dashboard-demo.json` is entirely synthetic, generated through receipt replay, SQLMesh, assertions, a funding policy and publication audits. To regenerate it using the pinned Python environment:

```sh
.local/venv/bin/python -m analytics.dashboard_demo --home .local/dashboard-demo --output data/dashboard-demo.json
```

Use a fresh warehouse if experimenting with corrections. Regenerating a fixture must never use a live warehouse. The generator only creates invented inputs; the generic projector does not write public files.

## Rendered acceptance checklist

Select **Customer charges**. Expect 9.5 USDC.e, two movements, two distinct transactions and one payer address. The funding table must contain four separate rows:

| Origin | Evidence | Confidence | Token amount |
| --- | --- | --- | --- |
| Free credit | operator-reported | reported | 5 |
| Reported paid | user-reported | reported | 3 |
| Reported paid | operator-reported | reported | 1 |
| Inferred paid | model-inferred | low | 0.5 |

These are token amounts, not USD. Four funding-row movement counts must not turn into four payments. One additional self-transfer is excluded from the dashboard; it remains in underlying evidence. All roles together show 14 tokens and four movements, explicitly labeled gross transfers rather than customer demand. The separate provider settlement is 2 tokens with unknown funding provenance.

- Filter from January 8: customer charges become 1 token, one payment, operator-reported paid funding only.
- Group by week: UTC Monday buckets recompute from the filtered payment set. Missing periods are not filled with zero. These are calendar buckets, not ecosystem DAU/WAU/MAU or rolling active-account metrics.
- Change a tool assertion through `add-payment-assertions`: restart the preview and confirm the new tool label/filter appears with unchanged amounts.
- Replace the synthetic funding policy, correcting its third credit from inferred paid to reported free: after audited rebuild and restart, customer funding becomes 5.5 free, 3 user-reported paid and 1 operator-reported paid, with no inferred-paid row. Total remains 9.5.
- Inspect the source and assertion references, evidence basis, confidence, wallet-membership validity and separate complete-history assumptions. Missing assumption confidence stays unknown. Reported funding does not make FIFO a chain fact.
- Check an empty selection, narrow screen layout, keyboard focus and the coverage notice.

The Python/Node suites automate projection, conservation, identity unions, exact arithmetic, replay/overlap, corrections and serving boundaries. The browser suite below automates the baseline rendered acceptance; policy/tool restatement and restart examples above remain covered by Python integration and manual browser checks. The offline system eval alone does not claim to test rendering. Recorded acceptance is in EVIDENCE.md.

## Automated synthetic browser gate

From the repository root (Node 22+, Python 3 on PATH):

```sh
npm ci --prefix browser --ignore-scripts --no-audit --no-fund
cd browser
npx --no-install playwright install chromium
cd ..
npm --prefix browser test
```

The test-only package pins Playwright 1.65.2 and its Chromium revision through `browser/package-lock.json`. Linux setup may need `playwright install --with-deps chromium` to install OS libraries, as CI does. Package/browser installation uses the network; test execution uses no payment API, cloud database or paid service. These dependencies do not change the dependency-free application or ingestion CLI.

Each worker launches the real `scripts/preview.py` on a new ephemeral loopback port, serves the bundled SQLMesh-generated synthetic publication and shuts its server down afterwards. There is no configurable target URL, warehouse or private mode and no reuse of an already running preview. A fresh browser context blocks service workers, WebSockets and requests outside its owned preview. The default fixture must have `synthetic: true`; uncaught page errors or external requests fail the suite.

Seven Chromium checks verify:

- Fixed customer totals, payment/transaction/address set counts and four distinct funding rows, retaining user versus operator reports and low-confidence inference.
- Visible source/assertion references, wallet membership, separate history assumptions, incomplete coverage and unavailable USD.
- Role/tool filters, provider unknown funding and the separate inbound-funding population.
- Inclusive dates, empty and inverted ranges, reset behavior and clearing stale rows/totals.
- Daily, UTC Monday weekly and monthly chart buckets, recomputed after filtering.
- A supplemental browser-only second-token response with exact amounts above JavaScript's safe integer limit; this invented response is not a second audited SQLMesh publication.
- A 390×844 viewport without document-level horizontal overflow and keyboard-reachable filters.

The seven tests include a negative control: only the served test copy of `app.js` relabels inferred paid as reported paid, while totals stay correct. The **same funding-table oracle** used by the positive case must reject that specific mismatch; a timeout or unrelated error cannot satisfy it. Repository application code and warehouses are never mutated by this control.

CI's `dashboard-browser` job runs on PRs and main alongside `offline-validation` and `container-smoke`. All three must pass on the reviewed revision before accepting a browser-related change. The browser job is separate from the portable analytics container; its rendering result is not implied by the container eval. Tests have no retries and fail on focused tests. Local failure screenshots/traces stay in ignored `.local/browser-tests/`; CI retains assertion diagnostics in job logs, with no automatic trace upload. To inspect a local synthetic trace, run `npx --no-install playwright show-trace ../.local/browser-tests/<case>/trace.zip` from `browser/`.

This checks Chromium on a desktop and narrow emulated viewport, not Safari/Firefox, physical-device acceptance, private data, hosted delivery or a full accessibility audit. Missing browser dependencies are a blocked check, never a pass.

## Private saved-production preview

Use a separately populated, ignored warehouse that has already passed publication audits. No fresh acquisition is needed:

```sh
.local/venv/bin/python scripts/preview.py --warehouse .local/my-live-warehouse --private --port 8001
```

Without `--private`, live input is rejected. Open http://127.0.0.1:8001 locally. The server freezes the last audited publication at startup and checks that `latest.json` matches its immutable content-addressed copy. Restart only after a successful rebuild to refresh. It never queries partially rebuilt models.

Only allowlisted UI assets and `/api/dashboard` are served. Directory listings are disabled even if the index asset is missing. The projection omits raw receipts, policies, free-text sources, private wallet/transaction IDs and authenticated metadata. Stable opaque references support distinct counts and evidence lookup in the private publication; they are **not anonymization**. Host/origin checks, loopback binding, no-store responses, no CORS and a same-origin content policy constrain this local preview. Do not expose it through tunnels, a public bind, static hosting or repository-root serving. Private screenshots and exported payloads also stay ignored.

Reconcile a known saved workflow independently: expected provider legs, exact per-token amount, sourced tool linkage and unresolved roles. Repeat imports/assertions/policies and overlapping observations; amount/count rows must remain identical even when observation provenance changes. Correct a label in a separate test warehouse and confirm the refreshed screen. Keep production evidence out of fixtures and public documentation.

## Contract and limitations

`analytics/dashboard.py` owns the serving projection; `lib/dashboard-model.mjs` owns exact browser aggregation. Amounts are decimal strings, summed with BigInt, and formatted using reviewed per-token metadata when available. Without reviewed decimals, show atomic units. Never combine tokens or infer USD pegs. Payment, transaction and address counts use set unions; split allocation counts are nonadditive.

The primary view is positive MPP transfers excluding self-transfers. Role/tool filters affect this view and its funding allocations. Wallet funding received is a separate inbound population, including mints/non-MPP flows, filtered only by token and date. Explicit-purpose/inference disagreements remain visible. Uncovered funding becomes unknown; refund/conversion linkage remains unsupported. The current provisional rule applies only to event times before 2026-12-01T00:00:00Z and is not renewed by this UI.

USD valuation, account rosters/milestones, growth/cohorts, cloud deployment and continuous refresh remain follow-on work. No paid calls, provisioning or automated external publishing are part of this workflow.
