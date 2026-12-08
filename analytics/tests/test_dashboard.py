import copy
import json
import tempfile
import unittest
from pathlib import Path

from analytics.dashboard import project, load_dashboard
from analytics.dashboard_demo import build
from analytics.attribution import ingest_assertions
from analytics.tests.test_attribution import assertion
from analytics.tests.test_snapshots import save
from analytics.snapshots import load_snapshot


class DashboardTests(unittest.TestCase):
    def test_mixed_origins_projection_replay_correction_and_privacy(self):
        with tempfile.TemporaryDirectory() as directory:
            home=Path(directory)/'warehouse'; data=build(home)
            pub=json.loads((home/'latest.json').read_text())
            self.assertEqual(len(data['payments']),4)
            self.assertEqual(data['coverage']['selfTransfersExcluded'],1)
            self.assertEqual(sum(int(p['amount']) for p in data['payments']),14000000)
            for allocation in data['allocations']:
                if allocation['historyComplete']:
                    self.assertEqual(allocation['historyEvidence']['basis'],'operator-reported')
                    self.assertTrue(allocation['historyEvidence']['sourceRef'])
                    self.assertEqual(allocation['membershipEvidence'][0]['validFrom'],'2026-01-01')
            self.assertTrue(all(c['membershipEvidence'] for c in data['credits']))
            charges={p['id'] for p in data['payments'] if p['role']=='customer_charge'}
            amounts={}
            for a in data['allocations']:
                if a['payment'] in charges:
                    key=(a['origin'],a['evidence']['basis'])
                    amounts[key]=amounts.get(key,0)+int(a['amount'])
            self.assertEqual(amounts,{('free_credit','operator-reported'):5000000,
                ('paid_reported','user-reported'):3000000,('paid_reported','operator-reported'):1000000,
                ('paid_inferred','model-inferred'):500000})
            encoded=json.dumps(data)
            for p in pub['spend']['payments']:
                self.assertNotIn(p['payer'],encoded)
                self.assertNotIn(p['transfer_id'],encoded)
                if p['role_source']:self.assertNotIn(p['role_source'],encoded)
            self.assertNotIn('rawEvidence',encoded)
            self.assertNotIn('synthetic wallet register',encoded)
            self.assertNotIn('synthetic complete ledger and opening balance',encoded)
            # Exact snapshot replay and a different observation of overlapping receipts.
            snap=json.loads(next((home/'snapshots').glob('*.json')).read_text())
            load_snapshot(home,save(Path(directory),snap))
            self.assertEqual(load_dashboard(home),data)
            changed=copy.deepcopy(snap); changed['acquiredAt']='2026-02-03T00:00:00Z'
            load_snapshot(home,save(Path(directory),changed))
            after=load_dashboard(home)
            self.assertEqual(after['payments'],data['payments'])
            self.assertEqual(after['allocations'],data['allocations'])
            a=next(a for a in pub['spend']['assertion_history'] if a['attribute']=='tool')
            t=next(t for t in snap['transfers'] if t['id']==a['transfer_id'])
            ingest_assertions(home,[assertion(t,'corrected-tool','tool','synthetic_corrected',supersedes_id=a['assertion_id'])])
            corrected=load_dashboard(home)
            self.assertIn('synthetic_corrected',{p['tool'] for p in corrected['payments']})
            self.assertEqual(sum(int(p['amount']) for p in corrected['payments']),14000000)
            # Expired-rule evidence and disagreements survive projection, without raw source text.
            forged=copy.deepcopy(pub)
            forged['wallet_funding']['funding']['rows'][0]['mintInference']={
                'conflictsWithExplicitPurpose':True,'reason':'outside-rule-validity','ruleVersion':1}
            credit=project(forged,'test')['credits'][0]
            self.assertTrue(credit['inferenceConflict'])
            self.assertEqual(credit['ruleReason'],'outside-rule-validity')
            forged['wallet_funding']['funding']['rows'][0]['walletAssertions'][0].update(
                evidenceLevel='model-inferred',confidence='low')
            wallet_evidence=project(forged,'test')['credits'][0]['membershipEvidence'][0]
            self.assertEqual((wallet_evidence['basis'],wallet_evidence['confidence']),('model-inferred','low'))
            # Missing provenance becomes unknown rather than disappearing from amounts.
            forged['wallet_funding']=None
            unknown=project(forged,'test')
            self.assertEqual({a['origin'] for a in unknown['allocations']},{'unknown'})
            self.assertEqual(sum(int(a['amount']) for a in unknown['allocations']),14000000)
            (home/'latest.json').write_text('{}')
            with self.assertRaises((ValueError,FileNotFoundError)):load_dashboard(home)

    def test_live_requires_private_and_source_mode_is_not_coerced(self):
        import hashlib
        with tempfile.TemporaryDirectory() as directory:
            home=Path(directory);(home/'publications').mkdir()
            content=json.dumps({'synthetic':False}).encode();digest=hashlib.sha256(content).hexdigest()
            (home/'latest.json').write_bytes(content);(home/'publications'/f'{digest}.json').write_bytes(content)
            with self.assertRaisesRegex(ValueError,'--private'):load_dashboard(home)
        with self.assertRaises(ValueError):project({'schema_version':2,'synthetic':'false'},'test')
