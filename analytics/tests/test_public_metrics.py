"""Synthetic receipt -> approved catalog -> SQLMesh restatement acceptance."""
import json
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from analytics import catalog
from analytics.public_metrics import apply_catalog, audit
from analytics.tests.test_catalog import NOW, source, service, body
from analytics.tests.test_snapshots import snapshot, save
from analytics.snapshots import load_snapshot
from analytics.workflow import connect

TOKEN = '0x20c000000000000000000000b9537d11c60e8b50'


def memo(host):
    return '0xef1ed71201' + catalog.fingerprint(host)[2:] + '00' * 17


class PublicMetricsTests(unittest.TestCase):
    def test_higher_precision_valuation_fails_explicitly(self):
        from analytics.tokens import DEFAULT_REGISTRY
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            registry = json.loads(DEFAULT_REGISTRY.read_text())
            registry['tokens'][0]['decimals'] = 18
            path = root/'registry.json'; path.write_text(json.dumps(registry))
            with patch('analytics.public_metrics.load_catalog', return_value={}), patch('analytics.public_metrics.DEFAULT_REGISTRY', path):
                with self.assertRaisesRegex(ValueError, 'at most six token decimals'):
                    apply_catalog(root/'unused',root/'unused-catalog')
            self.assertFalse((root/'unused').exists())

    def test_restatement_overlap_unknown_and_new_fingerprints(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); home = root/'warehouse'; cat = root/'catalog'
            universe = [dict(id=1,day=1,token=TOKEN,amount='1200000',rawMemo=memo('tool.example.test')),
                        dict(id=2,day=2,token=TOKEN,amount='3400000',rawMemo=memo('other.example.test')),
                        dict(id=3,day=2,amount='100',rawMemo=memo('unknown.example.test'))]
            original = snapshot(ids=[1],universe=universe)
            load_snapshot(home,save(root,original))
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT service_key,usd_micro FROM tempo.public_payment_facts').fetchone(), ('unknown',None))
            payload = source(service('tool','shared.example.test',serviceUrl='https://tool.example.test'),
                             service('other','shared.example.test',serviceUrl='https://other.example.test'))
            staged = catalog.refresh(cat,fetcher=lambda:body(payload),observed_at=NOW)
            catalog.approve(cat,staged['candidateId'],as_of=NOW)
            with patch('analytics.public_metrics.load_catalog',side_effect=lambda p:catalog.load_catalog(p,as_of=NOW)):
                first_publication = apply_catalog(home,cat)
                self.assertEqual(apply_catalog(home,cat), first_publication)
            load_snapshot(home,save(root,snapshot(ids=[1,2,3],universe=universe)))
            self.assertIsNone(load_snapshot(home,save(root,snapshot(ids=[1,2,3],universe=universe))))
            with connect(home) as db:
                audit(db)
                rows = db.execute('SELECT service_key,movements,transactions,usd_micro,unvalued FROM tempo.public_daily_tool_metrics ORDER BY service_key').fetchall()
                self.assertEqual(rows, [('service:other',1,1,3400000,0),('service:tool',1,1,1200000,0),('unknown',1,1,0,1)])
                self.assertEqual(db.execute('SELECT count(*) FROM raw.transfers').fetchone()[0],3)
                # Conservation alone must not allow a fabricated identity or USD.
                db.execute('CREATE TEMP TABLE untampered_public_facts AS SELECT * FROM tempo.public_payment_facts')
                for replacement in ["'service:wrong' AS service_key", '999999 AS usd_micro']:
                    db.execute('BEGIN')
                    try:
                        db.execute('CREATE OR REPLACE VIEW tempo.public_payment_facts AS SELECT * REPLACE (' + replacement + ') FROM untampered_public_facts')
                        with self.assertRaisesRegex(ValueError, 'identity/attribution/valuation'):
                            audit(db)
                    finally:
                        db.execute('ROLLBACK')

                self.assertEqual(db.execute('SELECT DISTINCT evidence_basis,confidence,historical_validity FROM tempo.public_payment_facts').fetchall(), [('model-inferred','unverified-memo','unverified')])
                db.execute('CREATE TEMP TABLE untampered_daily AS SELECT * FROM tempo.public_daily_tool_metrics')
                for query in ["SELECT * REPLACE ('confirmed' AS confidence) FROM untampered_daily", 'SELECT * FROM untampered_daily UNION ALL SELECT * FROM untampered_daily']:
                    db.execute('BEGIN')
                    try:
                        db.execute('CREATE OR REPLACE VIEW tempo.public_daily_tool_metrics AS '+query)
                        with self.assertRaisesRegex(ValueError, 'daily metrics/provenance'):
                            audit(db)
                    finally:
                        db.execute('ROLLBACK')

            # A newly discovered collision restates history into a shared bucket.
            payload['services'].append(service('collision','elsewhere.example.test',serviceUrl='https://tool.example.test'))
            later = NOW + timedelta(hours=1)
            staged = catalog.refresh(cat,fetcher=lambda:body(payload),observed_at=later)
            current = catalog.load_catalog(cat,as_of=later)['snapshotSha256']
            catalog.approve(cat,staged['candidateId'],expected_current=current,as_of=later)
            with patch('analytics.public_metrics.load_catalog',side_effect=lambda p:catalog.load_catalog(p,as_of=later)):
                self.assertNotEqual(apply_catalog(home,cat), first_publication)
            self.assertIn('public_tools', json.loads((home/'latest.json').read_text()))
            with connect(home) as db:
                audit(db)
                self.assertEqual(db.execute("SELECT attribution_status,usd_micro FROM tempo.public_payment_facts WHERE amount_atomic=1200000").fetchone(), ('shared_gateway',1200000))
                self.assertEqual(db.execute('SELECT sum(usd_micro),count(DISTINCT transaction_id) FROM tempo.public_payment_facts').fetchone(), (4600000,3))
