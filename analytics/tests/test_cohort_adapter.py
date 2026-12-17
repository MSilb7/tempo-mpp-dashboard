"""Invented broad warehouse, no RPC or operator data."""
from datetime import datetime, timezone
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

import duckdb

from analytics.catalog import canonical, sha
from analytics.cohort_adapter import REVIEW, RESULT, refresh
from analytics.schema import create_raw
from analytics.tokens import DEFAULT_REGISTRY


class AdapterTest(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.db = db = duckdb.connect()
        self.addCleanup(db.close)
        create_raw(db)
        registry = json.loads(DEFAULT_REGISTRY.read_text())
        db.execute("INSERT INTO raw.public_catalog_state VALUES (1,?,?,?)",
                   [json.dumps({"snapshotSha256": "catalog"}), sha(canonical(registry)), json.dumps(registry)])
        db.execute("INSERT INTO raw.usage_mode VALUES (true)")
        db.execute("INSERT INTO raw.usage_sources VALUES ('s','source1',true)")
        db.execute("""INSERT INTO raw.usage_windows
            SELECT 's', i, i, TIMESTAMPTZ '2026-01-01 00:00:00+00' + i * INTERVAL 1 HOUR,
            TIMESTAMPTZ '2026-01-01 00:00:00+00' + (i+1) * INTERVAL 1 HOUR,
            'broad',true,now(),'[]' FROM range(1584) AS h(i)""")
        self.review = dict(schema="reviewed-charges-v1", synthetic=True, start="2026-01-01",
                           role_policy="v1", identity="v1", revision="v1", bindings={})
        for i, day in enumerate((0, 31)):
            tx = f"0x{i+1:064x}"
            key = f"4217:{tx}:0"
            stamp = int(datetime(2026, 1, 1, tzinfo=timezone.utc).timestamp()) + day*86400
            fact = dict(id=key, transactionHash=tx, chainId="4217", logIndex="0",
                        blockNumber=str(day*24), timestamp=str(stamp), movement="transfer",
                        evidence="synthetic", finalityStatus="rpc-finalized", payer="p", recipient="r",
                        token=registry["tokens"][0]["address"], amountAtomic=str(1000000*(i+1)),
                        attribution=dict(status="mpp-v1"))
            db.execute("INSERT INTO raw.usage_candidates VALUES ('s',?,?,'{}')", [tx, day*24])
            db.execute("INSERT INTO raw.usage_receipts VALUES ('s',?,'fixture','p',now(),?)",
                       [tx, json.dumps(dict(status="0x1", transactionHash=tx))])
            db.execute("INSERT INTO raw.usage_movements VALUES ('s',?,?,?)", [key, tx, json.dumps(fact)])
            self.review["bindings"][key] = dict(movement_sha256=sha(canonical(fact)),
                role="customer_charge", role_ref="proof1", account="demo:one",
                account_ref="proof2", client="demo", service="search", path_ref="proof3")
        self.key = key
        db.execute("CREATE SCHEMA tempo")
        sql = (Path(__file__).parents[1]/"models/usage_movements.sql").read_text().split(";", 1)[1]
        db.execute("CREATE VIEW tempo.usage_movements AS " + sql)

    def run_review(self):
        (self.home/REVIEW).write_bytes(canonical(self.review))
        refresh(self.home, self.db, True)
        return json.loads((self.home/RESULT).read_bytes())

    def test_correction_withdrawal_and_recovery(self):
        initial = self.run_review()
        self.assertEqual(initial["status"], "ready")
        self.assertEqual(initial["complete_days"], 66)
        self.assertEqual(initial["metrics"]["first"][0]["value"]["path_spend_retention"],
                         {"numerator": "2", "denominator": "1"})
        self.assertNotIn("demo:one", json.dumps(initial))
        self.assertNotIn(self.key, json.dumps(initial))
        self.assertEqual(initial, self.run_review())
        row = self.review["bindings"][self.key]
        row["service"] = "new"
        row["path_ref"] = "correction"
        changed = self.run_review()
        self.assertNotEqual(initial["revision"], changed["revision"])
        self.assertEqual(changed["metrics"]["first"][0]["value"]["path_return"]["numerator"], "0")
        del self.review["bindings"][self.key]
        self.assertEqual(self.run_review()["blockers"], ["unknown_role"])
        self.review["bindings"][self.key] = row
        self.assertEqual(self.run_review(), changed)
        (self.home/REVIEW).unlink()
        refresh(self.home, self.db, True)
        self.assertEqual(json.loads((self.home/RESULT).read_bytes()), {"status":"withdrawn","metrics":None})

    def test_bad_reviews_remove_previous_metrics(self):
        self.run_review()
        original = self.review["bindings"][self.key]
        for change in (dict(role="model-inferred"), dict(movement_sha256="wrong"),
                       dict(path_ref=""), dict(extra="x")):
            self.review["bindings"][self.key] = dict(original, **change)
            with self.assertRaises(ValueError):
                self.run_review()
            self.assertIsNone(json.loads((self.home/RESULT).read_bytes())["metrics"])
        self.review["synthetic"] = False
        with self.assertRaisesRegex(ValueError, "mode"):
            self.run_review()

    def test_gap_and_unverified_receipt(self):
        self.db.execute("UPDATE raw.usage_windows SET queried=false WHERE from_block=1500")
        self.assertEqual(self.run_review()["blockers"], ["coverage"])
        self.db.execute("DELETE FROM raw.usage_receipts")
        with self.assertRaisesRegex(ValueError, "movement"):
            self.run_review()

    def test_source_mode_and_duplicate_review(self):
        self.run_review()
        with self.assertRaisesRegex(ValueError, "mode"):
            refresh(self.home, self.db, False)
        (self.home/REVIEW).write_text('{"schema":"a","schema":"b"}')
        with self.assertRaisesRegex(ValueError, "duplicate"):
            refresh(self.home, self.db, True)
        self.assertIsNone(json.loads((self.home/RESULT).read_bytes())["metrics"])

    def test_provider_reclassification_and_unknown_identity(self):
        row = self.review["bindings"][self.key]
        for field in ("account", "account_ref", "client", "service", "path_ref"):
            del row[field]
        row["role"] = "provider_settlement"
        result = self.run_review()
        self.assertEqual(result["counts"], {"charge": 1, "provider": 1})
        self.assertEqual(result["metrics"]["first"][0]["value"]["ecosystem_return"]["numerator"], "0")
        first = next(iter(self.review["bindings"].values()))
        first["account"] = "shared"
        with self.assertRaises(ValueError):
            self.run_review()

    def test_watcher_uses_locked_input_including_reverted_review(self):
        from analytics.cohort_adapter import poll_locked
        path = self.home / REVIEW
        original = canonical(self.review)
        path.write_bytes(original)
        first = poll_locked(self.home, self.db, True, None)
        self.assertEqual(first, sha(original))
        prior = (self.home/RESULT).read_bytes()
        del self.review["bindings"][self.key]
        replacement = canonical(self.review)
        path.write_bytes(replacement)
        second = poll_locked(self.home, self.db, True, first)
        self.assertEqual(second, sha(replacement))
        self.assertIsNone(json.loads((self.home/RESULT).read_bytes())["metrics"])
        path.write_bytes(original)
        self.assertEqual(poll_locked(self.home, self.db, True, second), first)
        self.assertEqual((self.home/RESULT).read_bytes(), prior)
        path.unlink()
        self.assertEqual(poll_locked(self.home, self.db, True, first), "absent")
        self.assertEqual(json.loads((self.home/RESULT).read_bytes())["status"], "withdrawn")
