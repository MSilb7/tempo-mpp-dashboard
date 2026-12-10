Describe the concrete problem and resulting behavior, then the validation performed.

Pipeline map review (see [maintenance contract](https://github.com/MSilb7/tempo-mpp-dashboard/blob/main/docs/PIPELINE_MAINTENANCE.md)):

- [ ] Ran `python -m analytics.schema_reference --check` using the pinned environment; regenerated and reviewed DATA_SCHEMA.md when SQL schema or lineage changed.
- [ ] Reviewed ARCHITECTURE.md and DATA_DICTIONARY.md for affected flows, storage/grains, ownership, recovery and publication/evidence boundaries; updated them or explained why unaffected.
- [ ] Kept implemented, planned and runtime-verified deployment states distinct; linked evidence for any status change.
- [ ] Included relevant synthetic checks and required final-head CI; no credentials or live evidence in Git.

If a checklist item is inapplicable, explain why rather than marking an unperformed check complete.

Release disposition (see [merge/deployment policy](https://github.com/MSilb7/tempo-mpp-dashboard/blob/main/docs/MERGE_POLICY.md)):

- State whether the PR changes the hosted serving artifact or requires a separately validated data refresh. For serving changes, carry merge through deployment/readback and record revision, data digest, deployment ID and hosted acceptance (or a concrete blocker). Documentation/pipeline-only changes may be marked no site release needed.
