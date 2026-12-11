# Public service catalog and refresh

The resolver in `analytics/catalog.py` interprets MPP **server** fingerprints using a pinned public catalog. It does not require Mercator job access and never reads payment credentials or provider outputs. The source is fixed to [the public MPP service directory](https://mpp.dev/api/services); acquisition is one anonymous GET with redirects disabled, a 20-second timeout, an 8 MiB response budget and a 5,000-service normalization budget. HTTP errors, including redirects and 401/402/429, stop without authentication, payment or retry. The former `mpp.sh` endpoint returned HTTP 308 to `mpp.dev` on 2026-12-09; the fixed canonical source was updated explicitly instead of enabling redirect following. CLI failures produce a concise nonzero error without a traceback. The replacement endpoint was verified with one anonymous, nonredirecting request on 2026-12-09: HTTP 200, 141 normalized services, zero missing realms. This check staged a candidate in ignored local storage; it did not approve or publish a catalog.

## Attribution contract

- Hash the exact declared realm string with Keccak-256, taking its first ten bytes. Do not substitute SHA3-256 or normalize the realm. Schema v2 also retains the separately declared HTTPS `serviceUrl` and fingerprints its canonical DNS hostname, with explicit `serviceUrl.hostname` basis. Never derive aliases from route names or recipient addresses; duplicate matches for the same service ID count once. Legacy v1 snapshots preserve their original realm-only normalization and digest.
- One matching declared service identity with active status resolves to that catalog service. `resolved` means a catalog match, not authenticated merchant identity or proof of successful delivery.
- Multiple declared identities under a fingerprint produce `shared_gateway`. An inactive entry still participates in ambiguity when another entry is active; it must not silently turn a shared gateway into a specific downstream project. If no matching identity is active, the result is `unknown`.
- Entries missing both realm and hostname identities are retained in the snapshot's `unmappedServices`; malformed identifiers, names, realms, duplicate service IDs or an empty catalog fail validation. Only `active` entries can resolve: beta, maintenance, absent or future statuses remain unknown until policy changes are explicitly reviewed.
- Missing/unmatched memo fingerprints stay `unknown`. Current catalog interpretation does not establish historical identity validity, a Mercator workflow relationship, tool-call count or originating interface. Client fingerprints are not resolved by this service resolver.

Snapshot labels come from normalized public `id`, `name`, `realm` and `status` fields, with v2 retaining published `serviceUrl` and derived `hostnameIdentity` provenance. Provider inputs, endpoint schemas, descriptions, recipients and private assertions are not part of the resolver output. Shared gateway labels show their common realm/hostname identity; unmatched fingerprints are never exposed as invented project names.

## Refresh, inspect and approve

Install the pinned analytics environment, including PyCryptodome for Keccak, as in [Start here](START_HERE.md). Keep the store under ignored `.local/`:

```sh
.local/venv/bin/python -m analytics.catalog --home .local/catalog refresh
.local/venv/bin/python -m analytics.catalog --home .local/catalog status
```

Refresh writes immutable `raw/<source-sha>.json` and `snapshots/<snapshot-sha>.json` artifacts, then atomically stages `candidate.json`. The snapshot binds its public source digest, observation timestamp, normalized identities and schema version. `last-refresh.json` reports additions, removals, changed fields and mapping-status transitions against the approved version. A `shared_gateway` → `resolved` transition deserves explicit review because its removal could otherwise relabel historical payments as a specific project.

Refresh **never** changes `approved.json`. Review the candidate and its diff, then use the exact values returned by refresh:

```sh
.local/venv/bin/python -m analytics.catalog --home .local/catalog \
  approve CANDIDATE_SHA --expected-current none
# On later approvals, replace "none" with the currently approved snapshot SHA.
```

Approval uses a writer lock and a compare-and-swap check against both the approved version and the candidate's review baseline. A changed candidate or approved version requires a fresh review. Retrying an already completed promotion is safe. Moving observation time backwards is rejected. Existing snapshots and their source documents are never overwritten, so prior releases remain reproducible.

Failed fetch/parse/validation leaves the prior approved and candidate pointers unchanged and writes a sanitized failure status. A failed refresh is not an empty catalog and must not be interpreted as removal of every service. It also does not renew the prior observation timestamp.

`load_catalog()` verifies snapshot and raw-source digests, repeats normalization, and rejects future-dated or older-than-seven-day observations before export. Export must pin the returned snapshot SHA and observation time. A static site may subsequently outlive that freshness budget; the UI must show catalog staleness separately from payment-data acquisition freshness. Catalog refresh is not chain ingestion, model backfill, publication or deployment.

## Keeping it current

Run the bounded refresh daily as part of the existing daily quality loop, and before any service-attributed release. The portable commands above are the integration point; this module does not install a scheduler or contact Mercator. A daily runner should:

1. Run `refresh` once and retain the report locally. On failure, report the source failure and keep the prior approved version; do not retry indefinitely.
2. Inspect additions/removals/changes and ambiguous-to-unique transitions. An unchanged semantic mapping may be approved after integrity/freshness checks with the same explicit compare-and-swap command. Material mapping changes require normal review before approval.
3. Use the approved snapshot to rebuild and validate the public service projection. Preserve unknown/shared-gateway groups and total conservation. A new catalog observation may change interpretations of old payments; publish that only through the ordinary tested release process.

This command workflow is implemented; any host automation or scheduler integration must be verified separately. No paid API or unrestricted automatic publication is enabled by catalog freshness maintenance.

## Offline validation

```sh
.local/venv/bin/python -m unittest analytics.tests.test_catalog -v
```

Synthetic tests exercise the independently known MPP Keccak tag, exact string hashing, unique/shared/unknown resolution, inactive identities, malformed/missing data, differential refresh, explicit promotion and lost-response retry, stale/future observations, immutable source/snapshot tampering, compare-and-swap races and HTTP errors without payment. Tests inject invented source bytes; no live catalog or payment records are committed as fixtures.

## Public release and restatement

After approval, export an existing audited warehouse without any network or private-label joins:

```sh
.local/venv/bin/python -m analytics.public_site --home .local/live-analytics \
  --catalog-home .local/catalog --output .local/public-releases/catalog-candidate \
  --allow-live-public-aggregates
```

The v2 projection contains public service names/statuses and aggregate groups, never transaction/address lists, raw memo fingerprints, prompts or private job references. Rebuilding with a newly reviewed catalog restates historical groups while preserving per-token volume, movement and distinct totals. The old catalog and release remain immutable. The deployment guard independently validates partitions, distinct-count bounds, calendar series and freshness against both export time and current time. A stale release must be rebuilt/reviewed before redeployment; do not renew its timestamp manually.

The existing daily quality automation is the intended runner, not a new cloud service. Preserve its schedule and other safety boundaries. Use a persistent runner-owned checkout with its ignored catalog store; if unavailable or dirty from other work, record a blocked refresh. A local scheduled refresh does not make the hosted static dashboard a live feed. First scheduled execution and any hosted refreshed release require separate verification.

Host configuration verified on 2026-12-09: the existing daily 06:00 New York quality automation was updated and read back ACTIVE, preserving its schedule and target chat. Its narrow catalog step uses a persistent owned ignored store, permits one anonymous refresh, stages changed mappings for review, and performs no chain acquisition or deployment. The first actual scheduled execution is recorded in the [2026-12-09 receipt](quality/2026-12-09-1109.md): one successful bounded refresh, 141 unchanged services, integrity/freshness validation and explicit compare-and-swap approval. The interactive refresh above remains distinct from that scheduler evidence. No payment refresh or hosted release occurred.

## SQLMesh restatement

The [tool attribution SOP](TOOL_ATTRIBUTION.md) owns applying approved catalogs to pinned public payment facts and daily metrics. Applying a changed catalog/registry explicitly restates history and produces an immutable audited publication. Routine ingestion resolves new fingerprints against the pinned catalog. Catalog refresh alone does not update models or the site. Public release requires independent exporter/mart reconciliation, honest coverage and retained model-inferred/historically-unverified labels.
