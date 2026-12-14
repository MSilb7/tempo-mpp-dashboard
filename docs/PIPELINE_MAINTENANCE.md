# Keeping the pipeline map accurate

## Daily review and automated checks

```mermaid
flowchart LR
  A[Schema or model edit] --> B[Render in disposable stores]
  B --> C{Matches committed schema?}
  C -->|No| D[Regenerate and inspect diff]
  D --> B
  C -->|Yes| E[CI schema gate passes]
  F[Daily quality review] --> G[Compare implementation and release evidence with maps]
  G --> H[Draft bounded corrections or log unresolved decisions]
  H --> A
```

The [daily review](CONTINUOUS_QUALITY.md) and PR validation share this checklist. On drift, use the existing bounded fix and review process. Do not edit production data or regenerate from a live database.

1. From the last reviewed revision through current main, check acquisition, history, request budgets, selectors, registry/catalog, models, exporter and deployment records. If the baseline is unavailable, record the gap and inspect the current paths directly.
2. Run the schema check. For drift, run `--write` and inspect the diff in isolation. Include safe corrections in the reviewed PR. New stores need an empty initializer, registration, a regression test and a dictionary grain. Preserve explicit review for changed meaning.
3. Trace one example through [the Usage map](ARCHITECTURE.md), including an exclusion or unknown. Check requested, discovered, verified and released denominators separately. Compare the documented public scope with the last verified release receipt. Keep private progress and scheduled intent separate from served coverage.
4. Record revision, check result, maps reviewed, release evidence used and unresolved differences in the existing quality report. Missing evidence leaves runtime status unverified. The loop has no new network permissions.

The user requires a shared, maintained data-engineering schema and diagram. These are working references for teammates and agents, not one-time presentation artifacts. Keep them in the same PR as the change they describe.

## One entry point, complementary views

Start at [System diagrams](ARCHITECTURE.md). It links to:

- [Data dictionary](DATA_DICTIONARY.md): table grains, identities, logical relationships, storage ownership and artifact boundaries.
- [Generated schema and model lineage](DATA_SCHEMA.md): exact implemented columns/types/constraints, model kinds/grains and SQL dependencies derived from code using empty temporary databases.
- [Technical design](TECHNICAL_DESIGN.md): component responsibilities and detailed contract pointers.
- [Pipeline rollout](PIPELINE_ROLLOUT.md): proposed cloud components and acceptance milestones.
- [Current state](STATUS.md), [evidence](EVIDENCE.md) and [deployment record](PUBLIC_DEPLOYMENT.md): what actually ran or was deployed, and when.

Executable schema/model definitions own exact details. Generated docs must follow them. Reviewed diagrams explain boundaries and intent; they must not redefine the code or imply that a planned resource is deployed. Deployment claims require runtime acceptance evidence, not a merged source file or refreshed document date.

For each new scope or release, compare actual discovery filters against [the target population](PRD.md#usage-population-and-releases--december-14-2026). Check that an unknown–unknown payment survives, provisional days carry denominators, and a label-only restatement preserves per-token facts and retains the prior artifact. Track observed omissions separately from unknown labels.

## Required change workflow

The change author owns updates; the reviewer owns checking their accuracy. This applies equally to humans, agents and scheduled maintenance.

| When a PR changes… | Required review/update |
| --- | --- |
| Table initialization, columns, types, keys, SQL model output/kind/grain or dependencies | Regenerate DATA_SCHEMA; review its diff and update DATA_DICTIONARY when meaning/grain changes. |
| Acquisition sources, stages, checkpoints, storage locations, scheduling or writer ownership | Review ARCHITECTURE and affected runbooks; update implemented/planned status and failure/retry flows. |
| JSON artifacts, evidence levels, funding attribution, coverage or public export fields | Review dictionary artifact-contract pointers, trust/publication boundaries and relevant validator tests. Generated SQL docs do not cover JSON shape. |
| A cloud resource, connection or deployment | Record observed runtime evidence in STATUS/EVIDENCE or the deployment runbook; only then change the diagram's deployment status. |
| Recovery, backfill, source correction or publication behavior | Review the sequence/failure diagrams and run a synthetic interruption/retry or restatement case. |
| An implementation detail with no diagram/schema impact | State the reviewed areas and why no map update is needed in the PR. Do not churn timestamps or diagrams just to satisfy a checkbox. |

For schema changes, use the pinned Python environment:

```sh
.local/venv/bin/python -m analytics.schema_reference --write
.local/venv/bin/python -m analytics.schema_reference --check
```

Read the generated diff. A generator can faithfully describe a bad schema change; regeneration is not approval of new accounting semantics. Preserve canonical transfer identity, per-token exact amounts, reported/inferred evidence and unknown/coverage rules.

The PR template prompts this review. AGENTS.md makes it part of implementation. CI's `offline-validation` job runs `--check`; a schema or lineage difference fails until the generated artifact is deliberately updated. Synthetic tests exercise stale-output detection and flag literal CREATE TABLE names missing from the reference. Dynamic SQL and duplicate unqualified names across stores still need review. The daily quality loop repeats the check and reviews diagrams when relevant code or deployment evidence changed. Missing dependencies or a failed check is incomplete verification, not a pass.

## Scope of automated protection

The generator initializes project-owned warehouse/checkpoint structures with **no payment rows**, loads SQL model definitions and renders deterministic Markdown. It never opens an existing warehouse, reads credentials or calls RPC/MotherDuck. It does not replace migration acceptance on existing data, infer every Python-level dataflow, enumerate JSON payload fields, document SQLMesh's internal state schema, prove table cardinalities, or verify live cloud topology.

Lineage edges show SQL dependencies, not foreign-key constraints or payment-flow evidence. Logical relationship diagrams in the dictionary are explicitly application relationships; do not add unenforced foreign keys or authenticated attribution claims to make a diagram look more complete.

Human review remains necessary for narrative meaning, Python/Node orchestration, access/publication boundaries and runtime truth. No claim that CI automatically proves every diagram is accurate.

## Drift handling and periodic review

If code and docs disagree, classify the finding using the [technical-design workflow](TECHNICAL_DESIGN.md): stale docs, implementation drift, uncaptured component, decision drift, product/design mismatch or a verified status move. Cite the owning code/test or runtime record. Fix factual documentation drift in scope; preserve architecture decisions and route uncertain meaning changes through the existing compounding queue. Reuse existing findings rather than creating a duplicate register.

The daily scheduled loop already reads CONTINUOUS_QUALITY.md from current main, so this contract extends that existing loop; no second automation or cloud job is introduced. A successful run proves only its documented revision and scope. Keep the last verified state visible when access or checks are blocked.
