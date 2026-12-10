"""Independent synthetic oracles for public intraday and nominal USD aggregates."""
import copy
import json
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

from analytics.public_site import public_aggregates
from analytics.tokens import validate_registry

ROOT = Path(__file__).resolve().parents[2]
USDC = '4217:0x20c000000000000000000000b9537d11c60e8b50'
MACH = '4217:0x20c000000000000000000000f37de3740adec032'


def source():
    def p(id, token, amount, stamp, tx='same-transaction', payer='same-payer'):
        return dict(id=id,token=token,amount=amount,timestamp=stamp,date=stamp[:10],
                    transaction=tx,payer=payer,recipient='one-recipient')
    return dict(schemaVersion=1,synthetic=True,coverage=dict(acquiredFrom=None,acquiredThrough=None),payments=[
        p('a',USDC,'1000001','2026-01-01T23:59:59Z'),
        p('b',MACH,'2000000','2026-01-01T23:59:01Z'),
        p('c',USDC,'3000000','2026-01-02T00:00:00Z','another-transaction'),
        p('d','unknown-token','999999999999999999999999','2026-01-02T00:00:01Z','unknown-transaction','other-payer')])


class PublicUsageTests(unittest.TestCase):
    def test_exact_usd_union_unknown_and_intraday_boundary(self):
        result=public_aggregates(source()); all=result['windows'][0]['cells'][0]
        self.assertEqual(result['schemaVersion'],3)
        self.assertEqual((all['amountAtomic'],all['movements'],all['transactions'],all['payerAddresses']),('6000001',4,3,2))
        self.assertEqual((all['valuedMovements'],all['unvaluedMovements']),(3,1))
        minute=all['series']['minute']; hour=all['series']['hour']
        self.assertEqual([r['period'] for r in minute],['2026-01-01T23:59:00Z','2026-01-02T00:00:00Z'])
        self.assertEqual([r['amountAtomic'] for r in minute],['3000001','3000000'])
        self.assertEqual([r['transactions'] for r in minute],[1,2])
        self.assertEqual([r['period'] for r in hour],['2026-01-01T23:00:00Z','2026-01-02T00:00:00Z'])
        self.assertEqual(next(t for t in result['tokens'] if t['symbol']=='MACH')['usdBasis'],'credit-face-value')
        encoded=json.dumps(result)
        for p in source()['payments']:
            for key in ('id','transaction','payer','recipient','token','timestamp'):
                # Exact bucket timestamps may match a source's second-zero timestamp;
                # identifiers and the raw timestamp field are never exported.
                if key not in ('id','timestamp'):self.assertNotIn(p[key],encoded)
        self.assertNotIn('"timestamp"',encoded)

    def test_distinct_cross_decimal_tokens_preserve_exact_amount(self):
        data=source();data['payments']=data['payments'][:2]
        data['payments'][0].update(token='4217:first',amount='9007199254740993')
        data['payments'][1].update(token='4217:second',amount='7')
        registry={('4217','first'):dict(symbol='A',decimals=18,usdPeg='1',usdBasis='stablecoin-peg'),
                  ('4217','second'):dict(symbol='B',decimals=6,usdPeg='1',usdBasis='stablecoin-peg')}
        with patch('analytics.public_site.approved_tokens',return_value=registry):
            result=public_aggregates(data)
        self.assertEqual(result['tokens'][0]['decimals'],18)
        all=result['windows'][0]['cells'][0]
        self.assertEqual(all['amountAtomic'],'9014199254740993')
        self.assertEqual(all['transactions'],1)
        self.assertEqual(all['payerAddresses'],1)

    def test_missing_timestamp_is_unavailable_not_midnight_and_limits_are_strict(self):
        data=source();data['payments'][0].pop('timestamp')
        all=public_aggregates(data)['windows'][0]['cells'][0]
        self.assertIsNone(all['series']['minute']);self.assertIsNone(all['series']['hour'])
        self.assertEqual(len(all['series']['day']),2)
        for end,minute,hour in [('2026-01-30',True,True),('2026-01-31',False,True),('2027-01-01',False,False)]:
            data=source();data['payments'][-1].update(date=end,timestamp=end+'T00:00:01Z')
            all=public_aggregates(data)['windows'][0]['cells'][0]
            self.assertEqual(all['series']['minute'] is not None,minute)
            self.assertEqual(all['series']['hour'] is not None,hour)
        bad=source();bad['payments'][0]['timestamp']='2026-01-02T23:59:59Z'
        with self.assertRaisesRegex(ValueError,'timestamp/date mismatch'):public_aggregates(bad)
        bad=source();bad['payments'][0]['timestamp']='2026-01-01T23:59:59'
        with self.assertRaisesRegex(ValueError,'timezone'):public_aggregates(bad)

    def test_registry_requires_complete_review_and_correct_asset_basis(self):
        registry=json.loads((ROOT/'data/token-registry.json').read_text())
        validate_registry(registry)
        for mutate in [lambda t:t.update(usdPeg='2'),lambda t:t.update(usdBasis='market'),
                       lambda t:t.update(usdSources=[]),lambda t:t.pop('usdReviewedAt'),
                       lambda t:t.update(usdBasis='credit-face-value')]:
            bad=copy.deepcopy(registry);mutate(bad['tokens'][0])
            with self.assertRaises(ValueError):validate_registry(bad)

    def test_independent_v3_guard_rejects_false_usd_and_intraday_claims(self):
        script="""
import{deployStatic}from'./deploy/cloudflare-static.mjs';import{readFileSync}from'node:fs';
const data=JSON.parse(readFileSync(0,'utf8'));
async function check(d,valid){
 const paths=['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'];
 const files=Object.fromEntries(paths.map(p=>[p,{base64:Buffer.from(p==='/public-data.json'?JSON.stringify(d):'synthetic').toString('base64')}]));
 let contacted=false;
 try{await deployStatic(async()=>{contacted=true;throw Error('stop');},()=>{throw Error('fetch');},'ACCOUNT','synthetic',{files});}
 catch(e){if(valid?(!contacted||e.message!=='stop'):(contacted||!e.message.includes('public aggregate contract')))throw e;}
 if(contacted!==valid)throw Error('wrong outcome');
}
await check(data,true);
for(const mutate of [
 d=>d.windows[0].cells[0].amountAtomic='99999999',
 d=>d.windows[0].cells[0].unvaluedMovements=0,
 d=>d.windows[0].cells[0].transactions=4,
 d=>d.windows[0].cells[0].series.minute[0].period='2026-01-01T23:59:59Z',
 d=>d.windows[0].cells[0].series.hour[0].period='2026-01-01T23:59:00Z',
 d=>d.tokens[0].decimals=5,
 d=>d.tokens[1].usdPeg='2',
 d=>d.windows[0].cells[0].series.minute[0].payer='PRIVATE',
 d=>d.valuation.marketPrice=true
]){const changed=structuredClone(data);mutate(changed);await check(changed,false);}
"""
        subprocess.run(['node','--input-type=module','-e',script],cwd=ROOT,input=json.dumps(public_aggregates(source())),text=True,capture_output=True,check=True)

    def test_guard_rejects_service_reassignment_between_equal_periods(self):
        from analytics.tests.test_public_catalog_site import catalog
        from analytics.catalog import fingerprint
        data=source();data['payments']=data['payments'][:2]
        data['payments'][0].update(amount='1000000',serverFingerprint=fingerprint('search.example'))
        data['payments'][1].update(amount='1000000',date='2026-01-02',timestamp='2026-01-02T00:00:00Z',serverFingerprint=fingerprint('gateway.example'))
        script="""
import{deployStatic}from'./deploy/cloudflare-static.mjs';import{readFileSync}from'node:fs';
const d=JSON.parse(readFileSync(0,'utf8'));
async function check(valid){
 const files=Object.fromEntries(['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'].map(p=>[p,{base64:Buffer.from(p==='/public-data.json'?JSON.stringify(d):'synthetic').toString('base64')}]));
 let contacted=false;try{await deployStatic(async()=>{contacted=true;throw Error('stop');},()=>{},'ACCOUNT','synthetic',{files})}
 catch(e){if(valid?(!contacted||e.message!=='stop'):(contacted||!e.message.includes('public aggregate contract')))throw e;}
 if(contacted!==valid)throw Error('wrong outcome');
}
await check(true);
const rows=d.windows[0].cells[0].series.day;
[rows[0].serviceBreakdown[0].service,rows[1].serviceBreakdown[0].service]=[rows[1].serviceBreakdown[0].service,rows[0].serviceBreakdown[0].service];
// Window totals, period totals and each service's window sum still reconcile.
// Only independent native-token vs all-token per-period identity catches this.
await check(false);
"""
        subprocess.run(['node','--input-type=module','-e',script],cwd=ROOT,input=json.dumps(public_aggregates(data,catalog())),text=True,capture_output=True,check=True)

    def test_export_resource_budgets_fail_closed(self):
        for name,limit in [('MAX_SERIES_ROWS',1),('MAX_EXPORT_BYTES',1)]:
            with patch('analytics.public_site.'+name,limit):
                with self.assertRaisesRegex(ValueError,'budget exceeded'):public_aggregates(source())
