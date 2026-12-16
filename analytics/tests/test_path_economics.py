from dataclasses import replace
from fractions import Fraction
import unittest

from analytics.path_economics import A, B, EXAMPLE, Charge, study


def run(rows=EXAMPLE, days=range(66), revision="fixture"):
    return study(rows, covered_days=days, revision=revision)


class PathStudy(unittest.TestCase):
    def test_switchers_and_zero_spenders(self):
        a = run()["baseline"][A]
        self.assertEqual(a, dict(n=2, future_per_entrant=15, ecosystem_return=Fraction(1, 2),
                                 path_return=0, ecosystem_spend_retention=Fraction(6, 5),
                                 path_spend_retention=0))
        self.assertEqual(run()["first"][B]["n"], 1)
        self.assertEqual(run()["baseline"][B]["n"], 2)
        self.assertEqual(run()["baseline"][B]["path_spend_retention"], 3)

    def test_early_action_and_tied_cutoff(self):
        self.assertEqual(run()["actions"]["active_days_at_least", 2], (1, 0))
        tied = run(EXAMPLE + [Charge(32, 1, "g", "two", A, 30)])
        self.assertEqual(tied["best_n"], 2)
        self.assertIsNone(run(EXAMPLE[:4])["actions"])

    def test_restatement_replaces_history(self):
        self.assertEqual(run(), run(reversed(EXAMPLE)))
        changed = run([replace(EXAMPLE[0], path=B), *EXAMPLE[1:]], revision="corrected")
        self.assertNotEqual(changed["digest"], run()["digest"])
        self.assertEqual(changed["first"][A]["n"], 1)
        self.assertEqual(changed["baseline"][A]["ecosystem_return"], 0)
        self.assertEqual(changed["actions"]["used", A], (0, Fraction(1, 2)))

    def test_missing_day_or_immature_entry(self):
        self.assertIsNone(run(days=set(range(66)) - {15})["first"])
        late = EXAMPLE + [Charge(6, 1, "g", "four", A, 5)]
        self.assertIsNone(run(late, range(65))["baseline"])
        self.assertEqual(run(late)["first"][A]["n"], 3)

    def test_duplicate_and_ambiguous(self):
        for row in (EXAMPLE[0], replace(EXAMPLE[0], key="new")):
            with self.assertRaises(ValueError):
                run(EXAMPLE + [row])
