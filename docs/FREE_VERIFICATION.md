# Free hourly verification

[Scheduled history and publication](PRODUCTION_USAGE.md#recurring-operations) extend the first-hour procedure. The supplement is a verification journal. Central raw tables ingest its verified evidence and all discovery candidates before SQLMesh classification.

See the [worked restart and offline receipt reconciliation](BROAD_REPLAY.md) before extending the historical pilot or preparing a public window.

Hourly acquisition still owns discovery, its initial receipt prefix and its original immutable budgets. A separate private worker reads validated hourly campaign manifests from the live root and pilot root. It spends only a supplementary rolling allowance on missing receipts. The single endpoint is anonymous HTTPS at `rpc.tempo.xyz`. No wallet, redirects, credentials, paid fallback or new discovery in this worker.

## Operate one store

Use Node 22+ from the project. Paths below represent ignored private directories. On the operator Mac inspect the ProgramArguments in the user LaunchAgent `com.tempo-mpp.free-verification` for the installed module, store and both input roots. Use that existing store. Preserve its worktree and both discovery worktrees. A frozen module copy under `.local/worker-v1` isolates the scheduled process from branch edits. Revalidate and compare it to source before upgrading.

```sh
# Only once for a new installation with no prior allowance or work
node scripts/verify-free.mjs init "$store" "$hourly" "$pilot"
# Offline full evidence replay and status refresh
node scripts/verify-free.mjs audit "$store" "$hourly" "$pilot"
# Live free requests. An optional VERIFY_LIMIT lowers the per-invocation ceiling.
node scripts/verify-free.mjs run "$store" "$hourly" "$pilot"
```

To include already discovered historical candidates, place a private `retained.json` array in the store. Each entry pins a campaign directory (`dir`) and manifest digest (`sha256`). An optional `reuse` object with the same fields replays a previously verified subset against that campaign's pending log evidence. Keep this file with the index. Select one authoritative copy per range and audit before dispatch. Conflicting hashes or duplicate sources halt the run. The `retained` status array reports one row per original campaign, possibly spanning multiple days. Each batch stays within one segment and checks its own bounds. Historical verification does not query new log ranges.

Run every five minutes on an awake, logged-in host. Each pass prioritizes newest UTC intervals. Within an hour it processes unattempted hashes before due single retries. Each set of up to 25 reserves 5 + 3 × N logical calls and N attempts before network I/O. This covers chain ID, finality and recheck, both campaign bounds, receipts and two header reads per distinct height. Shared blocks reduce actual calls. Failed or interrupted operations stay charged. Stop dispatching after four minutes per invocation or at 40,000 receipt attempts or 140,000 reserved logical calls in a rolling hour. These limits apply to the supplement alone. Never restore spent capacity from an old copy or run parallel stores against the same queue.

## Adaptive rate control

The 2,000/hour pilot ceiling was an operator precaution. Keep the same ledger and all prior debits. One HTTP stream starts with a 200 ms delay before each batch and a 1,000-attempt invocation ceiling. After at least 250 verified receipts on a clean pass (or the entire cap if smaller), double that ceiling up to 4,000 and reduce delay by 25% down to 100 ms. No concurrency increase. The rolling ceiling is a safety bound, not a guaranteed rate. Check actual throughput in runner summaries.

HTTP 429, 408, server errors, provider throttling inside JSON-RPC and transport timeouts stop the current pass. Keep the affected receipts pending without spending their data-error retries. Halve the next pass limit down to 25, double the delay up to two seconds and wait five minutes, doubling on successive congestion up to one hour. Respect a longer Retry-After in seconds or HTTP date. Add up to 30 seconds of jitter. Each qualifying clean run removes one congestion strike. Scheduled wakes during cooldown issue no requests. Never override a cooldown with a second worker.

Check runner output, errors and status freshness. A missing or stale source, missing UTC interval or incomplete search window prevents a coverage claim. Compare newest discovery with the last expected closed hour independently. The job cannot infer a missing trailing hour from its inputs. A scheduled run at capacity should record zero new calls. A failed group waits five minutes and retries members individually. After three failed attempts a hash remains pending in quarantine. Inspect the evidence before any further attempt. HTTP 402 or changed acquisition anchors pause live work for operator review. Never pay a challenge. Review a stale lock only after confirming no active writer. Preserve the budget, index, snapshots and inputs together. If any are missing, stop and reconcile before recovery.

## Resume history

Require offline replay, complete windows, zero pending including quarantine, no source gaps or pauses and successful fresh broad verification within the following hour. Keep earlier targeted intervals on the broad rescan list. Start November 18–30 with a bounded broad hourly shard and use only spare free capacity. Use a distinct historical root and integrate disjoint hours with explicit coverage tracking. The live worker checks continuity within hourly inputs. The retained daily campaigns are separate. Check their date coverage independently. Avoid feeding a duplicate targeted and broad hour into the same queue.

Supplemental snapshots are private verification evidence. Source manifests, cursor summaries and SQLMesh still describe their original prefixes. A future warehouse import must replay both sets, deduplicate on chain and transaction, retain individual log identities, rerun audits and preserve prior versions before any publication. Replay costs grow with retained evidence. Monitor disk, time and memory as the archive grows.
