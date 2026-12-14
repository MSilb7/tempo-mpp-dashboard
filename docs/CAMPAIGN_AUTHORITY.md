# Independent local campaign budget authority

**Migration update:** explicit reviewed local memo-campaign migration is now provided by [the pipeline runbook](LOCAL_PIPELINE.md#reviewed-legacy-campaign-migration). Earlier statements below about migration being unimplemented describe the original slice. Consumed allowance remains immutable; SQLite/cloud migration is still unsupported.

Current local cross-stage coordination and consistent capture/restore: [Local pipeline ownership](LOCAL_PIPELINE.md). This extends the earlier local slice below; distributed authority and legacy migration remain outstanding.

The opt-in guarded runner keeps consumed request allowance outside the campaign checkpoint/backup directory. It is implemented for cooperating processes on a trusted local filesystem, using Node's atomic directory creation, fsynced files and rename. It does not provide a distributed lease, remote freshness proof, SQLMesh/catalog fencing or automatic recovery. The existing unguarded runner remains available for legacy campaigns; a guarded checkpoint cannot dispatch through it.

## Why a second store?

A campaign checkpoint describes what was acquired. Its local request ledger describes attempts, including failures. Restoring both from an older backup can omit requests made after that backup. An independent, current authority retains those consumed requests and refuses an old copy before dispatch. A single atomic high-water record is sufficient for this conservative check; it is not an append-only audit journal. The campaign's existing append-only request ledger remains intact.

The authority binds a UUID to normalized campaign configuration, synthetic/live mode and immutable lifetime caps. A writer obtains a non-expiring exclusive directory lock with a random owner ID, then increments the authority generation. Before each RPC it verifies ownership, fsyncs the increased authority counters, appends/fsyncs the campaign ledger and checks ownership again. Checkpoint and immutable snapshot/manifest writes also check ownership. Generation advances identify local sessions; they are not remotely validated fencing tokens.

```mermaid
flowchart LR
    Copy[Campaign checkpoint and ledger] --> Check{Exact counters and authority ID match?}
    Authority[Separate current authority store] --> Check
    Check -->|No| Stop[Stop before RPC; reviewed recovery required]
    Check -->|Yes, exclusive owner| Reserve[Fsync request reservation in authority]
    Reserve --> Ledger[Fsync campaign request ledger]
    Ledger --> Owner{Still owns authority?}
    Owner -->|No| Stop
    Owner -->|Yes| RPC[One bounded anonymous RPC]
    RPC --> Save[Ownership check before checkpoint or manifest write]
    Save --> Import[Existing receipt replay and SQLMesh audits]
```

SQLMesh rebuilds the analytical models after validated snapshot import. MotherDuck is the intended remote analytical database. Neither replaces this acquisition budget check, and neither is exercised remotely by this slice.

## Local use for a new, separately authorized campaign

Do not initialize a new authority for an exhausted or restored live campaign. Initialization only creates a fresh authority; it cannot migrate existing consumed allowance. Current campaigns with any prior run require an explicitly designed/reviewed migration, which is not implemented. Keep configuration, stores and diagnostic output in ignored `.local/`.

```sh
# Uses an already reviewed config; initialization makes no source request.
node scripts/guarded-campaign.mjs init .local/new-campaign-config.json .local/continuity/new-campaign
# Explicitly dispatches one bounded batch; repeat only within approved scope.
node scripts/guarded-campaign.mjs run .local/new-campaign-config.json .local/continuity/new-campaign .local/campaigns/new-campaign --new-batch --search-scope broad
# Existing read-only status works without a dispatch permit.
node scripts/memo-campaign.mjs status .local/new-campaign-config.json .local/campaigns/new-campaign
```

Authority and campaign directories must be disjoint: neither can contain the other. Initialize refuses an existing destination, even if empty. Missing, malformed, scope-mismatched or replaced authority blocks dispatch. A completed campaign recheck consumes no RPCs. A run failure may consume requests; allowances are never refunded automatically. All calls, including chain/finality checks, count toward the lifetime RPC cap.

## Recovery behavior and limits

- **Old campaign copy:** if the separate authority has newer counters, stop. No reconciliation, budget extension or automatic reset is offered.
- **Crash between authority reservation and local ledger write:** the authority is ahead. Stop conservatively even if the request may never have left the process. Manual review must preserve the upper bound; do not decrement counters to make the check pass.
- **Crash after local ledger write:** attempts remain charged. A surviving lock still blocks every replacement writer. This implementation never infers a dead process from elapsed time or PID reuse and never automatically takes over.
- **Lost/replaced owner or changed authority:** no subsequent dispatch or guarded artifact write is permitted. A successor's lock is left intact. An already-dispatched RPC cannot be cancelled retroactively.
- **Lost/rolled-back authority:** stop operations. Do not restore it alongside an old campaign and assume matching counters prove freshness. If both stores roll back together, this local implementation cannot detect it. A machine-wide backup is not an independent authority.
- **Last-good serving:** existing immutable manifests remain available; a failed guarded run cannot advance its checkpoint to a new serving manifest. Authority metadata does not enter the public data contract.

The trusted-local-filesystem/cooperating-writer boundary is deliberate. This is not protection against an operator editing both records, adversarial filesystem races, network filesystem semantics or bypassing the runner with a different program. There is no stale-lock cleanup command. Prove all relevant writers stopped and retain the records for reviewed incident handling before any manual intervention. SQLMesh writes, catalog updates and public deployment use their existing boundaries; this lock does not span them.

## Validation and remaining production gates

`node --test test/campaign-authority.test.mjs` uses invented RPC fixtures only. It covers durable-before-dispatch counters, old-backup rejection, concurrent writers, ownership loss, ambiguous reservations, charged failed calls, scope/path checks, unchanged completed replay and refusal to migrate legacy work silently. `analytics.tests.test_acquisition` exercises guarded receipts through SQLMesh and repeated audited publication; CI also runs it in the network-disabled container.

[C-REC1](compounding/2026-12-09-1630.md) stays OPEN. Next: select a latest-generation remote authority and ownership protocol; design consistent external-store capture/restore and conservative reconciliation; cover catalog freshness, legacy SQLite bindings and ownership loss across SQLMesh/publication. The [read-only assessment](RECOVERY.md#read-only-acquisition-recovery-assessment) still always returns `resumeAllowed: false`. No remote storage, paid service, schedule or new live acquisition is activated by this implementation.
