# Review and merge policy

User-confirmed 2026-12-08: carry straightforward PRs through review, fixes, validation and merge without requiring a separate “please review and merge” prompt. This standing permission applies to interactive work and bounded SAFE-FIX PRs from the daily quality loop. It supersedes the earlier blanket prohibition on agent merges. It does not enable a GitHub workflow that blindly merges on green checks.

## Eligible work

Small, well-understood, reversible changes within an agreed scope: documentation corrections, synthetic test coverage, clear bug fixes that preserve established metric semantics, and routine UI refinements within the accepted design. A larger or uncertain change is not eligible merely because its author calls it obvious. Preserve explicit user requests to keep a PR draft or stop before merge.

Before merging:

1. Review the complete diff in a separate pass from implementation, including unintended changes, data/credential exposure, relevant edge cases and existing review comments. Fix findings and add meaningful regressions for behavioral defects. Do not weaken tests or redefine expected results to make CI pass.
2. Confirm the change meets the accepted product/design and measurement contracts. Preserve concurrent work and dependencies; merge prerequisites first. Keep live evidence and credentials out of Git.
3. Validate the final candidate. Require successful `dashboard-browser`, `offline-validation` and `container-smoke`, including the network-disabled container eval, on the exact head revision. Missing, stale, skipped or inaccessible checks are not passes. If the base changes materially, integrate it and revalidate.
4. Verify no unresolved blocking review finding, conflicting ownership or platform merge requirement remains. Create PRs as drafts initially; once review and checks pass, mark ready and merge through the PR using an expected head SHA. Respect branch protection; never push directly to main to bypass review.
5. Verify the merged result, close the corresponding queue finding only after it lands, and record a concise outcome and validation evidence. Notify the user after completion or when a material blocker/decision needs attention.

## Boundaries

New accounting semantics, changes to attribution/confidence/valuation rules, broader public data exposure, migrations with material risk, paid services and destructive operations need explicit task scope or a user decision. Do not infer such authorization from this standing merge preference. If the user already explicitly authorized the action and its scope is clear, proceed without asking again. A source merge does not by itself authorize deployment, live acquisition, new spending, or publication of private data.

For the daily loop, retain its maximum of three ready, low-effort, unclaimed SAFE-FIX items and all synthetic/privacy constraints. PROPOSE items and unresolved design or semantic choices remain review/decision work. Follow [continuous quality](CONTINUOUS_QUALITY.md) and preserve meaningful unknowns and incomplete coverage.
