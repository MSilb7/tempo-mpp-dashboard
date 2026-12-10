"""Invented recipient concentration oracles; no acquired evidence."""
import copy
import json
import subprocess
import unittest
from analytics.catalog import fingerprint
from analytics.public_site import public_aggregates
from analytics.tests.test_public_catalog_site import catalog, ROOT
from analytics.tests.test_public_usage import USDC, MACH


def destination_source():
    rows = []
    def add(id, recipient, amount, day, tx=None, token=USDC, realm='missing.example', payer='payer-a'):
        rows.append(dict(id=id, recipient='4217:0x'+format(recipient,'040x'), amount=amount,
            date=f'2026-01-0{day}', timestamp=f'2026-01-0{day}T12:00:01Z', transaction=tx or id,
            payer=payer,token=token,serverFingerprint=fingerprint(realm)))
    add('a0',1,'10123456',1,tx='shared-a')
    add('a1',1,'20000001',2,payer='payer-b')
    add('b0',2,'8000000',1,tx='shared-b')
    add('b1',2,'1000000',1,tx='shared-b')
    for id,recipient,amount in [('c',3,'6000000'),('d',4,'4000000'),('e',5,'2000000'),('f',6,'1000000')]:add(id,recipient,amount,3)
    add('unvalued',2,'999',1,tx='shared-a',token='unreviewed-token')
    add('mach',2,'2000000',1,tx='shared-a',token=MACH)
    add('resolved',1,'5000000',2,realm='search.example')
    add('gateway',7,'3000000',3,realm='gateway.example')
    return dict(schemaVersion=1,synthetic=True,coverage=dict(acquiredFrom=None,acquiredThrough=None),payments=rows)


def destination_fixture():
    return public_aggregates(destination_source(),catalog(),include_destinations=True)


class PublicDestinationsTests(unittest.TestCase):
    def test_exact_recipient_partition_without_double_counting_or_private_labels(self):
        data=destination_source();out=public_aggregates(data,catalog(),include_destinations=True)
        all=out['windows'][0]['cells'][0]
        unknown=next(s['id'] for s in out['serviceAttribution']['services'] if s['status']=='unknown')
        group=next(g for g in all['serviceBreakdown'] if g['service']==unknown)
        self.assertEqual((all['amountAtomic'],all['movements'],all['transactions'],all['recipientAddresses']),('62123457',12,9,7))
        self.assertEqual((group['amountAtomic'],group['movements'],group['transactions'],group['recipientAddresses']),('54123457',10,7,6))
        a,b=group['destinations'][:2]
        self.assertEqual((a['amountAtomic'],a['transactions'],a['payerAddresses']),('30123457',2,2))
        self.assertEqual((b['amountAtomic'],b['movements'],b['transactions'],b['unvaluedMovements']),('11000000',4,2,1))
        self.assertEqual(sum(d['transactions'] for d in group['destinations']),8)  # One tx touches two recipients.
        self.assertNotIn('destinations',all['series']['hour'][0]['serviceBreakdown'][0])
        self.assertIn('destinations',all['series']['day'][0]['serviceBreakdown'][0])
        for p in data['payments']:p['tool']=p['walletOwner']=p['jobId']='PRIVATE'
        changed=public_aggregates(data,catalog(),include_destinations=True)
        self.assertNotIn('PRIVATE',json.dumps(changed))
        self.assertNotIn('payer-a',json.dumps(out));self.assertNotIn('shared-a',json.dumps(out))
        for w in out['windows']:
            for cell in w['cells']:
                for g in cell['serviceBreakdown']:
                    self.assertEqual(sum(int(d['amountAtomic']) for d in g['destinations']),int(g['amountAtomic']))
                    self.assertEqual(sum(d['movements'] for d in g['destinations']),g['movements'])

    def test_explicit_opt_in_and_canonical_chain_address_required(self):
        self.assertEqual(public_aggregates(destination_source(),catalog())['schemaVersion'],3)
        with self.assertRaisesRegex(ValueError,'catalog'):public_aggregates(destination_source(),include_destinations=True)
        for recipient in ['private-wallet','0x'+'1'*40,'4217:0x'+'G'*40,'0:0x'+'1'*40]:
            data=destination_source();data['payments'][0]['recipient']=recipient
            with self.assertRaisesRegex(ValueError,'public recipient'):public_aggregates(data,catalog(),include_destinations=True)
        data=destination_source();data['payments'][1]['recipient']='1:0x'+format(1,'040x')
        out=public_aggregates(data,catalog(),include_destinations=True)
        self.assertEqual(out['windows'][0]['cells'][0]['recipientAddresses'],8)

    def test_independent_guard_rejects_leaks_false_concentration_and_identity_swaps(self):
        script="""
import {deployStatic} from './deploy/cloudflare-static.mjs';import{readFileSync}from'node:fs';
const data=JSON.parse(readFileSync(0,'utf8'));
async function check(d,valid){
 const files=Object.fromEntries(['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'].map(p=>[p,{base64:Buffer.from(p==='/public-data.json'?JSON.stringify(d):'synthetic').toString('base64')}]));
 let contacted=false;
 try{await deployStatic(async()=>{contacted=true;throw Error('stop')},()=>{throw Error('fetch')},'ACCOUNT','synthetic',{files})}
 catch(e){if(valid?(!contacted||e.message!=='stop'):(contacted||!e.message.includes('public aggregate contract')))throw e;}
 if(contacted!==valid)throw Error('wrong outcome');
}
await check(data,true);
const unknown=data.serviceAttribution.services.find(s=>s.status==='unknown').id;
const group=d=>d.windows[0].cells[0].serviceBreakdown.find(g=>g.service===unknown);
for(const mutate of [
 d=>group(d).destinations[0].owner='PRIVATE',
 d=>group(d).destinations[0].amountAtomic='99999999',
 d=>group(d).destinations[0].address='private-wallet',
 d=>group(d).destinations[0].chainId=4217,
 d=>group(d).destinations[0].chainId='01',
 d=>group(d).destinations.push(group(d).destinations[0]),
 d=>delete group(d).destinations,
 d=>{const a=group(d).destinations;[a[0].address,a[1].address]=[a[1].address,a[0].address]},
 d=>d.windows[0].cells[0].series.day[0].serviceBreakdown.find(g=>g.service===unknown).destinations[0].transactions=0,
 d=>{d.schemaVersion=3;d.release='public-usage-aggregates-v3'}
]){const changed=structuredClone(data);mutate(changed);await check(changed,false)}
"""
        result=subprocess.run(['node','--input-type=module','-e',script],cwd=ROOT,input=json.dumps(destination_fixture()),text=True,capture_output=True)
        self.assertEqual(result.returncode,0,result.stderr)

if __name__=='__main__':print(json.dumps(destination_fixture()))
