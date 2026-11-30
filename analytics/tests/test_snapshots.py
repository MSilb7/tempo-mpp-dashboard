import copy
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from analytics.snapshots import load_snapshot, ROOT
from analytics.workflow import connect, ingest_label, publish, resume


def snapshot(**options):
    result = subprocess.run(["node", str(ROOT / "analytics/tests/make_snapshot.mjs")],
        input=json.dumps(options), text=True, capture_output=True, check=True)
    return json.loads(result.stdout)


def save(folder, data):
    path = folder / 'input.json'
    path.write_text(json.dumps(data))
    return path


class SnapshotTests(unittest.TestCase):
    def test_overlap_retry_new_observation_and_historical_expansion(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory); home = folder / 'warehouse'
            first = snapshot(ids=[2])
            load_snapshot(home, save(folder, first))
            before = (home / 'latest.json').read_bytes()
            self.assertIsNone(load_snapshot(home, save(folder, first)))
            self.assertEqual(before, (home / 'latest.json').read_bytes())
            load_snapshot(home, save(folder, snapshot(ids=[1, 2])))  # earlier source date
            load_snapshot(home, save(folder, snapshot(ids=[2, 3])))  # later + overlapping
            out = json.loads((home / 'latest.json').read_text())
            self.assertEqual(sum(r['payment_count'] for r in out['daily']), 3)
            self.assertEqual(sum(int(r['amount_atomic']) for r in out['daily']), 600)
            self.assertFalse(out['coverage']['complete_for_day'])
            self.assertFalse(out['coverage']['complete_for_block_range'])
            self.assertEqual(len(out['transfer_evidence']), 3)
            self.assertTrue(all(r['unknown_interface_payment_count'] == r['payment_count'] for r in out['daily']))
            counts_before = out['daily']
            fresh = snapshot(ids=[2], acquiredAt='2026-02-02T00:00:00Z')
            load_snapshot(home, save(folder, fresh))
            after = json.loads((home / 'latest.json').read_text())
            self.assertEqual(after['daily'], counts_before)
            self.assertEqual(len(after['provenance']['snapshots']), 4)
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM raw.transfers').fetchone()[0], 3)
                self.assertEqual(db.execute('SELECT count(*) FROM raw.transfer_observations').fetchone()[0], 6)
            # Existing label pipeline now works with imported fingerprints and dates.
            service = 'tempo-4217-' + first['transfers'][0]['attribution']['serverFingerprint']
            ingest_label(home, {'assertion_id':'snapshot-label', 'service_id':service, 'category':'web_search',
                'valid_from':'2026-01-02','valid_to':'2026-01-03','recorded_at':'2026-02-02T00:00:00Z',
                'evidence_level':'operator-reported','source':'synthetic assertion'})
            labeled = json.loads((home / 'latest.json').read_text())
            self.assertEqual(sum(int(r['amount_atomic']) for r in labeled['daily'] if r['category']=='web_search'), 200)

    def test_population_precision_interface_and_empty_selection(self):
        universe = [
            {'id':1,'day':1,'amount':'9007199254740993','client':True},
            {'id':2,'day':1,'memo':'absent'}, {'id':3,'day':1,'memo':'other'},
            {'id':4,'day':1,'amount':'0'}, {'id':5,'day':1,'movement':'mint'},
            {'id':6,'day':1,'failed':True}]
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory); home = folder/'warehouse'
            data = snapshot(ids=[1,2,3,4,5,6], universe=universe)
            load_snapshot(home, save(folder, data))
            out = json.loads((home/'latest.json').read_text())
            self.assertEqual(out['daily'][0]['amount_atomic'], '9007199254740993')
            self.assertEqual(out['daily'][0]['payment_count'], 1)
            self.assertEqual(out['daily'][0]['unresolved_client_fingerprint_count'], 1)
            self.assertEqual(len(out['transfer_evidence']), 5)
            self.assertEqual(out['provenance']['snapshots'][0]['coverage']['failedTransactions'], 1)
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT originating_interface FROM tempo.enriched_transfers').fetchone()[0], 'unknown')
            # A valid selected receipt set with no MPP is not an ingestion error.
            empty_home = folder/'empty'
            load_snapshot(empty_home, save(folder, snapshot(ids=[2],universe=universe)))
            self.assertEqual(json.loads((empty_home/'latest.json').read_text())['daily'], [])

    def test_tamper_conflicts_overflow_and_mode_rejection_are_atomic(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory); home = folder/'warehouse'
            original = snapshot(ids=[1])
            load_snapshot(home, save(folder, original))
            before = (home/'latest.json').read_bytes()
            tampered = copy.deepcopy(original); tampered['transfers'][0]['amountAtomic'] = '999'
            bad_coverage = copy.deepcopy(original); bad_coverage['coverage']['completeForBlockRange'] = True
            cases = [tampered, bad_coverage, snapshot(ids=[1], reorg=True),
                snapshot(ids=[1], synthetic=False),
                snapshot(ids=[9], universe=[{'id':9,'day':9,'amount':str(10**38)}])]
            for data in cases:
                with self.subTest(data=data['synthetic']), self.assertRaises(ValueError):
                    load_snapshot(home, save(folder, data))
                self.assertEqual((home/'latest.json').read_bytes(), before)
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM raw.snapshots').fetchone()[0], 1)
                self.assertEqual(db.execute('SELECT count(*) FROM raw.movements').fetchone()[0], 1)

    def test_import_publication_failure_is_resumable(self):
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory); home=folder/'warehouse'
            load_snapshot(home, save(folder, snapshot(ids=[1])))
            before=(home/'latest.json').read_bytes()
            with patch('analytics.snapshots.publish', side_effect=RuntimeError('injected')):
                with self.assertRaisesRegex(RuntimeError,'injected'):
                    load_snapshot(home, save(folder, snapshot(ids=[1,2])))
            self.assertEqual((home/'latest.json').read_bytes(),before)
            resume(home)
            out=json.loads((home/'latest.json').read_text())
            self.assertEqual(sum(r['payment_count'] for r in out['daily']),2)
            self.assertIsNone(resume(home))

    def test_rebuilt_models_cannot_publish_corrupted_typed_amounts(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory); home = folder/'warehouse'
            load_snapshot(home, save(folder, snapshot(ids=[1])))
            before = (home/'latest.json').read_bytes()
            with connect(home) as db:
                db.execute('UPDATE raw.transfers SET amount_atomic=amount_atomic+1')
                db.execute("UPDATE raw.snapshots SET status='pending'")
            # A real restatement propagates the bad amount consistently into all
            # models. Conservation alone would approve the resulting publication.
            with self.assertRaisesRegex(ValueError, 'Canonical evidence/typed fact audit failed'):
                resume(home)
            self.assertEqual((home/'latest.json').read_bytes(), before)
            with connect(home) as db:
                self.assertEqual(int(db.execute('SELECT sum(amount_atomic) FROM tempo.daily_metrics').fetchone()[0]), 101)
                self.assertEqual(db.execute('SELECT status FROM raw.snapshots').fetchone()[0], 'pending')
                db.execute('UPDATE raw.transfers SET amount_atomic=amount_atomic-1')
            resume(home)
            self.assertEqual((home/'latest.json').read_bytes(), before)

    def test_publication_reconciles_population_identity_and_source_mode(self):
        universe = [{'id':1,'day':1,'client':True}, {'id':2,'day':1,'memo':'absent'},
                    {'id':3,'day':1,'amount':'0'}, {'id':4,'day':1,'movement':'mint'}]
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory); home = folder/'warehouse'
            load_snapshot(home, save(folder, snapshot(ids=[1,2,3,4], universe=universe)))
            before = (home/'latest.json').read_bytes()
            with connect(home) as db:
                transfers = db.execute('SELECT * FROM raw.transfers').fetchall()
                movements = db.execute('SELECT * FROM raw.movements').fetchall()
            mutations = {
                'missing fact': 'DELETE FROM raw.transfers',
                'extra fact': "INSERT INTO raw.transfers SELECT transfer_id || '-extra',event_date,service_id,payer,token,amount_atomic,synthetic,client_fingerprint,interface_status FROM raw.transfers",
                'wrong transfer identity': "UPDATE raw.transfers SET transfer_id=transfer_id || '-wrong'",
                'wrong payer': "UPDATE raw.transfers SET payer='4217:wrong'",
                'wrong token': "UPDATE raw.transfers SET token='4217:wrong'",
                'wrong service': "UPDATE raw.transfers SET service_id='wrong'",
                'wrong event date': 'UPDATE raw.transfers SET event_date=event_date+1',
                'wrong client fingerprint': 'UPDATE raw.transfers SET client_fingerprint=NULL',
                'wrong interface status': "UPDATE raw.transfers SET interface_status='absent'",
                'wrong typed source mode': 'UPDATE raw.transfers SET synthetic=false',
                'wrong evidence identity': "UPDATE raw.movements SET transfer_id=transfer_id || '-wrong'",
                'excluded eligible movement': "UPDATE raw.movements SET included=false,exclusion_reason='non-mpp-v1' WHERE included",
                'included ineligible movement': 'UPDATE raw.movements SET included=true,exclusion_reason=NULL WHERE NOT included',
                'wrong exclusion reason': "UPDATE raw.movements SET exclusion_reason='non-transfer' WHERE exclusion_reason='zero-value'",
                'wrong warehouse source mode': 'UPDATE raw.store SET synthetic=false',
            }
            for name, mutation in mutations.items():
                with self.subTest(name=name):
                    with connect(home) as db:
                        db.execute(mutation)
                    with self.assertRaisesRegex(ValueError, 'Canonical evidence/typed fact audit failed'):
                        publish(home)
                    self.assertEqual((home/'latest.json').read_bytes(), before)
                    with connect(home) as db:
                        db.execute('DELETE FROM raw.transfers')
                        db.executemany('INSERT INTO raw.transfers VALUES (?,?,?,?,?,?,?,?,?)', transfers)
                        db.execute('DELETE FROM raw.movements')
                        db.executemany('INSERT INTO raw.movements VALUES (?,?,?,?)', movements)
                        db.execute('UPDATE raw.store SET synthetic=true')
            publish(home)
            self.assertEqual((home/'latest.json').read_bytes(), before)

    def test_funding_and_provider_legs_are_gross_flows_not_tool_call_counts(self):
        # Entirely invented values/IDs. One funding leg plus ten provider legs,
        # with unrelated untagged movements and a burn kept as evidence.
        universe = [{'id':1,'day':1,'amount':'1000','extraMovements':[
            {'amount':'1000'}, {'amount':'1000','movement':'burn'}, {'amount':'7'}]}]
        universe += [{'id':i,'day':2,'amount':'100','extraMovements':[{'amount':'3'}]}
                     for i in range(2,12)]
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory); home=folder/'warehouse'
            data=snapshot(ids=list(range(1,12)),universe=universe)
            path=save(folder,data)
            load_snapshot(home,path)
            out=json.loads((home/'latest.json').read_text())
            self.assertEqual(len(out['transfer_evidence']),24)
            evidence=out['transfer_evidence']
            self.assertEqual(sum(r['transfer']['movement']=='burn' for r in evidence),1)
            self.assertEqual(sum(r['included_in_mpp_metrics'] for r in evidence),11)
            self.assertTrue(all(not r['included_in_mpp_metrics'] for r in evidence
                                if r['transfer']['attribution']['status']=='absent'))
            self.assertEqual([(str(r['event_date']),r['payment_count'],int(r['amount_atomic']))
                              for r in out['daily']],
                             [('2026-01-01',1,1000),('2026-01-02',10,1000)])
            self.assertEqual(sum(r['payment_count'] for r in out['daily']),11)
            self.assertEqual(sum(int(r['amount_atomic']) for r in out['daily']),2000)
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM raw.transfers').fetchone()[0],11)
            prior=(home/'latest.json').read_bytes()
            load_snapshot(home,path)
            self.assertEqual((home/'latest.json').read_bytes(),prior)
            load_snapshot(home,save(folder,snapshot(ids=list(range(2,12)),universe=universe)))
            overlapped=json.loads((home/'latest.json').read_text())
            self.assertEqual(overlapped['daily'],out['daily'])
            self.assertEqual(overlapped['rolling_7d'],out['rolling_7d'])


if __name__ == '__main__':
    unittest.main()
