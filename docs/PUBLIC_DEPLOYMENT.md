# Public aggregate dashboard

**December 16 UTC · [History and recovery](HISTORY.md).** The initial hosted History release for #83 passed daily versus hourly reconciliation for 32 audited hours. Data remains provisional. Keep the local backlog separate from live scheduling. Use the capacity check before local index promotions. Recovery may reuse a neighboring block boundary only after verifying both sides. A failed local range stays pending. The merged revision c0d066b served 20,118 payments from 20,122 receipts. Its recent aggregate SHA-256 was 30dc2c7e5140c7be04b3b4e0d93b3d84f64acc7c8bba270bc29dd41d22edcbd8. The local history index digest was 66be8aa660600b70780bdfbd7b039cebc0d63e7bf62bbe0f8185df0551e9cd93. Both widths passed after waiting for startup. The previous reviewed hourly UI and release identifiers are retained privately. The deployment tooling requires the current R2 bindings and the active aggregate digest. Never roll back other publishers.

## Hourly cloud release

December 15, 2026 · [PR #80](https://github.com/MSilb7/tempo-mpp-dashboard/pull/80) merged at 3288c9d with the same tree as tested a571b74. The [hourly Worker](EDGE_USAGE.md) recovered the first failed hour. The initial public release has 295 eligible movements and SHA-256 7107b831fc96e8fbafab946ce066d4a8e68c0d08286dfead6e94e314a7be0451. This digest identifies the initial snapshot only.

Seven UI files were preserved. The eighth asset now reads the validated hourly aggregate. The release guard and local and hosted checks passed at 1280 and 390 pixels, including exact bytes, totals, coverage, filters, hosted response headers and private-path 404s. Preserve the dynamic route and bindings on future UI updates. The older static publisher would freeze updates.

The prior static release ending at 06:00 UTC remains available for rollback. Check traffic and the current digest before restoring it. Deployment and rollback identifiers stay in the private receipt under .local/production/edge-hosted.json in the hourly checkout. Later releases use the private current.json pointer. Keep local schedules disabled.

## Recipient and time controls

December 15, 2026 · [#78](https://github.com/MSilb7/tempo-mpp-dashboard/pull/78) merged at 802626c and [#76](https://github.com/MSilb7/tempo-mpp-dashboard/pull/76) at b3b5ee7. The [combined checks](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/49558224025) passed on b9d72df, identical in content to the merged revision. Cloudflare deployment a5b47a49-cc83-4bdf-9abc-0550f814bec0 served version 068552ed-9c6b-4d18-a7fa-2ac7a17008d8 at 100%. Only the HTML, two application modules and CSS changed. SHA-256 of the existing public JSON remained 639601423f2ef2a76ec2030f9692436d34e23dfd453412697d354aea54b083dc. Coverage still ends at 06:00 UTC.

The previous version 3c78d8e7-ab5c-46c7-9143-fda3212a3486 remains the rollback reference. The activity-groups checkout retains the prior bundle in .local/chart-release.bundle and the verified release in .local/ui-78.bundle. The paused publisher's local pointer and source pin predate this UI release. Before resuming, reconcile them against the active version and current main, verify the matching bundle and preserve the prior one. Never promote a stale checkout over these controls.

## Activity charts

[PR #74](https://github.com/MSilb7/tempo-mpp-dashboard/pull/74) deployed December 15, 2026 from 9eabd28 after [CI](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/49480808564). Deployment b1cce48a-db72-4511-9ecb-e7c6bf490709 served version 3c78d8e7-ab5c-46c7-9143-fda3212a3486 at 100%. The UI preserved the 13-hour release ending 06:00 UTC with 8,705 movements and JSON SHA-256 639601423f2ef2a76ec2030f9692436d34e23dfd453412697d354aea54b083dc. Previous version 89e33646-6786-442b-9df5-300e33cceb2e and its matching assets were retained for rollback under the ignored production directory in rollback-chart-74. The hourly checkout and runtime pin now include the four reviewed UI changes. Job definitions stayed unchanged. Verify the current deployment and hosted pointer before future changes.

## Earlier releases

First broad release on December 15, 2026 from [#72](https://github.com/MSilb7/tempo-mpp-dashboard/pull/72) at `ccdf715`. Deployment `6d49d439-3c9f-42b0-bd32-e256be9620be` served version `cc6a3306-f00c-46ef-9eb7-8d364a8c2b64` at 100%. Public JSON SHA-256 `df085fcbbe0c9daa841e2f110aa2992525f84bb5d672b585692dc2e0cf9f02f9`. All eight assets, headers, private-route exclusions and both viewport checks passed. Retained the verified v5 rollback bundle privately. For subsequent [hourly releases](PRODUCTION_USAGE.md#hourly-hosted-promotion) check hosted.json against actual hosted bytes.

The [v6 release procedure](PRODUCTION_USAGE.md) uses reconciled SQLMesh facts and exact UTC coverage. Keep the last verified v5 snapshot as a separate comparison. A staged bundle alone does not change this deployment record.

Previous v5 release: [PR #58](https://github.com/MSilb7/tempo-mpp-dashboard/pull/58), merged revision `3745683e8614c3a6683da94eba6dc477200ff791`, serves public recipient drilldowns and concentration on the five-day snapshot. Cloudflare deployment `d4eeeea2-9138-4c89-b69f-8d74f38a1c24` serves version `4d3becd6-e8e3-4eae-a907-09cd2c500752`. All eight hosted assets, security headers, private-route exclusions, and desktop/mobile acceptance passed. The public JSON SHA-256 remains `ecb5e23b246c3a5f8cd5ae9e92a6973d606155b79d27bd74dbf5f975ae180750`. Prior deployment `5773ae23-ffae-4958-896e-a58cbd58bdc0` and the ignored prior bundle documented in the PR are rollback references.

Earlier app/tool release: [PR #41](https://github.com/MSilb7/tempo-mpp-dashboard/pull/41), merged revision `3a579ad52651f9051838e252ad6c1aa4103d0c76`, deployed December 10, 2026 as `139e61e4c462411e8eed1f8ee2e8fe88`. All eight assets, security headers, private-path exclusions and hosted desktop/mobile checks pass. Public v5 digest `e033797d35374d8dfacf7b0b8178edf51d2a91666c0d704acfbd118be1604922` preserves prior token/window aggregates, valuation, catalog and acquisition coverage. [Hosted evidence](EVIDENCE.md#app-tool-hosted-acceptance--2026-12-10). Rollback is the retained `.local/tool-attribution/public-candidate` and `bundle.json` in the campaign-budget-authority worktree, with the v4 digest below; guard and verify again before use.

Previous tool-attribution release: merged revision `069bcf4203dabfa5f94e37c81d7eee71635a393e` ([PR #39](https://github.com/MSilb7/tempo-mpp-dashboard/pull/39)), deployed December 10, 2026 as `f90efc1e2b18402481d902863de3a55c`. Seven serving assets, headers, private-path exclusions and desktop/mobile attribution checks pass. Public v4 digest `1b5117b6f7fe381b7dceb0eb520855a8d56086b01a79b4517ddc5f67b95730ed` preserves the original sample and uses reviewed catalog v2. [Hosted evidence](EVIDENCE.md#public-tool-attribution-hosted-acceptance--2026-12-10). Rollback is the retained PR #37 `.local/public-releases/destinations-candidate` bundle with digest `fa0ed554743b431f69d9793942cf1da5e145497236cfeaa97c5327e7c77cc390`; guard and verify it again before use.

Previous service-destination release: merged revision `c6b3da43dee087bc69be914307f8d6726281d558` ([PR #37](https://github.com/MSilb7/tempo-mpp-dashboard/pull/37)), deployed December 10, 2026 as `277b6b75cbc6415c92718ee9d27d7acf`. All seven serving assets, security headers, private-route exclusions and desktop/mobile drilldowns are verified. The authorized v4 recipient export has SHA-256 `fa0ed554743b431f69d9793942cf1da5e145497236cfeaa97c5327e7c77cc390`; source acquisition, original totals/series and catalog are unchanged. [Hosted evidence](EVIDENCE.md#service-destination-hosted-acceptance--2026-12-10). Rollback is the retained PR #34 `table-counter-46b54a3` bundle and v3 digest below; it must be guarded and verified again if used.

Previous table/counter release: merged revision `46b54a3` ([PR #34](https://github.com/MSilb7/tempo-mpp-dashboard/pull/34)), deployed December 10, 2026 as `3febb552c8eb49feb268614ed14841ba`. All seven serving assets and public-data bytes match the reviewed release. [Hosted acceptance](EVIDENCE.md#table-and-counter-hosted-acceptance--2026-12-10) records verification. The prior chart-formatting bundle below remains the rollback reference.

Previous chart formatting release: `363146c` ([PR #31](https://github.com/MSilb7/tempo-mpp-dashboard/pull/31)), deployed December 10, 2026 as `fd190426ecbe43fe8331c8d7e8356ace` after browser/offline/container CI passed. All seven hosted assets match; daily/monthly labels and unchanged exact totals pass hosted browser review. The real aggregate JSON is byte-identical to the prior usage release below. [Evidence](EVIDENCE.md#compact-axes-and-readable-dates--2026-12-10). The previous six-file usage bundle remains available for rollback.

Site: [Tempo MPP Dashboard](https://tempo-mpp-observatory.msilb7.workers.dev/). Public usage release `dc6b984` ([PR #30](https://github.com/MSilb7/tempo-mpp-dashboard/pull/30), merged as `cf92917`) passed browser, offline and container CI, then deployed on 2026-12-10 as `65aed1c058904c2b8de76e9ca86c6771`. All six hosted files match the reviewed release; hosted controls, totals, sticky tabs and private-path 404s pass. [Acceptance evidence](EVIDENCE.md#public-usage-hosted-acceptance--2026-12-10) records scope and the aggregate digest. The real sample is frozen November 18–20 data: 3,000 verified receipts out of 13,908 discovered, with partial acquisition and unknown service coverage visible. This is a larger saved snapshot, not an automatic refresh or cloud warehouse.

Previous approved-layout release `410d986` deployed on 2026-12-09 as `48a9c6d5514b4650bf345754a29b011c`; its reviewed assets remain available locally for rollback.

Previous BI overview release `77a51d7` deployed as `603ea915b5324a1286af61268fad7f0a`; its reviewed release remains available locally for rollback. Source review is in [PR #14](https://github.com/MSilb7/tempo-mpp-dashboard/pull/14).

Initial release code `cf03d23` passed [all three CI jobs](https://github.com/MSilb7/tempo-mpp-dashboard/actions/runs/48163843480) and hosted browser/readback verification. Deployment receipt and generated data remain in ignored local release storage. Source review and final checks are recorded in [PR #11](https://github.com/MSilb7/tempo-mpp-dashboard/pull/11), retargeted to main after browser PR #10 merged. Deployment and Git review are separate actions.

The user authorized an ungated Cloudflare site using real payment aggregates on 2026-12-08. Unshared URLs are still public. Public chain facts do not make authenticated API responses, user/operator reports, wallet ownership or workflow associations public. This release deliberately excludes those private inputs.

## Publication policy versus current schema

The deployed schema's omission of transaction-level records and labels is narrower than the accepted product policy. Public chain details and publicly sourced operator/service/funding/wallet labels may be published with their provenance and uncertainty; exact prompts, outputs, credentials and private capabilities remain excluded. [Public attribution](PUBLIC_ATTRIBUTION.md) defines the next reviewed extension. Do not bypass the current upload allowlist to add these fields; extend and test the contract first. Aggregate analytics takes priority over transaction drilldowns.

## Release boundary

`analytics.public_site` reads an existing immutable audited publication through the checked dashboard loader, then constructs a new allowlisted aggregate schema. It uses only positive MPP payment facts excluding self-transfers and token metadata from the checked-in public token registry. All role/tool assertions, funding credits/allocations, wallet membership, source text, evidence references, payment IDs, transaction IDs, payer identifiers and opaque identity hashes are discarded. Recipient identifiers are discarded by default; the explicitly authorized v4 extension below retains only public chain/address recipient aggregates. No public classification is inferred from private labels. Consequently the site shows gross MPP transfer volume, not tool spending, customer demand or free/paid funding attribution. Unknown remains unavailable, not free or confirmed paid.

Amounts stay exact atomic-unit strings, per token. Counts are computed from identity sets locally for each observed window and each calendar bucket; transaction/payer identity sets are never exported. The opt-in v4 extension retains public recipient identities. The browser uses an exact precomputed window for distinct counts. Custom calendar ranges sum daily volume and movements; transaction/payer distinct counts stay unavailable rather than summing daily distincts. V4 service details can union exported recipient identities for exact recipient counts. Daily, UTC Monday weekly, monthly and all-observed windows are available. Missing periods are unobserved, not zero ecosystem activity. Small aggregate cells are not a guarantee of anonymity.

Acquisition dates, observed dates, selection bias and incomplete coverage remain visible. Export generation time is not acquisition freshness. This is a frozen saved-data snapshot; ingestion, SQLMesh, durable checkpoints and private evidence remain local. No cloud model runner, remote database or automatic refresh is provisioned.

## Public usage contract v3 — 2026-12-10

Version 3 adds an exact `all` token cell alongside individual token cells, timestamp-derived UTC minute/hour series, and explicit valuation coverage. `amountAtomic` in the `all` cell uses the shared USD decimal scale; native token cells retain their own units. Cross-token transaction/address totals are source-set unions computed before identifiers are discarded. Never derive them by summing token cells.

Reviewed registry identities supply `usdPeg: "1"` and `usdBasis`: `stablecoin-peg` or `credit-face-value`. The user explicitly chose nominal USD assumptions instead of DEX prices. [Mercator's public MACH documentation](https://mercator.sh/docs#mach) supports its USD purchase face value, not cash redemption; [Open Standard](https://joinopenstandard.com/integrate) documents OUSD's USD parity and exact Tempo contract. Unknown denominations have null valuation and remain counted in `unvaluedMovements`; any combined USD result is a valued subtotal when that count is nonzero. This does not change FIFO evidence or identify paid funding.

Minute series require fewer than 31 inclusive selected days; hour series require fewer than 366. Missing source timestamps produce unavailable intraday series, never fabricated midnight activity. Sparse observed buckets retain gaps as unobserved. Rendering limits and table pagination do not change the underlying aggregate values. Custom date ranges still cannot sum distinct counts; only exact exported ranges carry exact window distincts.

The schema and independent deployment guard keep the same public-data exclusions. Public service groups remain catalog/memo inferences with unverified historical validity, explicit shared gateways and unknowns. Legacy v1/v2 releases remain supported for rollback. The SQL warehouse schema and SQLMesh model lineage are unchanged by this serving-schema extension.

## Public recipient contract v4 — 2026-12-10

The user explicitly authorized recipient-address drilldowns to investigate unknown service concentration and prioritize mapping. `--include-public-destinations` opts into `public-destination-aggregates-v4`; it requires an approved public catalog. Default exports stay v3. The new release remains aggregate analytics: no transaction hashes/rows, payer identities, private wallet ownership, job links, prompts, outputs or funding assertions are added.

Each service group in an exact window cell and its daily series carries `destinations`: canonical decimal chain ID, lowercase 20-byte recipient address, exact amount, movements, distinct transactions/payers, recipient count and valued/unvalued movement counts. All recipients in the selected sample are exported; the UI paginates five at a time rather than silently discarding a tail. Intraday/week/month service series reuse existing aggregates without duplicating recipient identities. Existing export byte/row limits still fail closed.

Amounts and movements partition their parent service; distinct transaction/payer counts may overlap across recipients and are never summed into parent demand. The exporter computes set unions before identifiers are discarded; the independent upload guard verifies shapes, exact recipient partitions, daily/window reconciliation, cross-token scaling/unions and identity consistency. Full chain/address keys distinguish chains. Custom-date destination rows sum daily amounts/movements only, leaving transaction/payer distincts unavailable. Concentration is based on selected volume (valued USD subtotal when partial), not all-chain service usage.

Build through the existing immutable-publication loader and pinned catalog, adding `--include-public-destinations` to the command below. A v3→v4 release is a reviewed data-schema extension, not a UI-only byte-copy release. Strip the new recipient fields and compare every prior aggregate/coverage/catalog field with the previously approved export, allowing only schema/release/generation metadata to differ. Independently check recipient partitions against the saved chain facts and exclude payer-only/transaction identities. Preserve original acquisition timestamps, sample scope and catalog observation. No source refresh or paid call is required. Legacy v1–v3 snapshots remain supported for reading/rollback.

## Build and review a release

Use the pinned analytics venv. Choose a **new ignored output directory**; the builder refuses overwriting an existing release and copies only seven serving files plus the header configuration. The shared BI stylesheet `overview.css` is served as `style.css`.

```sh
.local/venv/bin/python -m analytics.public_site \
  --home .local/approved-audited-warehouse \
  --output .local/public-releases/release-name \
  --allow-live-public-aggregates
node deploy/make-bundle.mjs .local/public-releases/release-name > .local/deploy-bundle.json
```

Without the explicit live-export flag, live input is rejected. The output must remain under ignored `.local/`; even approved live aggregates are not committed as test fixtures. Compare exact amount/movement/transaction/address counts against the source publication independently. Scan the output against source identity/provenance references. Inspect every emitted file; never upload a warehouse, `latest.json`, repository root, `.local/` directory or private preview projection.

For a UI-only migration with no data refresh, create a new ignored release directory; copy `index.html`, `app.js`, `client-server.mjs`, `chart-format.mjs`, `404.html`, `robots.txt` and `_headers` from `public-site/`, `overview.css` as `style.css`, and `public-data.json` byte-for-byte from the prior reviewed release. Confirm the source JSON matches the existing hosted JSON and preserve its original generated/acquired timestamps. Run `make-bundle.mjs` on the new directory and invoke `deployStatic` with a mock request that stops before networking to exercise its independent contract guard. Keep the previous release intact for rollback. Do not use this procedure to substitute private projections or refresh data without the audited exporter.

Run exporter unit tests, Node tests and the synthetic browser suite. Require `dashboard-browser`, `offline-validation` and `container-smoke` on the release code revision. Public UI tests use invented aggregate responses; saved production evidence never becomes a fixture. The container includes the public exporter/assets so the release contract travels with the runner.

## Public JSON publication checklist

`/public-data.json` is the approved static aggregate download. The dashboard links to it and describes observed coverage, acquisition and export dates, and included fields. Its structure follows the versioned serving contract. Treat app/tool names as memo-based inferences and recipient addresses as settlement observations.

1. **Establish the consumer and scope.** Reuse the existing download while it covers the task. For a new file, name its consumer, grain, units, selection, update cadence and exact source. Obtain explicit approval for new fields, publication scope or a refreshed dataset.
2. **Project and review.** Generate an allowlisted versioned file from an immutable audited snapshot or pinned reviewed public registry. Include generation and observation metadata, evidence/confidence, limits or coverage, and a schema version. Use exact decimal strings for amounts where needed. Review upstream redistribution rights and any reuse language before promising downstream rights. Keep payer identities and private join inputs outside every public artifact.
3. **Validate and release.** Require a synthetic positive case and rejection of private or unknown fields in the independent upload guard. Reconcile data against the pinned source, enforce asset size limits, and apply the exact-head review and release checks below. A UI-only release retains the approved JSON byte-for-byte.
4. **Verify and document.** Read back every expected file and compare hashes and headers, check public/private paths, exercise the download and main consumer flow, and retain rollback assets. Document stable paths, fields, scope and timestamps near the download. Keep incompatible schema changes on a new versioned contract.

A proposed next file is a **public attribution registry** with stable IDs, reviewed names, memo-match status, public evidence links and observation dates. Pin it to the published snapshot, and keep private aliases, payer addresses and the operator's mapping ledger outside the extract. This is a future proposal pending a consumer and source review. A separate coverage or daily-history file can follow the same checklist if a consumer needs that slice without the full bundle.

## Post-merge release checklist

[Standing merge/deployment policy](MERGE_POLICY.md#merge-to-verified-deployment--confirmed-2026-12-10) authorizes completing applicable merged serving changes without another user prompt. This checklist is executed by the agent; no unattended deployment hook has been enabled.

1. **Classify the change.** Compare the deployed release against the merged serving inputs (`public-site/`, `overview.css`, and relevant `deploy/` behavior). If the reviewed artifact is unchanged, record no deployment needed. Pipeline/schema/exporter changes require their own data acceptance and do not automatically refresh the site.
2. **Bind the candidate.** Record the merged revision and reviewed PR head; verify all three required CI jobs on the tested tree. Verify integration preserved that tree (or run gates on the changed revision). Inspect current main and hosted artifact identity to avoid overwriting newer/concurrent work.
3. **Stage and guard.** Follow the UI-only copy procedure above when data is unchanged. Preserve approved JSON bytes and timestamps, verify them against the hosted JSON, inspect the eight public assets and run the independent `deployStatic` guard offline. Keep the previous bundle intact and confirm the release directory is ignored by Git.
4. **Upload once.** Use the existing static project and connected API. Keep upload JWTs in memory. Do not enable new bindings, runtime, billing or automatic build triggers. If the response is ambiguous, inspect actual state before retrying.
5. **Verify the hosted result.** Check all eight public file hashes, configured headers, private-path 404s listed below, exact totals, coverage/unknowns, filters, readable tables/counters and desktop/mobile interaction. Public funding remains unavailable unless a separately reviewed public schema supports it. Synthetic mixed-origin browser acceptance still guards reported/inferred separation in the richer local dashboard.
6. **Close the release.** Save detailed receipts/screenshots under ignored `.local/`; update sanitized STATUS/EVIDENCE and this release record through a reviewed PR. Record revision, deployment ID, unchanged/new data digest, validation, rollback reference and any blocker. A documentation-only evidence follow-up does not trigger another deployment. On a defective release, redeploy the prior reviewed bundle and verify it before reporting recovery. If initial readback shows earlier bytes while the new version is active, verify propagation and retry readback before considering another upload.

## Hosting and deployment

Use **Workers Static Assets, with no Worker script or bindings**, at a dedicated `tempo-mpp-observatory` project. Static asset requests/storage are free under the [documented billing model](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/). No paid API, compute benchmark or analytics backend is used. No custom domain is required; the account's existing workers.dev subdomain supplies HTTPS.

The connected Cloudflare API can deploy the reviewed bundle using `deploy/cloudflare-static.mjs`. Pass an authenticated `cloudflare.request` adapter, standard `fetch`, the chosen account ID, site name and parsed bundle. The implementation registers the complete eight-file manifest, uploads only requested hashes using the temporary upload JWT, and redeems the completion JWT in a metadata-only Worker upload. JWTs stay in memory and are neither returned nor stored. It then enables workers.dev and disables version-preview URLs. It refuses unexpected paths, a private-preview payload, unexpected nested keys and invalid scalar types before any network call. Version 1 accepts ordinal token IDs, bounded ASCII ticker symbols, exact atomic integer strings and fixed observed-window labels; it does not accept arbitrary free text. This guard is schema validation, not a substitute for reviewing the exporter and the eight public asset files. `_headers` is passed as asset configuration, not a public file.

API reference: [direct static asset uploads](https://developers.cloudflare.com/workers/static-assets/direct-upload/). This repository uses the connected API, so it has no new Wrangler/CLI configuration or stored credentials. Teammates need their own scoped authorized connector; if using a CLI later, follow the current Cloudflare skill's `cf` workflow.

The public asset list is `/index.html`, `/app.js`, `/style.css`, `/404.html`, `/robots.txt`, `/client-server.mjs`, `/chart-format.mjs` and `/public-data.json`. Missing paths return 404; no API route exposes the private dashboard. Same-origin CSP, no-store, no-referrer and nosniff headers are configured. Robots/noindex is a search-engine hint, **not access control**.

After deployment, verify HTTPS responses, mode/coverage, exact totals and filters, plus 404s for `/api/dashboard`, `/api/private/payer-rankings`, `/latest.json`, `/.local/` and `/data/dashboard-demo.json`. Compare the served aggregate JSON byte-for-byte with the reviewed release. Record the version and URL in the local release receipt and sanitized status docs. Actual deployment is only claimed after readback.

## Refresh and recovery

Every data refresh repeats the audited local build, public export review, tests and upload under its authorized scope. UI-only releases follow the post-merge checklist above. Uploads create a new asset version; prior successful assets remain in Cloudflare version history. If validation/upload fails before the final metadata update, the previous deployed version is unchanged. If enabling the public route fails after upload, inspect actual Worker/version state before retrying. For rollback, redeploy the prior reviewed asset bundle (kept in ignored local release storage), then verify readback. Do not expose a private warehouse as a recovery shortcut.

The shared `chart-format.mjs` module is the seventh allowlisted serving file in new builds. Legacy six-file bundles remain accepted for rollback; no other asset paths are admitted. Data JSON is unchanged by a formatting-only release.


## Catalog-v2 attribution release — 2026-12-10

Merged serving revision `069bcf4203dabfa5f94e37c81d7eee71635a393e` is deployed as `f90efc1e2b18402481d902863de3a55c`. Public JSON digest: `1b5117b6f7fe381b7dceb0eb520855a8d56086b01a79b4517ddc5f67b95730ed`. This reviewed attribution refresh preserves the original selected receipt population, acquisition coverage and nominal valuation; only service resolution uses the approved v2 catalog. No private labels/job joins are added. [Acceptance and rollback](EVIDENCE.md#public-tool-attribution-hosted-acceptance--2026-12-10) record CI, exporter/SQLMesh reconciliation, exact asset readback and desktop/mobile verification. The public schema remains v4; method `public-catalog-memo-v2` indicates published realm/hostname matching, still model-inferred and historically unverified.

## App/tool aggregate contract v5

V5 is opt-in via `--include-public-destinations --include-client-server`. It extends
v4 with strict aggregate-only client/server graph fields: public app labels and
source URLs, registry digest, exact published-window app/tool/edge metrics, daily
series, concentration summaries and comparison readiness. Payer/transaction sets
and raw fingerprints are not public fields. Live export must carry the client
registry pinned in the immutable audited SQLMesh publication. Changed labels
require explicit restatement; the exporter does not load a newer live registry.

`deploy/graph-contract.mjs` is an independent nested allowlist and conservation
check, including graph tool totals against v4 service breakdowns. Live comparisons
are disabled; only synthetic complete scenarios may carry ready comparisons.
`client-server.mjs` is the eighth serving asset and must be included in byte/header
verification and rollback bundles. Existing v1–v4 rollback remains supported.
Do not copy the browser synthetic graph fixture into a real release. Follow the
same reviewed-head, no-private-fields, staged guard, hosted verification and
rollback process. This extension does not broaden acquisition or spending.


## Five-day composition release — 2026-12-11

[PR #52](https://github.com/MSilb7/tempo-mpp-dashboard/pull/52) merged as `dcda5a584e7f6a479e4b5cbd3050e67a6466d61a` after all final-head CI gates, including browser and network-disabled container eval. Deployed at the existing [Cloudflare site](https://tempo-mpp-observatory.msilb7.workers.dev/) as `9f61cedb8f0645e5a316dae2bb9b6e73`; aggregate SHA-256 `ecb5e23b246c3a5f8cd5ae9e92a6973d606155b79d27bd74dbf5f975ae180750`. Both concurrent hover-dismissal and table-layout improvements are retained.

Authorized data refresh: November 18–22, 3,400 payments/transactions, 10 distinct payer addresses, 32 recipients and $119.210133 nominal USD equivalent. Coverage remains partial: 41/85 campaign windows and 3,400/17,472 discovered receipts verified; 14,072 known receipts pending. Coverage v2 preserves both source manifests and original acquisition/catalog timestamps. Original three-day daily metrics and attribution are unchanged; overlap/replay tests preserve canonical totals. Named tools cover 483/3,400 payments; 2,917 remain unknown. These are memo-inferred identities, not verified tool calls.

Readback matched all eight assets and security headers, and all four private paths returned 404. Desktop/mobile rendering, the two new date filters, coverage details and unavailable public funding were verified without console errors. No acquisition, paid calls or private job data. Detailed receipts, exported data and rollback bundle are ignored under `.local/multi-campaign-release/`; `rollback-current-bundle.json` preserves the pre-refresh PR #53 UI with the prior three-day data.
