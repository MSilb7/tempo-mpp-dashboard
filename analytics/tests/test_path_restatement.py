from dataclasses import fields, replace
from unittest import TestCase
from unittest.mock import patch

from analytics.path_economics import A, B, EXAMPLE, study
from analytics.path_restatement import Attribution, Movement, Projection, SyntheticReplay, Versions, inventory_digest


def pair(i, row):
    key = f"4217:0x{i:064x}:0"
    return (Movement(key, row.day, row.sequence, "token", row.units, "transfer", None, True),
            Attribution(key, "customer_charge", "fixture", row.account, row.path, row.units, True))


def sample():
    facts, labels = zip(*(pair(i, r) for i, r in enumerate(EXAMPLE)))
    return Projection(Versions(*["v1" for _ in fields(Versions)]), tuple(range(66)), facts, labels, inventory_digest(facts))


def edit(rows, index, **kwargs):
    return rows[:index] + (replace(rows[index], **kwargs),) + rows[index+1:]


class Restatement(TestCase):
    def setUp(self):
        self.source = sample()
        self.reader = SyntheticReplay(lambda: self.source)
        self.before = self.reader.current

    def check_replay(self, **changes):
        if "facts" in changes:
            changes["inventory_digest"] = inventory_digest(changes["facts"])
        self.source = replace(self.source, **changes)
        actual = self.reader.current
        self.assertEqual(actual, SyntheticReplay(lambda: self.source).current)
        self.assertNotEqual(actual["revision"], self.before["revision"])
        return actual

    def test_each_pin_and_unchanged_reads(self):
        original = self.source
        with patch("analytics.path_restatement.study", wraps=study) as calculate:
            self.source = replace(original, facts=original.facts[::-1],
                                  assignments=original.assignments[::-1])
            self.reader.current["metrics"].clear()
            self.assertEqual(self.reader.current, self.before)
            calculate.assert_not_called()
            for field in fields(Versions):
                versions = replace(original.versions, **{field.name: "v2"})
                self.check_replay(versions=versions)
            self.assertEqual(calculate.call_count, 2 * len(fields(Versions)))

    def test_split_merge_and_global_cutoff(self):
        labels = self.source.assignments
        split = self.check_replay(assignments=edit(labels, 1, account="four"))
        self.assertEqual(split["metrics"]["first"][B]["n"], 2)
        self.source = sample()
        self.assertEqual(self.reader.current, self.before)
        changed = self.check_replay(assignments=edit(labels, 4, account="three"))
        self.assertEqual(changed["metrics"]["cutoff"], 50)
        self.assertEqual(changed["metrics"]["first"][A]["ecosystem_return"], 0)
        self.assertIsNone(self.check_replay(top_percent=60)["metrics"]["actions"])

    def test_earlier_charge_reassigns_entry(self):
        fact, label = pair(8, replace(EXAMPLE[1], day=0, sequence=0))
        result = self.check_replay(facts=(*self.source.facts, fact),
                                   assignments=(*self.source.assignments, label))
        self.assertEqual(result["metrics"]["first"][A]["n"], 1)
        self.assertEqual(result["metrics"]["first"][B]["n"], 2)

    def test_provider_and_refund_preserve_amounts(self):
        p = self.source
        labels = edit(p.assignments, 4, role="provider_settlement")
        labels = edit(labels, 5, role="unknown", purpose="refund")
        facts = edit(p.facts, 5, token="other", movement="mint")
        result = self.check_replay(facts=facts, assignments=labels)
        self.assertEqual(result["atomic_by_token_and_reason"],
                         {("token", "charge"): 30, ("token", "provider"): 30,
                          ("other", "refund_mint"): 20})
        self.assertEqual(len(result["dispositions"]), 6)
        self.assertEqual(result["metrics"]["first"][A]["future_per_entrant"], 0)

    def test_incomplete_inputs_suppress_then_recover(self):
        p = self.source
        for reason, change in [("unknown_role", dict(source=None)),
                               ("unknown_role", dict(confirmed=False)),
                               ("unknown_identity", dict(account="shared")),
                               ("unknown_path", dict(path=("demo", "unknown"))),
                               ("unpriced", dict(usd_micro=None))]:
            result = self.check_replay(assignments=edit(p.assignments, 0, **change))
            self.assertEqual(result["blockers"], [reason])
            self.assertIsNone(result["metrics"])
        self.source = p
        self.assertEqual(self.check_replay(covered_days=p.covered_days[1:])["blockers"], ["coverage"])
        self.source = p
        self.assertEqual(self.reader.current, self.before)

    def test_failed_validation_never_swaps_or_serves_stale(self):
        p = self.source
        for invalid in [dict(facts=p.facts[:-1]), dict(assignments=p.assignments*2),
                        dict(facts=edit(p.facts, 0, synthetic=False)),
                        dict(versions=replace(p.versions, identity="")),
                        dict(facts=edit(p.facts, 1, day=0)),
                        dict(facts=edit(p.facts, 0, transfer_id="memo:1"))]:
            if "facts" in invalid:
                invalid["inventory_digest"] = inventory_digest(invalid["facts"])
            self.source = replace(p, **invalid)
            with self.assertRaises(ValueError):
                _ = self.reader.current
            self.assertEqual(self.reader.last_validated, self.before)

    def test_joint_omission_and_exclusion(self):
        p = self.source
        self.source = replace(p, facts=p.facts[1:], assignments=p.assignments[1:])
        with self.assertRaisesRegex(ValueError, "inventory"):
            _ = self.reader.current
        self.assertEqual(self.reader.last_validated, self.before)
        self.source = p
        result = self.check_replay(facts=edit(p.facts, 4, exclusion_reason="ineligible"))
        self.assertEqual(result["atomic_by_token_and_reason"]["token", "excluded"], 30)
        self.assertEqual(result["metrics"]["first"][A]["future_per_entrant"], 0)

    def test_whole_account_merge_and_path_correction(self):
        p = self.source
        # Establish evidenced ordering across accounts before merging identities.
        facts = edit(p.facts, 3, sequence=2)
        labels = tuple(replace(row, account="one") if row.account == "three" else row
                       for row in p.assignments)
        merged = self.check_replay(facts=facts, assignments=labels)
        self.assertEqual(set(merged["metrics"]["first"]), {A})
        self.assertEqual(merged["metrics"]["first"][A]["n"], 2)
        self.assertEqual(merged["metrics"]["cutoff"], 50)
        changed = self.check_replay(assignments=edit(labels, 0, path=B))
        self.assertEqual(changed["metrics"]["first"][B]["future_per_entrant"], 50)
        self.assertEqual(changed["metrics"]["first"][A]["future_per_entrant"], 0)
