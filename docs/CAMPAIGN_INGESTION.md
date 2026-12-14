# Multi-day ingestion campaigns

## Check search scope before backfill

**History is on hold.** On resumption use `--search-scope broad` for Usage. This assertion checks pinned selectors before dispatch. It never converts a targeted job or grants budget. The coordinator CLI defaults to broad for init, register-daily, run and run-hour. Explicit `--search-scope targeted` is for separately scoped investigations. Keep the hourly Usage template broad.

Run either command offline. The first describes intent. The second replays a saved manifest and its snapshots and reports progress as well.

```sh
node scripts/memo-campaign.mjs scope .local/continuity/PIPELINE/config.json
node scripts/memo-campaign.mjs scope .local/campaign/manifests/MANIFEST.json
```

| Field | How to use it |
| --- | --- |
| `searchScope` | `broad` requires both `tokens: "all-native"` and `fingerprints: "any"`. `targeted` means explicit token and fingerprint lists. Never use a targeted result to close a broad coverage gap. |
| `chainId`, `ranges` | Check the chain and every half-open UTC interval with its inclusive block bounds. Manifest output also distinguishes synthetic evidence. |
| `segmentUnit`, `segments`, `windowBlocks` | Hour or day, number of segments, and maximum blocks per log query. A smaller window changes query size only. |
| `windowsRequested`, `windowsQueried` | Compare the actual block partitions and requested UTC intervals across jobs. Counts alone cannot rule out gaps. |
| `candidatesDiscovered`, `receiptsVerified`, `receiptsPending` | Retain unresolved candidates even when every window was queried. Deduplicate overlaps by identity before combining jobs. |

New run records and manifests carry the label. Older records derive it from the original config without rewriting evidence. A conflicting label fails validation. Before marking an interval covered, check broad scope, contiguous requested ranges, queried windows, verified candidates and provider limitations separately. Keep unknowns and explicitly identify unobserved periods.

## Broad MPP discovery

Use the existing guarded coordinator with **both** selectors below in a new campaign or an unprepared hour. Preserve the existing limits, independent ledger and UTC boundaries. Empty arrays are invalid. The single-selection script remains targeted.

```json
{"tokens":"all-native","fingerprints":"any"}
```

1. Query TransferWithMemo by topic over bounded block windows without an address filter. Keep every native MPP-v1 candidate regardless of client, server, amount or registry match. Verify discovered logs against full finalized receipts. A queried window can supply receipts while others remain unqueried. Receipt caps still apply. Fail closed on inconsistent logs, unsupported layouts and oversize single-block responses.
2. Inspect each receipt independently for native v1 tokens. This catches additional tagged siblings in a selected receipt. Preserve raw evidence. Apply existing positive ordinary non-self rules in the public facts model. No spam or attribution exclusion runs by default. Downstream token filters use chain and address. Reversing a filter needs no reacquisition of stored evidence.
3. Review `windows[].discovery.review` for tagged logs outside the native namespace and unfamiliar version bytes, including transactions with no v1 payments. These are unverified discovery observations. The hourly worker records counts under `discoveryReview` and an ignored per-manifest report. Version and unsupported-emitter counts can overlap. Neither category enters v1 totals. A changed event signature, tag or memo envelope requires a separate detector. Promote a decoder only with sourced semantics, adversarial fixtures and reviewed replay.
4. The broad live mainnet hourly worker attempts one anonymous official token-list fetch per UTC day per runner with discovered v1 candidates. Cache the attempt before dispatch. Store sourced observations separately. Metadata failure leaves raw facts available. Listed names and decimals are review candidates only. Unknown tokens remain unvalued. Never use an emitter-provided URL.
5. Preserve the scope break. The current public exporter and campaign composition reject broad inputs until the public contract supports the new coverage fields. The old dashboard remains on its reviewed sample. Track provider omissions, pending work and unqueried windows separately. Do not infer chain completeness or comparable growth from a successful cursor advance.

For a fresh private hour, use the [hourly cursor](../analytics/hourly_cursor.py) with a persisted template, budgets and first-hour identity. The supervised pilot used the existing anonymous endpoint, 1,750-block windows and four-receipt batches. Retain both the boundary and hourly ledgers. Audit review files alongside original manifests. Do not combine discovered candidate counts with verified payment counts.

The legacy instructions below describe targeted campaigns. Do not convert an existing checkpoint, replace an already prepared hour, reset a budget or run two collectors over the same hour to increase its allowance.

**Migration update:** explicit reviewed local memo-campaign migration is now provided by [the pipeline runbook](LOCAL_PIPELINE.md#reviewed-legacy-campaign-migration). Earlier statements below about migration being unimplemented describe the original slice. Consumed allowance remains immutable; SQLite/cloud migration is still unsupported.

Use this path for bounded history expansion. It reuses the canonical receipt decoder and SQLMesh models; the older single-selection adapter in [INGESTION.md](INGESTION.md) remains compatible. A campaign is a durable acquisition scope, not proof of complete chain activity or a Mercator job log.

## Scope and limits

Config is immutable after initialization: chain, anonymous HTTPS RPC endpoint, approved token addresses, public memo fingerprints, explicit UTC-day segments, window size, snapshot batch size, per-run limits and cumulative limits. Never edit a consumed budget or delete a checkpoint to continue. Change scope through a separately reviewed campaign with a new warehouse and retain the old evidence/history. The current importer refuses a different campaign ID in an already bound warehouse; combining campaign scopes is not silently inferred. Fact-identical prior observations can be retained only within the new manifest’s exact receipt and movement population. Ledger bounds apply to the campaign store; creating a new directory is not an authorized way to evade its cumulative cap.

The initial campaign requests November 18–20 UTC, using five reviewed tokens and Mercator's public server-or-client fingerprint. Limits are 3,000 receipt attempts, 120 log queries and 12,000 **total RPC calls** across all runs. Each explicit run permits at most 300 receipt attempts, 20 log queries and 1,400 total calls. Receipt/finality/block/chain checks, failed calls and retries in later runs all consume the relevant limits before dispatch. No automatic retry, authentication, signing or payment occurs. HTTP 402/429 and unknown source failures stop; inspect before explicitly starting another bounded run.

A fixed-source public timestamp lookup can seed boundaries, but the RPC checks the block before/at each day start and at/after its exclusive end. It verifies finalized range anchors at each run start and again before producing a serving manifest. Receipts are checked against discovery logs, canonical blocks and the exact UTC day. Current catalog labels remain unauthenticated memo interpretations with unverified historical validity.

## Configure and continue

Keep config and all evidence beneath ignored `.local/`. The CLI rejects output path/symlink escapes. Use the shared token registry to choose tokens; a valid address is not asset approval. Example shape (replace placeholder public values and block bounds; never use credentials):

```json
{
  "chainId": "4217",
  "endpoint": "https://PUBLIC_RPC",
  "tokens": ["APPROVED_NATIVE_TOKEN_ADDRESS"],
  "fingerprints": ["PUBLIC_TEN_BYTE_FINGERPRINT"],
  "segments": [
    {"id":"2026-11-18","startUtc":"2026-11-18T00:00:00Z","endUtc":"2026-11-19T00:00:00Z","fromBlock":1,"toBlock":2}
  ],
  "windowBlocks": 10000,
  "batchSize": 25,
  "campaignCaps": {"rpc":12000,"logs":120,"receipts":3000},
  "runCaps": {"rpc":1400,"logs":20,"receipts":300}
}
```

Segments must be ordered, disjoint full UTC days with disjoint inclusive block ranges. Discovery rotates among days before receipt acquisition begins. Receipt batches then rotate among days; the next cursor survives process restarts. Partial counts therefore remain selected subsets, not representative population estimates.

```sh
node scripts/memo-campaign.mjs run .local/campaign/config.json .local/campaign/run --new-batch --search-scope targeted
node scripts/memo-campaign.mjs status .local/campaign/config.json .local/campaign/run
# After inspecting status/budgets, the identical run command continues the same campaign.
```

Status is offline: it does not make RPC calls. `--new-batch` is explicit continuation, not a counter reset. An already completed campaign is idempotent. At the cumulative cap, preserve pending work; no further calls are dispatched. The tiny append-only `requests.jsonl` ledger is fsynced before every request. The checkpoint is saved at meaningful work boundaries; recovery derives counters from the ledger. A missing checkpoint beside existing artifacts or a truncated ledger fails closed. A stale writer lock requires verifying that its process has stopped before removing only that lock; never remove the evidence or ledger.

Each successful final-anchor check creates an immutable `manifests/<sha>.json` referencing exact `snapshots/<sha>.json` bytes. A failed run marks current serving validity false and does not replace a prior immutable good manifest. Do not promote failed/unchecked progress as refreshed coverage. Raw manifests contain public chain identifiers and stay ignored.

## Audited import and public projection

Use a separate live warehouse, never `init-demo`. Import the exact reviewed latest valid manifest path from status:

```sh
.local/venv/bin/python -m analytics.acquisition \
  --home .local/campaign/warehouse \
  --manifest .local/campaign/run/manifests/MANIFEST_SHA.json
```

The loader replays source evidence, stages the intended manifest before facts, and rebuilds SQLMesh once per batch. The complete canonical receipt **and movement** sets must match that manifest. Extra overlapping acquisition observations are allowed only if they describe the same already-covered facts; they cannot add payments or inflate distincts. Snapshot/manifest digests and acquisition chronology are independently checked. Repeating a manifest preserves publication bytes. A coverage-only revision still produces a new audited publication even if payment facts are unchanged. Interrupted partial staging cannot be published by generic resume; retry the same manifest to finish it. Errors leave `latest.json` pointing at the previous successful publication. A zero-receipt manifest remains a local progress record, not a zero-activity dashboard.

Refresh/review a public catalog following [CATALOG.md](CATALOG.md), then build a new local candidate:

```sh
.local/venv/bin/python -m analytics.public_site \
  --home .local/campaign/warehouse --catalog-home .local/catalog \
  --output .local/public-releases/multiday-candidate \
  --allow-live-public-aggregates
```

The minimized `coverage.acquisition` summary includes per-day requested/queried/completed windows, discovered/verified/known-pending receipt counts, update time and manifest digest. It omits raw wallet/transaction/fingerprint lists and endpoint details. These counts describe the whole acquisition before dashboard filters. Unknown unqueried candidates are not included in known pending counts. Provider completeness remains unverified even when all requested windows complete. Whole-receipt metrics can include adjacent MPP movements; a server/client match does not prove project membership, origin, workflow or economic role.

The BI view preserves shared gateways and unknown services. Missing requested dates show no observations, not zero chain activity; payment series remain sparse. Volume and movement counts are additive, while exact distinct addresses/transactions require precomputed window sets. Uneven/partial coverage does not support growth comparisons. Local export is not a Cloudflare deployment; use normal review, CI and publication gates separately.

## Offline acceptance

```sh
node --test test/memo-campaign.test.mjs test/deployment.test.mjs
.local/venv/bin/python -m unittest analytics.tests.test_acquisition analytics.tests.test_public_catalog_site -v
npm --prefix browser test
```

Fixtures are explicitly synthetic. Tests cover three-day round-robin progression, interrupted calls and staging, request-ledger recovery, missing-checkpoint refusal, immutable budgets, altered manifests/snapshots, day/finality/chronology checks, overlaps, unknown services, no-observation UI states and unchanged reported/inferred funding separation. No paid validation or private jobs are needed.

New campaigns can opt into the [independent local authority](CAMPAIGN_AUTHORITY.md) to prevent a campaign-only rollback from renewing consumed request allowance. Existing campaigns are not migrated automatically; cloud recovery remains gated.
