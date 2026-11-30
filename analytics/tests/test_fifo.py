import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from analytics.attribution import ingest_assertions
from analytics.funding import build_report
from analytics.fifo import allocate
from analytics.funding_workflow import ingest_policy
from analytics.tests.test_attribution import assertion
from analytics.tests.test_funding import config, ADDRESS
from analytics.tests.test_tokens import registry,TOKEN
from analytics.tests.test_snapshots import snapshot,save
from analytics.snapshots import load_snapshot
from analytics.workflow import connect,resume


def example():
    universe=[dict(id=1,day=1,movement='mint',amount='500'),dict(id=2,day=2,movement='mint',amount='300'),
              dict(id=3,day=3,movement='mint',amount='200'),dict(id=4,day=4,movement='mint',amount='100'),
              dict(id=5,day=5,payer=ADDRESS,recipient='0x'+'3'*40,amount='850'),
              dict(id=6,day=6,payer=ADDRESS,recipient='0x'+'3'*40,amount='250')]
    s=snapshot(ids=[1,2,3,4,5,6],universe=universe);cfg=config()
    purposes=['free_credit','paid_top_up','paid_top_up','refund','service_payment','withdrawal']
    cfg['labels']=[dict(id='purpose-'+str(i),transferId=t['id'],field='purpose',value=purposes[i],
                       recordedAt='2026-02-01T00:00:00Z',evidenceLevel='model-inferred' if i==2 else 'user-reported' if i==1 else 'operator-reported',
                       confidence='low' if i==2 else 'reported',source='synthetic independent funding record') for i,t in enumerate(s['transfers'])]
    openings=[dict(chainId='4217',wallet=ADDRESS,token=TOKEN,asOf='2026-01-01T00:00:00Z',amountAtomic='0',historyComplete=True,
                   evidenceLevel='operator-reported',source='synthetic complete ledger and opening balance')]
    policy=dict(policy_id='synthetic-funding-v1',recorded_at='2026-02-02T00:00:00Z',supersedes_id=None,synthetic=True,
                assertions=cfg,registry=registry(),mint_rule=None,openings=openings)
    return s,policy


class FifoTests(unittest.TestCase):
    def test_mixed_origins_withdrawal_refund_and_incomplete_history(self):
        s,p=example();report=build_report([s],p['assertions'],p['registry']);out=allocate(report,p['openings'])
        first=[(a['origin'],a['amountAtomic']) for a in out['allocations'] if a['transferId']==s['transfers'][4]['id']]
        self.assertEqual(first,[('free_credit','500'),('paid_reported','300'),('paid_inferred','50')])
        last=[(a['origin'],a['amountAtomic']) for a in out['allocations'] if a['purpose']=='withdrawal']
        self.assertEqual(last,[('paid_inferred','150'),('unknown','100')])
        self.assertEqual(next(a for a in out['allocations'] if a['origin']=='paid_reported')['evidenceLevel'],'user-reported')
        self.assertTrue(all(int(l['remainingAtomic'])==0 for l in out['lots']))
        partial=allocate(report,[])
        self.assertEqual({a['origin'] for a in partial['allocations']},{'unknown'})
        bad=copy.deepcopy(report);bad['rows'][0]['transfer']['amountAtomic']='1'
        with self.assertRaisesRegex(ValueError,'balance deficit'):allocate(bad,p['openings'])
        # Cross-token inflow candidates never become new paid funding automatically.
        report['rows'][1]['crossTokenFlowCandidate']=True
        self.assertEqual(allocate(report,p['openings'])['lots'][1]['origin'],'unknown')

    def test_internal_transfer_preserves_lot_lineage_and_fee_consumes_balance(self):
        s,p=example();r=build_report([s],p['assertions'],p['registry'])
        r['rows']=r['rows'][:3]+[r['rows'][4]]
        r['rows'][-1]['direction']='internal'
        r['rows'][-1]['walletAssertions'].append(dict(r['rows'][-1]['walletAssertions'][0],address='0x'+'3'*40))
        out=allocate(r,p['openings'])
        received=[l for l in out['lots'] if l['wallet']=='0x'+'3'*40]
        self.assertEqual([(l['origin'],l['amountAtomic']) for l in received],[('free_credit','500'),('paid_reported','300'),('paid_inferred','50')])
        self.assertTrue(all(l['parentLotId'] for l in received))
        r=build_report([s],p['assertions'],p['registry']);r['rows'][-1]['classification']['purpose']='fee'
        self.assertEqual(sum(int(a['amountAtomic']) for a in allocate(r,p['openings'])['allocations'] if a['purpose']=='fee'),250)
        r['rows'][-1]['transfer']['blockNumber']=r['rows'][-2]['transfer']['blockNumber']
        with self.assertRaisesRegex(ValueError,'ordering'):allocate(r,p['openings'])

    def test_same_block_order_token_isolation_and_unknown_opening(self):
        s,p=example();r=build_report([s],p['assertions'],p['registry'])
        credit=copy.deepcopy(r['rows'][0]);debit=copy.deepcopy(r['rows'][4])
        debit['transfer'].update(blockNumber=credit['transfer']['blockNumber'],logIndex='2',amountAtomic='400')
        r['rows']=[debit,credit]  # Input order must not decide allocation order.
        out=allocate(r,p['openings'])
        self.assertEqual([(a['origin'],a['amountAtomic']) for a in out['allocations']],[('free_credit','400')])
        opening=copy.deepcopy(p['openings']);opening[0]['amountAtomic']='100'
        out=allocate(r,opening)
        self.assertEqual([(a['origin'],a['amountAtomic']) for a in out['allocations']],[('unknown','100'),('free_credit','300')])
        credit['transfer']['token']='0x20c0'+'f'*36
        with self.assertRaisesRegex(ValueError,'balance deficit'):
            allocate(r,p['openings'])  # A different token cannot cover this debit.
        credit['transfer']['token']=TOKEN
        credit['transfer']['blockNumber']=str(int(debit['transfer']['blockNumber'])+1)
        with self.assertRaisesRegex(ValueError,'balance deficit'):
            allocate(r,p['openings'])  # Future credits cannot retroactively fund it.

    def test_self_transfer_does_not_reorder_lots_or_create_spending(self):
        universe=[dict(id=1,day=1,movement='mint',amount='500'),
                  dict(id=2,day=2,movement='mint',amount='300'),
                  dict(id=3,day=3,payer=ADDRESS,recipient=ADDRESS,amount='400'),
                  dict(id=4,day=4,payer=ADDRESS,recipient='0x'+'3'*40,amount='400')]
        s=snapshot(ids=[1,2,3,4],universe=universe)
        _,p=example();p['assertions']['labels']=p['assertions']['labels'][:2]
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory);home=folder/'warehouse'
            load_snapshot(home,save(folder,s));ingest_policy(home,p)
            fifo=json.loads((home/'latest.json').read_text())['wallet_funding']['fifo']
            self.assertEqual([(a['transferId'],a['origin'],a['amountAtomic']) for a in fifo['allocations']],
                             [(s['transfers'][3]['id'],'free_credit','400')])
            self.assertEqual([(l['origin'],l['remainingAtomic']) for l in fifo['lots']],
                             [('free_credit','100'),('paid_reported','300')])

    def test_membership_gap_cannot_support_complete_fifo_history(self):
        _,p=example()
        s=snapshot(ids=[1,2,3,4],universe=[dict(id=1,day=1,movement='mint',amount='100'),
            dict(id=2,day=2,movement='mint',amount='500'),
            dict(id=3,day=3,payer=ADDRESS,recipient='0x'+'3'*40,amount='100'),
            dict(id=4,day=5,payer=ADDRESS,recipient='0x'+'3'*40,amount='100')])
        cfg=p['assertions'];cfg['labels']=cfg['labels'][:2]
        cfg['wallets'][0]['validTo']='2026-01-03'
        cfg['wallets'].append(dict(cfg['wallets'][0],id='wallet-return',validFrom='2026-01-05',validTo=None))
        report=build_report([s],cfg,p['registry'])
        with self.assertRaisesRegex(ValueError,'membership coverage'):
            allocate(report,p['openings'])
        # Adjacent intervals cover the same continuous history and are accepted.
        cfg['wallets'][1]['validFrom']='2026-01-03'
        self.assertEqual([a['origin'] for a in allocate(build_report([s],cfg,p['registry']),p['openings'])['allocations']],['free_credit','paid_reported'])
        # An incomplete opening remains conservative even with the gap.
        cfg['wallets'][1]['validFrom']='2026-01-05'
        p['openings'][0]['historyComplete']=False
        self.assertEqual({a['origin'] for a in allocate(build_report([s],cfg,p['registry']),p['openings'])['allocations']},{'unknown'})

    def test_policy_sqlmesh_publication_replay_correction_and_recovery(self):
        s,p=example()
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory);home=folder/'warehouse';path=save(folder,s);load_snapshot(home,path)
            ingest_assertions(home,[assertion(s['transfers'][4],'customer','role','customer_charge'),
                                    assertion(s['transfers'][4],'tool','tool','synthetic_search')])
            ingest_policy(home,p)
            output=lambda:json.loads((home/'latest.json').read_text())
            out=output()['wallet_funding'];a=[r for r in out['allocated_spend'] if r['role']=='customer_charge']
            self.assertEqual({r['funding_origin']:int(r['amount_atomic']) for r in a},{'free_credit':500,'paid_reported':300,'paid_inferred':50})
            self.assertEqual({r['tool'] for r in a},{'synthetic_search'})
            before=(home/'latest.json').read_bytes();ingest_policy(home,p);load_snapshot(home,path)
            self.assertEqual((home/'latest.json').read_bytes(),before)
            fixed=copy.deepcopy(p);fixed.update(policy_id='synthetic-funding-v2',supersedes_id=p['policy_id'])
            fixed['assertions']['labels'][2].update(value='free_credit',evidenceLevel='operator-reported',confidence='reported')
            with patch('analytics.snapshots.publish',side_effect=RuntimeError('synthetic failure')):
                with self.assertRaises(RuntimeError):ingest_policy(home,fixed)
            self.assertEqual((home/'latest.json').read_bytes(),before)
            resume(home);current=output()['wallet_funding']
            self.assertNotIn('paid_inferred',{a['funding_origin'] for a in current['allocated_spend']})
            self.assertEqual(sum(int(a['amount_atomic']) for a in current['allocated_spend']),1100)
            with connect(home) as db:self.assertEqual(db.execute('SELECT count(*) FROM raw.funding_policies').fetchone()[0],2)
            published=(home/'latest.json').read_bytes()
            with connect(home) as db:
                db.execute('BEGIN')
                db.execute("UPDATE raw.funding_allocations SET funding_origin='paid_reported'")
                from analytics.workflow import publish
                with patch('analytics.workflow.connect') as mocked:
                    mocked.return_value.__enter__.return_value=db
                    with self.assertRaisesRegex(ValueError,'Funding typed allocation audit failed'):
                        publish(home)
                db.execute('ROLLBACK')
            self.assertEqual((home/'latest.json').read_bytes(),published)
            bad=copy.deepcopy(fixed);bad['synthetic']=False
            with self.assertRaises(ValueError):ingest_policy(home,bad)
