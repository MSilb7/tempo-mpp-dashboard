import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from datetime import datetime,timezone
from analytics.catalog import normalize_catalog,sha,canonical
from analytics.public_metrics import apply_catalog,audit
from analytics.public_site import load_public_projection
from analytics.client_registry import load_registry
from analytics.client_server import concentration
from analytics.tests.graph_fixture import fixture
from analytics.tests.test_snapshots import snapshot,save
from analytics.snapshots import load_snapshot
from analytics.workflow import connect
from analytics.catalog import fingerprint

class ClientServerTests(unittest.TestCase):
    def test_concentration_unknowns_and_single_counterparty(self):
        rows=[dict(w='3',payer='a'),dict(w='1',payer='b'),dict(w='2',payer=None)]
        c=concentration(rows,'payer','w')
        self.assertEqual(c['topOne'],.75);self.assertEqual(c['hhi'],.625)
        self.assertEqual(c['gini'],.25);self.assertEqual(c['omitted'],'2')
        self.assertIsNone(concentration(rows[:1],'payer','w')['gini'])

    def test_public_graph_exact_unions_unknowns_privacy_and_growth(self):
        d=fixture();g=d['clientServer'];all=g['windows'][0]['cells'][0]
        self.assertEqual(d['schemaVersion'],5)
        self.assertEqual(sum(r['movements'] for r in all['edges']),141)
        # Daily transactions overlap across apps: never sum them as a union.
        self.assertGreater(sum(r['transactions'] for r in all['clients']),d['windows'][0]['cells'][0]['transactions'])
        self.assertTrue(all['comparisons']['28']['ready'])
        self.assertFalse(all['comparisons']['90']['ready'])
        unknown=next(r for r in all['clients'] if r['key']==['unknown'])
        self.assertEqual(unknown['clientFingerprints'],2)
        encoded=json.dumps(g)
        for forbidden in ['invented-payer','invented-payment','invented-tx','clientFingerprint"','PRIVATE','0xaaaaaaaa']:
            self.assertNotIn(forbidden,encoded)
        self.assertEqual(sum(int(r['usdAtomic']) for r in all['edges']),int(d['windows'][0]['cells'][0]['amountAtomic']))

    def test_sqlmesh_multiclient_receipt_retry_and_edges(self):
        memo=lambda client,server:'0xef1ed71201'+fingerprint(server)[2:]+fingerprint(client)[2:]+'00'*7
        universe=[dict(id=1,day=1,rawMemo=memo('mercator.sh','tool-a.example'),extraTagged=[dict(amount='200',rawMemo=memo('other.example','tool-b.example'))])]
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);home=root/'warehouse';data=snapshot(ids=[1],universe=universe)
            load_snapshot(home,save(root,data));before=(home/'latest.json').read_bytes()
            self.assertIsNone(load_snapshot(home,save(root,data)));self.assertEqual(before,(home/'latest.json').read_bytes())
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT count(*),count(DISTINCT transaction_id),count(DISTINCT client_key) FROM tempo.public_payment_facts').fetchone(),(2,1,2))
                self.assertEqual(db.execute('SELECT sum(movements),sum(transactions),sum(amount_atomic) FROM tempo.public_daily_client_server_metrics').fetchone(),(2,2,300))
                self.assertEqual(db.execute("SELECT client_name,client_status FROM tempo.public_payment_facts WHERE amount_atomic=100").fetchone(),('Mercator','resolved'))
                # The second movement matches neither registry. It still counts in full.
                self.assertEqual(db.execute(
                    "SELECT movements, amount_atomic FROM tempo.public_daily_client_server_metrics "
                    "WHERE client_key='unknown' AND service_key='unknown'"
                ).fetchall(), [(1, 200)])

    def test_pinned_registry_restatement_source_audit_and_mixed_token_union(self):
        memo=lambda client,server:'0xef1ed71201'+fingerprint(server)[2:]+fingerprint(client)[2:]+'00'*7
        token_a='0x20c000000000000000000000b9537d11c60e8b50'
        token_b='0x20c0000000000000000000000000000000000000'
        universe=[dict(id=1,day=1,token=token_a,rawMemo=memo('mercator.sh','tool-a.example'),extraTagged=[dict(amount='200',token=token_b,rawMemo=memo('other.example','tool-b.example'))])]
        cat=normalize_catalog(dict(version=1,services=[dict(id='a',name='A',realm='tool-a.example',status='active'),dict(id='b',name='B',realm='tool-b.example',status='active')]),datetime.now(timezone.utc).isoformat())
        cat=cat|dict(snapshotSha256=sha(canonical(cat)),maxAgeDays=7)
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);home=root/'warehouse';load_snapshot(home,save(root,snapshot(ids=[1],universe=universe)))
            with patch('analytics.public_metrics.load_catalog',return_value=cat):apply_catalog(home,root/'catalog')
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT count(*),count(DISTINCT transaction_id),count(DISTINCT token),count(DISTINCT service_key),sum(usd_micro) FROM tempo.public_payment_facts').fetchone(),(2,1,2,2,300))
                db.execute('CREATE TEMP TABLE original AS SELECT * FROM tempo.public_payment_facts')
                db.execute('BEGIN')
                db.execute("CREATE OR REPLACE VIEW tempo.public_payment_facts AS SELECT * REPLACE ('0x11111111111111111111' AS client_fingerprint) FROM original")
                with self.assertRaisesRegex(ValueError,'identity/attribution'):audit(db)
                db.execute('ROLLBACK')
            old=load_public_projection(home)['clientRegistry'];new=copy.deepcopy(load_registry());new['entries'][0]['label']='Renamed Example'
            with patch('analytics.client_registry.load_registry',return_value=new):
                # Export uses the published pin even when the installed registry changes.
                self.assertEqual(load_public_projection(home)['clientRegistry'],old)
                with patch('analytics.public_metrics.load_catalog',return_value=cat):apply_catalog(home,root/'catalog')
                self.assertEqual(load_public_projection(home)['clientRegistry'],new)
            with connect(home) as db:
                audit(db)
                self.assertEqual(db.execute("SELECT client_name FROM tempo.public_payment_facts WHERE client_key='client:mercator'").fetchone()[0],'Renamed Example')
