# Verified object storage for warehouse recovery

This is the next slice of [pipeline rollout](PIPELINE_ROLLOUT.md): transport an already validated local warehouse recovery bundle to a non-public R2 bucket, and fetch it back into a fresh local directory. The adapter is exercised with synthetic object responses; **no R2 bucket, credentials or real upload has been accepted yet**. This is not an operational cloud backup or a production schedule.

## How this fits together

DuckDB holds the analytical facts and SQLMesh's local state. A recovery bundle captures that home under the existing writer lock. R2 stores the resulting immutable bytes by object key; it does not execute SQL or become a shared DuckDB filesystem. SQLMesh resumes model work only after download, integrity verification and local restore succeed.

The trusted recovery manifest SHA-256 is the starting point. Store it separately from the bucket in the operational backup receipt. A content hash detects corruption relative to trusted bytes; it does not authenticate an untrusted database or make a public download safe to execute. Recovery artifacts may contain private assertions and payment identifiers and must remain non-public, separate from the aggregate site export.

```mermaid
sequenceDiagram
    participant W as Local warehouse
    participant B as Validated recovery bundle
    participant T as Object transport
    participant O as Object store
    participant R as Fresh local restore
    W->>B: Locked snapshot and manifest
    B->>T: Explicit manifest hash and request budget
    loop Each data object
        T->>O: Read existing object or upload missing bytes
        O-->>T: Full object readback
        T->>T: Check actual length and SHA-256
    end
    T->>O: Publish manifest after all data verifies
    O-->>T: Manifest readback
    T-->>B: Verified completion receipt
    R->>O: Fetch pinned manifest and data
    R->>R: Validate staging before exposing bundle
    R->>W: Separate fresh-path recovery restore and audited resume
```

Failures retain uploaded content-addressed objects for an explicit rerun. They do not advance a mutable “latest backup” pointer. A successful upload does not prove indefinite availability; download checks every object again. No list, delete, retention cleanup or public-serving operation is part of this adapter.

## Plan before network execution

First create a synthetic bundle using [the recovery walkthrough](RECOVERY.md), then inspect the offline transfer plan:

```sh
.local/venv/bin/python -m analytics.object_backups plan \
  --bundle .local/recovery-bundle --manifest-sha REVIEWED_SHA
```

Planning requires no credentials or SDK connection. The plan describes bytes, objects and conservative request bounds. Each explicit invocation has a request budget; a new invocation has a new budget. These limits are not an account-wide spending cap or a durable acquisition ledger. Do not wrap the command in unlimited scheduler retries.

## Account and runtime acceptance — pending

Before an actual upload:

1. Verify the account's included and remaining storage/operation allowances and stop behavior. The earlier subscription read lacked billing permission; no free-allowance assertion is established.
2. Select a dedicated non-public bucket and verify its public-access settings. This CLI does not create buckets, manage access or inspect billing. Keep public serving exports elsewhere.
3. Supply a bucket-scoped credential through runtime secret injection. Use `TEMPO_R2_ACCESS_KEY_ID` and `TEMPO_R2_SECRET_ACCESS_KEY`; never put values in arguments, Git, build layers, receipts or chat. No ambient AWS credentials are used as a fallback.
4. Install the separately pinned R2 dependencies or use the portable image. SDK installation is not account setup or authorization to execute remote calls.
5. Review the exact plan, account, bucket, manifest hash and finite request limit before explicitly enabling remote execution. Run one tiny synthetic upload/download/restore first, reconcile publication bytes and test a failed operation. Only then consider real recovery bundles under their access policy.

The executable interfaces, after those gates are met, are:

```sh
.local/venv/bin/python -m pip install -r analytics/requirements-r2.txt
# ACCOUNT_ID / BUCKET / REQUEST_LIMIT are reviewed non-secret configuration.
# Dedicated TEMPO_R2_* credentials must already be injected at runtime.
.local/venv/bin/python -m analytics.object_backups upload \
  --bundle .local/recovery-bundle --manifest-sha REVIEWED_SHA \
  --account-id ACCOUNT_ID --bucket BUCKET --max-requests REQUEST_LIMIT --allow-remote
.local/venv/bin/python -m analytics.object_backups download \
  --bundle .local/recovery-downloaded --manifest-sha REVIEWED_SHA \
  --account-id ACCOUNT_ID --bucket BUCKET --max-requests REQUEST_LIMIT --allow-remote
.local/venv/bin/python -m analytics.recovery restore \
  --bundle .local/recovery-downloaded --home .local/recovery-restored \
  --manifest-sha REVIEWED_SHA
.local/venv/bin/python -m analytics.cli --home .local/recovery-restored resume
```

These examples document the future acceptance path; they were not run against R2. Capture the successful JSON result in ignored operational storage alongside the exact trusted manifest SHA and reviewed non-secret target configuration. Failure is not a completed receipt. Request limits count attempted SDK operations, including missing-object lookups; automatic retries and redirected sends are blocked. Explicit reruns still require their own reviewed budget.

The adapter uses the fixed Cloudflare account endpoint and `auto` region, following [Cloudflare's boto3 example](https://developers.cloudflare.com/r2/examples/aws/boto3/). R2's [S3 compatibility table](https://developers.cloudflare.com/r2/api/s3/api/) is the reference for supported operations; no S3 ETag is assumed to be a SHA-256 digest. Official documentation checked 2026-12-09; runtime compatibility still requires the bounded acceptance above.

## Recovery scope and remaining work

This transport preserves the existing warehouse bundle contract. External campaign scopes, request ledgers, discovery checkpoints and catalog stores remain separate; losing them can lose consumed-budget accounting even if the warehouse restores perfectly. Do not restart acquisition from a new empty store after recovery. A coordinated backup/restore of those artifacts is the next persistence milestone. Even a consistent old capture can omit later spent requests: [C-REC1](compounding/2026-12-09-1630.md) requires latest-budget continuity proof before acquisition resumes.

MotherDuck facts and production PostgreSQL SQLMesh state require their own verified recovery paths. This local DuckDB bundle does not back them up. A distributed writer lease, hard-interruption acceptance, retention policy, monitoring, account limits and cloud scheduling also remain outstanding. The [pipeline map](ARCHITECTURE.md) keeps these proposals separate from implemented offline code.
