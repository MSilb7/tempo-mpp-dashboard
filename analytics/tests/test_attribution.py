import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from analytics.attribution import ingest_assertions
from analytics.snapshots import load_snapshot
from analytics.workflow import connect, publish, resume
from analytics.tests.test_snapshots import snapshot, save


def assertion(t, ident, attribute, value, **extra):
    return dict(assertion_id=ident, transfer_id=t['id'], attribute=attribute, value=value,
        recorded_at='2026-02-02T00:00:00Z', evidence_level='operator-reported', confidence='reported',
        source='synthetic independent operator record', supersedes_id=None, synthetic=True) | extra


class AttributionTests(unittest.TestCase):
    def test_roles_tools_corrections_and_overlaps_conserve_evidence(self):
        universe=[{'id':1,'day':1,'amount':'900'}, {'id':2,'day':2,'amount':'400'},
                  {'id':3,'day':2,'amount':'500'}, {'id':4,'day':2,'amount':'70'},
                  {'id':5,'day':2,'memo':'absent','amount':'33'}]
        s=snapshot(ids=[1,2,3,4,5],universe=universe);ts=s['transfers']
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory);home=folder/'warehouse';path=save(folder,s)
            load_snapshot(home,path)
            output=lambda:json.loads((home/'latest.json').read_text())
            self.assertEqual({r['role'] for r in output()['spend']['payments']},{'unknown'})
            with connect(home) as db:raw=db.execute('SELECT * FROM raw.transfers ORDER BY transfer_id').fetchall()
            labels=[assertion(ts[0],'fund','role','funding',evidence_level='user-reported'),
                    assertion(ts[1],'charge','role','customer_charge'),
                    assertion(ts[2],'settle','role','provider_settlement'),
                    assertion(ts[2],'tool','tool','synthetic_search')]
            ingest_assertions(home,labels);out=output()
            by_role={r['role']:r for r in out['spend']['daily']}
            self.assertEqual({k:int(v['amount_atomic']) for k,v in by_role.items()},
                             {'funding':900,'customer_charge':400,'provider_settlement':500,'unknown':70})
            self.assertEqual(by_role['funding']['role_evidence_level'],'user-reported')
            self.assertEqual(by_role['provider_settlement']['tool'],'synthetic_search')
            self.assertEqual(by_role['provider_settlement']['transaction_count'],1)
            self.assertFalse(out['spend']['valuation']['available'])
            before=(home/'latest.json').read_bytes();ingest_assertions(home,labels);load_snapshot(home,path)
            self.assertEqual((home/'latest.json').read_bytes(),before)
            load_snapshot(home,save(folder,snapshot(ids=[2,3],universe=universe,acquiredAt='2026-02-03T00:00:00Z')))
            self.assertEqual(output()['spend'],out['spend'])
            ingest_assertions(home,[assertion(ts[2],'tool-fix','tool','synthetic_extract',supersedes_id='tool')])
            self.assertEqual(next(r for r in output()['spend']['payments'] if r['role']=='provider_settlement')['tool'],'synthetic_extract')
            ingest_assertions(home,[assertion(ts[2],'retract-role','role',None,supersedes_id='settle')])
            corrected=next(r for r in output()['spend']['payments'] if r['tool']=='synthetic_extract')
            self.assertEqual(corrected['role'],'unknown')
            self.assertEqual(corrected['role_assertion_id'],'retract-role')
            self.assertEqual(sum(int(r['amount_atomic']) for r in output()['spend']['daily']),1870)
            with connect(home) as db:self.assertEqual(db.execute('SELECT * FROM raw.transfers ORDER BY transfer_id').fetchall(),raw)

    def test_atomic_submission_conflicts_mode_and_recovery(self):
        s=snapshot(ids=[1,2]);t=s['transfers'][0]
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory);home=folder/'warehouse';load_snapshot(home,save(folder,s))
            a=assertion(t,'role','role','provider_settlement',evidence_level='model-inferred',confidence='low')
            for invalid in [dict(a,synthetic=False),dict(a,evidence_level='chain-verified'),dict(a,confidence='reported'),
                            dict(a,attribute='purpose'),dict(a,value='paid_top_up'),dict(a,value=None),
                            dict(a,transfer_id='4217:0x'+'f'*64+':0')]:
                with self.assertRaises(ValueError):ingest_assertions(home,[invalid])
            with self.assertRaises(ValueError):ingest_assertions(home,[a,dict(a,value='funding')])
            with connect(home) as db:self.assertEqual(db.execute('SELECT count(*) FROM raw.payment_assertions').fetchone()[0],0)
            before=(home/'latest.json').read_bytes()
            with patch('analytics.snapshots.publish',side_effect=RuntimeError('synthetic publish failure')):
                with self.assertRaises(RuntimeError):ingest_assertions(home,[a])
            self.assertEqual((home/'latest.json').read_bytes(),before)
            with connect(home) as db:self.assertEqual(db.execute('SELECT status FROM raw.payment_assertions').fetchone()[0],'pending')
            resume(home);out=json.loads((home/'latest.json').read_text())
            self.assertEqual(next(r for r in out['spend']['daily'] if r['role']=='provider_settlement')['role_confidence'],'low')
            with self.assertRaises(ValueError):ingest_assertions(home,[dict(a,assertion_id='conflict')])
            with self.assertRaises(ValueError):ingest_assertions(home,[dict(a,assertion_id='early',supersedes_id='role',recorded_at='2026-01-01T00:00:00Z')])
            self.assertIsNone(resume(home))

    def test_publication_rejects_context_role_and_metric_corruption(self):
        s=snapshot(ids=[1]);t=s['transfers'][0]
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory);home=folder/'warehouse';load_snapshot(home,save(folder,s))
            ingest_assertions(home,[assertion(t,'tool','tool','synthetic_search')])
            before=(home/'latest.json').read_bytes()
            mutations=["UPDATE raw.payment_context SET recipient='4217:wrong'",
                       'UPDATE raw.payment_context SET event_timestamp=event_timestamp+1',
                       "UPDATE tempo.payment_facts SET role='customer_charge'",
                       "UPDATE tempo.payment_facts SET tool='wrong'",
                       'UPDATE tempo.daily_spend SET transaction_count=transaction_count+1',
                       "UPDATE raw.payment_assertions SET source='changed'",
                       'UPDATE tempo.daily_spend SET amount_atomic=amount_atomic+1']
            for mutation in mutations:
                with connect(home) as db:
                    db.execute('BEGIN')
                    if mutation.startswith('UPDATE tempo.'):
                        model, assignment = mutation[len('UPDATE tempo.'):].split(' SET ')
                        column, value = assignment.split('=', 1)
                        db.execute(f'CREATE TEMP TABLE saved AS SELECT * FROM tempo.{model}')
                        db.execute(f'CREATE OR REPLACE VIEW tempo.{model} AS SELECT * REPLACE ({value} AS {column}) FROM saved')
                    else:
                        db.execute(mutation)
                    with patch('analytics.workflow.connect') as mocked:
                        mocked.return_value.__enter__.return_value = db
                        with self.assertRaisesRegex(ValueError,'Payment attribution audit failed'):
                            publish(home)
                    db.execute('ROLLBACK')
                self.assertEqual((home/'latest.json').read_bytes(),before)
            publish(home)
            self.assertEqual((home/'latest.json').read_bytes(),before)

    def test_existing_snapshot_store_migrates_without_reacquisition(self):
        s=snapshot(ids=[1])
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory);home=folder/'warehouse';path=save(folder,s);load_snapshot(home,path)
            original=json.loads((home/'latest.json').read_text())
            with connect(home) as db:
                for table in ('payment_context','payment_assertions','attribution_state'):
                    db.execute('DROP TABLE raw.'+table)
            load_snapshot(home,path)
            self.assertEqual(json.loads((home/'latest.json').read_text()),original)
