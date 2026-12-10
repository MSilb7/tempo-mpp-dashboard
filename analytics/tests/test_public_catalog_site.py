"""Synthetic oracle for chain-only public attribution and release privacy."""
import copy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from analytics.catalog import canonical, fingerprint, normalize_catalog, sha
from analytics.public_site import load_public_projection, public_aggregates

ROOT = Path(__file__).resolve().parents[2]


def catalog():
    now = datetime.now(timezone.utc).isoformat()
    out = normalize_catalog({'version': 1, 'services': [
        dict(id='example', name='Example Search', realm='search.example', status='active'),
        dict(id='shared-a', name='Shared A', realm='gateway.example', status='active'),
        dict(id='shared-b', name='Shared B', realm='gateway.example', status='active')]}, now)
    return out | dict(snapshotSha256=sha(canonical(out)), maxAgeDays=7)


class PublicCatalogSiteTests(unittest.TestCase):
    def data(self):
        d = json.loads((ROOT / 'data/dashboard-demo.json').read_text())
        for p, realm in zip(d['payments'], ['search.example', 'gateway.example', 'missing.example', 'search.example']):
            p['serverFingerprint'] = fingerprint(realm)
        return d

    def test_partition_and_nonadditive_distincts_without_private_annotations(self):
        data, c = self.data(), catalog()
        out = public_aggregates(data, c)
        self.assertEqual(out['schemaVersion'], 3)
        self.assertEqual(out['serviceAttribution']['evidence'], 'model-inferred')
        services = {s['id']: s for s in out['serviceAttribution']['services']}
        cell = out['windows'][0]['cells'][1]
        groups = {services[g['service']]['status']: g for g in cell['serviceBreakdown']}
        self.assertEqual((groups['resolved']['amountAtomic'], groups['resolved']['movements']), ('10500000', 2))
        self.assertEqual((groups['shared_gateway']['amountAtomic'], groups['shared_gateway']['movements']), ('2500000', 1))
        self.assertEqual((groups['unknown']['amountAtomic'], groups['unknown']['movements']), ('1000000', 1))
        self.assertEqual(cell['payerAddresses'], 2)
        self.assertGreater(sum(g['payerAddresses'] for g in groups.values()), cell['payerAddresses'])
        changed = copy.deepcopy(data)
        for p in changed['payments']:
            p['tool'] = p['role'] = 'PRIVATE'; p['toolEvidence'] = {'jobId': 'PRIVATE'}
        changed['allocations'] = changed['credits'] = [{'secret': 'PRIVATE'}]
        other = public_aggregates(changed, c)
        out.pop('generatedAt'); other.pop('generatedAt')
        self.assertEqual(out, other)
        encoded = json.dumps(out)
        for p in data['payments']:
            for key in ['id','payer','recipient','transaction','serverFingerprint']:
                self.assertNotIn(p[key], encoded)
        self.assertNotIn('PRIVATE', encoded)

    def test_missing_memo_is_unknown_and_tokens_remain_separate(self):
        data = self.data()
        second = copy.deepcopy(data['payments'][0]); second.update(id='second-token', token='second-token', amount='9007199254740993')
        second.pop('serverFingerprint'); data['payments'].append(second)
        out = public_aggregates(data, catalog())
        cell = out['windows'][0]['cells'][2]
        self.assertEqual(cell['amountAtomic'], '9007199254740993')
        statuses = {s['id']: s['status'] for s in out['serviceAttribution']['services']}
        self.assertEqual(statuses[cell['serviceBreakdown'][0]['service']], 'unknown')
        self.assertEqual(len(cell['serviceBreakdown']), 1)

    def test_immutable_chain_projection_ignores_private_job_data(self):
        t = dict(id='synthetic-movement', chainId='4217', transactionHash='synthetic-tx',
                 payer='synthetic-payer', recipient='synthetic-recipient', token='synthetic-token',
                 timestamp='1767571200', amountAtomic='1', movement='transfer',
                 attribution=dict(status='mpp-v1', serverFingerprint=fingerprint('search.example')))
        publication = dict(schema_version=2, synthetic=True, population='positive-mpp-v1-tagged-transfers',
            transfer_evidence=[dict(transfer=t,included_in_mpp_metrics=True)],
            provenance=dict(acquired_from=None,acquired_through=None),
            spend={'assertion_history': [{'jobId':'PRIVATE','prompt':'PRIVATE'}]}, wallet_funding={'secret':'PRIVATE'})
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);(home/'publications').mkdir()
            def save(payload):
                b=json.dumps(payload).encode();(home/'latest.json').write_bytes(b)
                (home/'publications'/(hashlib.sha256(b).hexdigest()+'.json')).write_bytes(b)
            save(publication)
            result = load_public_projection(home)
            self.assertNotIn('PRIVATE',json.dumps(result))
            self.assertEqual(len(result['payments']),1)
            self.assertEqual(result['payments'][0]['serverFingerprint'],fingerprint('search.example'))
            publication['synthetic']=False;save(publication)
            with self.assertRaisesRegex(ValueError,'authorization'):load_public_projection(home)
            self.assertFalse(load_public_projection(home,True)['synthetic'])
            (home/'latest.json').write_text('{}')
            with self.assertRaises((ValueError,FileNotFoundError)):load_public_projection(home,True)

    def test_v2_independent_deploy_guard_accepts_and_rejects_partition_leaks(self):
        script = """
import {deployStatic} from './deploy/cloudflare-static.mjs';
import {readFileSync} from 'node:fs';
const data=JSON.parse(readFileSync(0,'utf8'));
const paths=['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'];
async function check(d,valid) {
 const files=Object.fromEntries(paths.map(p=>[p,{base64:Buffer.from(p==='/public-data.json'?JSON.stringify(d):'synthetic').toString('base64')}]));
 let contacted=false;
 try {await deployStatic(async()=>{contacted=true;throw Error('stop');},()=>{throw Error('unexpected');},'ACCOUNT','synthetic-site',{files});}
 catch(e){if(valid?(!contacted||e.message!=='stop'):(contacted||!e.message.includes('public aggregate contract')))throw e;}
 if(contacted!==valid)throw Error('wrong contract outcome');
}
await check(data,true);
for(const mutate of [
 d=>{d.windows[0].cells[0].serviceBreakdown[0].amountAtomic='1'},
 d=>{d.windows[0].cells[0].serviceBreakdown[0].jobId='PRIVATE'},
 d=>{d.windows[0].cells[0].series.day[0].serviceBreakdown[0].payer='PRIVATE'},
 d=>{d.serviceAttribution.catalog.source='https://private.example'},
 d=>{d.serviceAttribution.catalog.observedAt='2000-01-01T00:00:00Z'},
 d=>{d.serviceAttribution.services[0].status='confirmed'},
 d=>{d.windows[0].cells[0].serviceBreakdown.push(d.windows[0].cells[0].serviceBreakdown[0])}
]){const d=structuredClone(data);mutate(d);await check(d,false)}
"""
        subprocess.run(['node','--input-type=module','-e',script],cwd=ROOT,
                       input=json.dumps(public_aggregates(self.data(),catalog())),text=True,capture_output=True,check=True)

    def test_receipts_through_sqlmesh_catalog_export_overlap_and_catalog_restatement(self):
        from analytics.tests.test_snapshots import snapshot, save
        from analytics.snapshots import load_snapshot
        from analytics.catalog import normalize_catalog
        c = catalog()
        memo = lambda realm: '0xef1ed71201' + fingerprint(realm)[2:] + '00'*10 + '11'*7
        universe = [dict(id=1,day=1,amount='100',rawMemo=memo('search.example')),
                    dict(id=2,day=8,amount='200',rawMemo=memo('gateway.example')),
                    dict(id=3,day=15,amount='300',rawMemo=memo('new.example'))]
        with tempfile.TemporaryDirectory() as d:
            root = Path(d); home = root/'warehouse'
            first = snapshot(ids=[1,2],universe=universe)
            load_snapshot(home,save(root,first))
            before=(home/'latest.json').read_bytes()
            self.assertIsNone(load_snapshot(home,save(root,first)))
            self.assertEqual(before,(home/'latest.json').read_bytes())
            load_snapshot(home,save(root,snapshot(ids=[2,3],universe=universe)))
            projection=load_public_projection(home)
            out=public_aggregates(projection,c)
            cell=out['windows'][0]['cells'][1]
            self.assertEqual((cell['amountAtomic'],cell['movements']),('600',3))
            self.assertEqual(len(cell['series']['week']),3)
            self.assertEqual(sum(g['movements'] for g in cell['serviceBreakdown']),3)
            updated=normalize_catalog({'version':1,'services':c['entries'] + [
                dict(id='new',name='New Service',realm='new.example',status='active')]},c['observedAt'])
            updated.update(snapshotSha256=sha(canonical(updated)),maxAgeDays=7)
            revised=public_aggregates(projection,updated)
            self.assertNotIn('unknown',{s['status'] for s in revised['serviceAttribution']['services']})
            self.assertIn('New Service',{s['label'] for s in revised['serviceAttribution']['services']})
            for metric in ['amountAtomic','movements','transactions','payerAddresses','recipientAddresses']:
                self.assertEqual(cell[metric],revised['windows'][0]['cells'][1][metric])

    def test_acquisition_projection_is_allowlisted_and_cannot_overstate_receipts(self):
        from analytics.acquisition import SELECTION, COUNTS
        data=self.data()
        requested=[]
        for day in sorted({p['date'] for p in data['payments']} | {'2026-01-07'}):
            n=len({p['transaction'] for p in data['payments'] if p['date']==day})
            requested.append(dict(date=day,windowsRequested=2,windowsQueried=1 if n else 0,
                windowsComplete=0,candidatesDiscovered=n+1 if n else 0,receiptsVerified=n,
                receiptsPending=1 if n else 0,status='partial' if n else 'pending'))
        summary=dict(schemaVersion=1,method='bounded-memo-campaign-v1',manifestSha256='b'*64,
            updatedAt='2026-02-01T00:00:00Z',sourceKind='anonymous-public-rpc',tokenCount=1,fingerprintCount=1,
            requestedDays=requested,totals={k:sum(d[k] for d in requested) for k in COUNTS},
            scope='memo-selected-receipts',selection=SELECTION,completeForDays=False,
            chainCompletenessVerified=False,candidateCountIsLowerBound=True)
        data['coverage']['acquisition']=summary
        out=public_aggregates(data,catalog())
        self.assertEqual(out['coverage']['acquisition'],summary)
        self.assertNotIn('2026-01-07',{r['period'] for r in out['windows'][0]['cells'][1]['series']['day']})
        with self.assertRaisesRegex(ValueError,'v2'):public_aggregates(data)
        bad=copy.deepcopy(data);bad['coverage']['acquisition']['privateJob']='SECRET'
        with self.assertRaises(ValueError):public_aggregates(bad,catalog())
        bad=copy.deepcopy(data);bad['payments'][0]['token']='another-token'
        with self.assertRaisesRegex(ValueError,'tokens exceed'):public_aggregates(bad,catalog())
        bad=copy.deepcopy(data);bad['payments'][0]['date']='2026-01-04'
        with self.assertRaisesRegex(ValueError,'outside'):public_aggregates(bad,catalog())
        bad=copy.deepcopy(data);b=bad['coverage']['acquisition'];b['requestedDays'][0]['receiptsVerified']=0
        b['requestedDays'][0]['receiptsPending']+=1;b['totals']['receiptsVerified']-=1;b['totals']['receiptsPending']+=1
        with self.assertRaisesRegex(ValueError,'exceed'):public_aggregates(bad,catalog())
        # Actual Python campaign payload must also pass the independent JS guard.
        script="""import{deployStatic}from'./deploy/cloudflare-static.mjs';import{readFileSync}from'node:fs';
const data=readFileSync(0,'utf8'),files=Object.fromEntries(['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'].map(p=>[p,{base64:Buffer.from(p==='/public-data.json'?data:'synthetic').toString('base64')}]));
let reached=false;try{await deployStatic(async()=>{reached=true;throw Error('validated')},()=>{},'ACCOUNT','synthetic',{files})}catch(e){if(e.message!=='validated')throw e}if(!reached)throw Error('not validated');"""
        subprocess.run(['node','--input-type=module','-e',script],cwd=ROOT,input=json.dumps(out),text=True,capture_output=True,check=True)
