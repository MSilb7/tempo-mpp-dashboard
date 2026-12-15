# Production Usage operations

**December 15 cloud cutover.** [Hourly Worker operations](EDGE_USAGE.md) supersedes the earlier device schedules. Local discovery, verification, history, refresh and publication remain paused. Keep free RPC, all-native discovery and the SQLMesh parity gate. The private schedule and public promotion have separate acceptance checks. Inspect control.json and the actual hosted UTC range for current status.

## Boundaries

The collection and SQLMesh jobs use a persistent local DuckDB database and a single logged-in Mac. Cloudflare serves only the guarded static assets. No credentials, private candidate tables, assertions, payer identities or raw responses belong in a bundle. Never enable a second discovery or verification writer over the same scope. See [the free worker](FREE_VERIFICATION.md) and [initial restart](BROAD_REPLAY.md). The earlier 108-receipt observation describes the individual coordinator warehouses. The central warehouse supersedes those prefixes for production reporting.

## Rebuild and reconcile

Run in the checkout with the pinned Python 3.13 environment, Node 22+ and the pinned Playwright dependencies. Production inputs live in ignored directories. Local configuration contains absolute paths. Use one dedicated analytics home per source mode.

```json
{
  "home": "/checkout/.local/production",
  "synthetic": false,
  "catalog": "/checkout/.local/production-catalog",
  "cutover": "2026-12-14T20:00:00+00:00",
  "groups": [
    {"store": "/checkout/.local/free-verification", "roots": ["/private/hourly", "/private/pilot"]},
    {"store": "/checkout/.local/broad-history-nov18-30/supplement", "roots": ["/checkout/.local/broad-history-nov18-30"]}
  ]
}
```

```sh
export TEMPO_BACKEND=duckdb
python -m analytics.production .local/production.json --stage
digest=$(node -p 'require("./.local/production/candidate.json").digest')
bundle=".local/production/releases/$digest.bundle"
node deploy/check-production.mjs "$bundle"
node browser/verify-release.mjs "$bundle"
```

Omit `--stage` to load and model raw observations without creating a release. The importer inventories validated coordinator manifests, pinned historical manifests and the worker indexes. Each manifest revision incorporates its active snapshot references. New or extended sources replay offline into a transaction. Removing a source, changing a previously verified snapshot or overlapping broad transaction identities fails. Untouched sources remain in the warehouse. The historical reuse snapshot must validate against its destination logs.

Inspect `tempo.usage_coverage` grouped by scope, interval and manifest. Compare distinct transaction counts across scopes separately. SQLMesh builds `tempo.usage_movements` including every exclusion reason and `tempo.public_payment_facts` including unknown mappings. The recent aggregate selects the contiguous broad hours since cutover, with a rolling seven-day upper bound. One hour of November evidence and a separate pilot are out of the current serving window. Closed intervals are half-open UTC. Reject missing hours, missing blocks or incomplete verification, check each included movement independently and rebuild distinct metrics at the requested grain. Days missing hours are provisional. Historical and recent observations must never be added across overlapping scopes.

## Restatement and rollback

Refresh the public catalog in its dedicated directory with `python -m analytics.catalog --home .local/production-catalog refresh`. Inspect its identity changes, shared gateways and unknown transitions. Promote only a reviewed candidate with `approve CANDIDATE --expected-current CURRENT` instead of `refresh`. Token and client mappings come from the reviewed registries. New tokens retain counts and exact atomic units. USD requires a reviewed peg or credit-face-value rule. Run the same build again to fully restate SQLMesh mappings without reacquiring receipts. Compare movements, value coverage, unknown shares and per-label totals against prior immutable bundles. Source observation time remains distinct from export time.

A candidate is private until the [deployment checks](PUBLIC_DEPLOYMENT.md#post-merge-release-checklist) pass. The offline guard enforces the aggregate-only v6 schema and a two-hour age ceiling. The last successful pointer and all earlier releases remain available for comparison. Check the actual hosted version and preserve the previous bundle before promoting. Run `node browser/verify-release.mjs "$bundle" --hosted` after promotion. Halt on drift or failure and restore the prior verified asset version if a defective upload became active. Never reset the warehouse, cursor or verifier ledger to recover a failed export.

## Recurring operations

The active configuration adds `"only":"2026-11-18T00-campaign"` to the second group, a `completedRanges` array with one object pointing its `root` to the private December 14 gap directory and the following top-level fields. Use absolute paths on the runner.

```json
{
  "cutover": "2026-12-14T17:00:00+00:00",
  "history": {
    "root": "/checkout/.local/broad-history-nov18-30",
    "pilot": "2026-11-18T00-campaign",
    "first": "2026-11-18T00:00:00+00:00",
    "stop": "2026-12-14T17:00:00+00:00"
  }
}
```

1. Keep the original hourly discovery at minute 12 and free verifier every five minutes. The frozen coordinator's 12 receipts are an initial sample. The central importer replays every indexed supplement and keeps unverified discoveries as pending. Verify complete UTC block boundaries again at export.
2. From a clean reviewed checkout with private inputs and the original pilot prepared, run `python scripts/usage-agents.py install` once in the pinned environment. It creates private source hashes and two per-user definitions. Validate each plist with `plutil -lint` and load with `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.tempo-mpp.NAME.plist` for NAME equal to production-refresh and broad-history. Inspect `launchctl print gui/$(id -u)/com.tempo-mpp.NAME` plus .local/production/NAME.log and NAME.err. Stop each with `launchctl bootout gui/$(id -u)/com.tempo-mpp.NAME`. Archive the prior definitions and runtime.json before intentional replacement. Never clear the ledger or cursor. The Mac must be awake and logged in.
3. Every five minutes history can advance one shard in minutes 16–53 UTC if the latest hour and all retained inputs are verified, the previous shard has cleared, and the shared budget, pace, lock and disk checks allow it. Stop at the pilot hour in December. Inspect hold.json, status.json, budget.json, pace.json and cursor.sqlite before resuming an interrupted campaign. Preserve debits. Resolve ambiguous discovery manually against the same coordinator before clearing a hold. The initial 12 and bounds remain separately capped. Supplemental history shares the free verifier's lock, pause, pacing and rolling allowance. It replays compatible daily targeted evidence before fetching outstanding receipts.
4. Production refresh checks revisions every five minutes, rebuilds on change, and promotes accepted.json locally only after complete fresh coverage and offline plus browser checks. A raw load can succeed when staging fails. Check refresh.json age, catalog status, review.json and the immutable reports keyed by digest. Compare groups by token, client, server, status and USD basis. Only attribute differences solely to policy when samePopulation is true. Unvalued and versionReview require investigation. No automatic valuation or new decoder approval. Catalog re-observation after four days can renew identical entries. Changed entries require review. The export expires after seven days without a valid catalog.
5. The public view covers up to seven consecutive days, uses hourly or coarser series beyond 24 hours, and shortens the window in day steps only for explicit byte or row limits. If even 24 hours cannot fit, stop. Retain every raw hour and immutable release. Serving history beyond this window requires separate pagination. Neither the history cursor nor a successful local build changes the hosted version.

## Hourly hosted promotion

Use the Cloudflare connector in the release checkout. No secrets go on disk. Compare the reviewed checkout tree with fetched origin/main, check the pin, CI and open findings. Read only the private accepted.json and hosted.json pointers under .local/production. Require ready refresh within 15 minutes, no pause, the latest closed UTC hour, a nondecreasing end and an intact previous bundle. Skip unchanged digests. Compare previous hosted bytes with the previous bundle using the hosted browser check. For same-end changes require a reviewed mapping or range change. Use the exact accepted digest and never a mutable candidate path.

Run the following in the connector-capable agent, with workdir, account, version, digest and action set from verified context. Resolve the account with the Cloudflare account listing. Version is the pinned hosted predecessor. Use check first and require ready plus matching digest. Use promote once only after acceptance. Never print generated code or bundle bytes.

```js
const cmd = 'node deploy/connector.mjs .local/production/releases/'+digest+'.bundle '+account+' '+version+' '+action
const command = await tools.exec_command({cmd,workdir,max_output_tokens:3000000})
if (command.exit_code !== 0) throw Error('Guard failed')
const result = await tools.mcp__codex_apps__cloudflare_execute({account_id:account,code:command.output})
```

Read the latest deployment with the connector at GET /accounts/{account}/workers/scripts/tempo-mpp-observatory/deployments. Require one new 100% version and run `node browser/verify-release.mjs .local/production/releases/DIGEST.bundle --hosted`. Only then archive hosted.json by digest and atomically replace it with the accepted fields plus version, deployment, revision and verifiedAt UTC. Leave old bundles intact. If the response is ambiguous inspect deployment and byte identity before retrying. On incorrect hosted bytes stop promotion, check that the new version is still the sole active version and restore the pinned previous version at 100% through the deployments API. Verify the original bundle again. Never overwrite a concurrent deployment. Escalate drift, stale data, review holds or validation failures.
