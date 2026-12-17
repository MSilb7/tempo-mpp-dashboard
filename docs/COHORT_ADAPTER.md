# Private cohort refresh

**Cloud hours use the [scheduled cloud consumer](CLOUD_COHORTS.md).** These instructions cover the separate local warehouse. Local files never sync to the cloud automatically.

December 16, 2026. The [adapter](../analytics/cohort_adapter.py) consumes the broad production warehouse and a trusted local review snapshot. It has been exercised with invented data only. The attribution workstream confirms that current fingerprint approvals cannot establish customer charges or accounts. No live review producer, ongoing watcher or real cohort is claimed.

## When it runs

[Production builds](../analytics/production.py) refresh after SQLMesh restatement and the private Usage report under the existing writer lock. The adapter stays idle until a review file or prior result exists. This step never acquires data or changes a public bundle. Review failures are reported separately so the gross release can continue.

For review-only changes on an existing private warehouse, from the project environment run:

```sh
python -m analytics.cohort_adapter .local/WAREHOUSE
python -m analytics.cohort_adapter .local/WAREHOUSE --watch
```

Replace WAREHOUSE with the same home used by the production build. Use --synthetic only for the dedicated synthetic warehouse. The foreground watcher checks the review content every 30 seconds and releases the writer lock between changes. Stop with Ctrl-C. An external file change alone triggers a run only while watching. Production builds also pick up changes to the underlying warehouse and policies. Each invocation reconstructs the full study. Unchanged results do not rewrite the file.

## Producer contract

The attribution owner writes a complete replacement `cohort-review.json` using a private temporary file and atomic rename under the same warehouse lock. Restrict the directory to trusted writers. The adapter checks structure and movement binding. It cannot authenticate the reviewer or establish the truth of a reference. Never feed it a label approval, model score, candidate match or unreviewed operator export.

An empty invented review for the entry week beginning January 1 looks like this.

```json
{"schema":"reviewed-charges-v1","synthetic":true,"start":"2026-01-01",
 "role_policy":"roles-v1","identity":"accounts-v1","revision":"r1","bindings":{}}
```

The keys in bindings are canonical Transfer IDs. Values use these exact fields.

| Role | Required fields |
| --- | --- |
| All | movement_sha256, role, role_ref |
| customer_charge | Also account, account_ref, client, service, path_ref |
| provider_settlement | No additional fields |
| refund | Only a separately reviewed mint. No additional fields |

Compute movement_sha256 with `sha(canonical(json.loads(record)))` from analytics.catalog on the raw.usage_movements record. Use opaque lower-case identifiers, beginning with a letter or digit and containing only letters, digits, periods, underscores, colons or hyphens, up to 128 characters. Bind the reviewed account independently of payer address. Supply evidence references for the role, account and entire client/service path. Keep source material upstream. Use a new revision on correction. Remove a key to withdraw a binding. Omit uncertain movements rather than copying candidate values. A missing key remains in the movement population. Review rows outside the window, duplicate keys and changed movement digests invalidate the batch. See [working examples](../analytics/tests/test_cohort_adapter.py).

## Reading results

One start date selects seven UTC entry days followed through relative day 59 for the latest entrant. Require all 66 full UTC days, queried broad windows, contiguous blocks, matched discovered receipts and matching SQLMesh eligibility. A complete observed window can still miss chain activity. Account acquisition means first observed charge in this study. Absolute spend uses approved nominal USD micros. Refunds and provider payments stay separate.

Read private `cohort-status.json` only after a successful refresh for the current review and warehouse. Check the synthetic flag, start, revision and versions. The attribution version equals the SHA-256 of canonical review JSON. Status ready provides the [study measures](PATH_ECONOMICS.md), with tuple keys serialized as key/value rows and exact fractions as numerator and denominator strings. Action pairs are prevalence among high spenders and other accounts, in that order. No customer identifiers or evidence references are exported.

Blocked means coverage or evidence remains incomplete. Inspect blockers, complete_days, counts and atomic totals by token and disposition. Any unresolved eligible charge can change entry membership, so even one can suppress the whole comparison. Invalid input or withdrawal replaces metrics with a null status record. On disk or lock failure disregard older output and retry. Restore a reviewed input revision and rerun to reproduce its results against the same warehouse. Never use these files in public serving.

## Next acceptance

Review a qualifying independent charge, account and path with the producer. Compare source receipts and dispositions against a clean replay and test withdrawal. Validate observed coverage before interpreting results. Historical acquisition remains on hold.
