# Production Usage operations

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
