# Quality run receipts

Follow [the zero-discrepancies loop](../CONTINUOUS_QUALITY.md). Write one sanitized `YYYY-MM-DD-HHMM.md` receipt per actual run, using UTC in the filename and an explicit timestamp in the content. Keep command logs/reports in ignored `.local/quality/`; preserve earlier receipts. Include receipts in the maintenance draft PR, including a report-only PR when needed. Do not make a commit solely to renew evidence without actually running checks.

Before a new run, inspect both main and open maintenance PRs for the latest receipt; an unmerged receipt still records performed work. Label its candidate revision and review state explicitly. If GitHub is unavailable, preserve the receipt in the owned local worktree, report that publication is blocked, and retry through review later; do not discard failed-run evidence or treat it as published.

Required receipt fields:

- Run time, scheduler/manual source, base/main SHA and candidate SHA (or explicitly uncommitted changes); inspected scope and environment.
- Before/after unresolved counts and queue keys: newly found, reopened, repaired awaiting review, resolved on main, blocked. Count blocked items as unresolved.
- Each check's command or exact CI URL/revision, result and evidence location. Distinguish passed, failed, skipped and unavailable. Include remote coordination, offline gates, container and applicable rendered checks.
- Rotation scenario, independent expected versus observed result, limitations and next untested case. While C-REC1 is open, also record the recovery-priority fault composition, tested versus missing guarantees and its next untested case; cite full-gate results rather than rerunning identical suites.
- Schedule/prompt health when inspected, latest actual execution and any missed/blocked run. Distinguish saved configuration readback from execution of newly updated instructions.
- PR/commit links, owner and next action for every remaining issue. Never mark a local fix as shipped.
- Closure assessment: zero justified or not, why, and evidence freshness. Record the prior receipt gap rather than silently filling missing run dates.

Never include acquired identifiers, wallet associations, private prompts/outputs, receipts, credentials or source URLs with authentication. Use synthetic reproductions and public GitHub links. The scheduler's actual enabled state and run history live in the client, not in Git; verify them separately when troubleshooting. Code, CI, browser checks and these reviewer attestations provide different evidence; a receipt is not independent proof of its own assertions.
