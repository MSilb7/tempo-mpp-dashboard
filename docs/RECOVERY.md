# Local warehouse recovery

This is the first executable step in [the cloud pipeline rollout](PIPELINE_ROLLOUT.md). It prepares a bounded recovery bundle for one **local DuckDB analytical home**. It does not upload to R2, migrate to MotherDuck or back up the entire ingestion system.

## What travels together

A valid local home contains the warehouse (including local SQLMesh state), immutable publication files and its last-good publication pointer. Snapshot-import homes also need their retained snapshots and acquisition manifests/dependencies. Restoring these together preserves the context needed to audit facts and retry pending label/model work.

The bundle uses an exact file allowlist and content hashes, not a recursive copy of arbitrary `.local/` content. Runtime credentials, caches and lock files do not belong in it. Unknown files and symlinks fail closed. The backend's local filesystem binding is regenerated for the new restore location; stored payment facts, assertions and SQLMesh state are retained.

These files can contain payment identities and private source assertions. A recovery bundle is **not a public dashboard export**. Keep it in ignored local storage now and a non-public, access-controlled storage location later. A manifest hash identifies reviewed bytes; it does not establish that an arbitrary database supplied by an untrusted party is safe to open.

## Synthetic walkthrough

Use the pinned environment from [Start here](START_HERE.md), a fresh synthetic home and `TEMPO_BACKEND=duckdb`. Never initialize demo data into a live warehouse.

```sh
.local/venv/bin/python -m analytics.cli --home .local/recovery-demo init-demo
.local/venv/bin/python -m analytics.recovery backup \
  --home .local/recovery-demo --bundle .local/recovery-bundle
# Save the manifestSha256 returned by backup as REVIEWED_SHA below.
.local/venv/bin/python -m analytics.recovery verify \
  --bundle .local/recovery-bundle --manifest-sha REVIEWED_SHA
.local/venv/bin/python -m analytics.recovery restore \
  --bundle .local/recovery-bundle --home .local/recovery-restored \
  --manifest-sha REVIEWED_SHA
.local/venv/bin/python -m analytics.cli --home .local/recovery-restored resume
```

Backup holds the same local writer lock as model/import operations, checkpoints and closes DuckDB, copies bounded allowlisted files into staging, then validates the complete bundle before exposing its destination. The initial bounds are 2 GiB of file data and 20,000 files. Restore requires the exact manifest hash and a fresh destination; it rejects overwrites and does not merge directories. Incomplete staging is not exposed as a completed destination. Verify/restore perform no remote database connection.

A serving publication can legitimately be older than pending label/model changes. Recovery therefore preserves the last-good pointer and pending state rather than silently rebuilding during restore. The normal resume/audit path decides when a replacement publication is valid.

After restoring, exercise `resume`, independent publication audits and relevant metric comparisons before switching any operational runner. The synthetic tests demonstrate pending historical-label restatement, new labels after relocation, preservation of evidence/publication bytes, campaign dependency recovery and repeat imports without changed metrics. The bundle verification itself is structural/integrity validation; it is not a replacement for all metric audits.

## Explicit limits

- Local DuckDB only. Remote MotherDuck and PostgreSQL state require separate export/snapshot/restore acceptance; copying a local home cannot back up their databases.
- External campaign checkpoints, consumed request ledgers, scope configs and catalog stores are outside the analytical home. They must be preserved and restored separately before restarting acquisition. Never create a new campaign store to reset consumed limits after a restore.
- The lock coordinates cooperating local writers. It is not a distributed lease, and direct writes that bypass the application lock are outside this contract.
- These commands do not perform remote storage operations. The separate [object transport](OBJECT_STORAGE.md) uploads/downloads this exact bundle contract; real R2 acceptance, retention policy and unattended scheduling remain outstanding.
- Use a trusted local filesystem, the matching repository revision, pinned software and a trusted manifest. Bundles record DuckDB/SQLMesh producer versions and verification rejects a different installed version; cross-version migration is separate reviewed work. Hash validation detects corruption against that manifest, not malicious intent or arbitrary filesystem adversaries.

## Validation

```sh
.local/venv/bin/python -m unittest analytics.tests.test_recovery -v
```

All fixtures are invented. Tests cover a restored SQLMesh restatement, campaign replay, corruption, disallowed files, symlinks, remote rejection, byte budgets, refusal to overwrite and injected copy interruptions. Full offline and container suites include this test module through discovery. Keep test logs and all bundles out of Git.
