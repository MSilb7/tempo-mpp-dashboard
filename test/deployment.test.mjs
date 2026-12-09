import test from 'node:test';
import assert from 'node:assert/strict';
import {deployStatic} from '../deploy/cloudflare-static.mjs';

function publicData() {
  const totals = {amountAtomic:'50', movements:1, transactions:1, payerAddresses:1, recipientAddresses:1};
  const row = {period:'2026-01-05', ...totals};
  return {schemaVersion:1, release:'public-chain-aggregates-v1', synthetic:true,
    generatedAt:'2026-02-01T00:00:00Z',
    coverage:{start:'2026-01-05',end:'2026-01-05',completeForDays:false,acquiredFrom:null,acquiredThrough:null},
    tokens:[{id:'token-1',symbol:'SYN',decimals:6}],
    windows:[{id:'all',start:'2026-01-05',end:'2026-01-05',label:'All observed dates',
      cells:[{token:'token-1',...totals,series:{day:[row],week:[row],month:[{...row,period:'2026-01-01'}]}}]}]};
}

function bundle(data=publicData()) {
  const files = Object.fromEntries(['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'].map((path,i) => [path,{
    hash:String(i).repeat(32), size:1, type:'text/plain', base64:btoa(path === '/public-data.json' ? JSON.stringify(data) : 'x'),
  }]));
  return {files, headers:'/*\n  X-Robots-Tag: noindex'};
}

test('static deployment uses upload JWT only at the upload endpoint and returns no credentials', async () => {
  const calls = [];
  const request = async call => {
    calls.push(call);
    if (call.path.endsWith('assets-upload-session')) return {result:{jwt:'UPLOAD_SECRET',buckets:[['0'.repeat(32)]]}};
    if (call.method === 'PUT') {
      const metadata = JSON.parse(await call.body.get('metadata').text());
      assert.equal(metadata.assets.jwt, 'COMPLETE_SECRET');
      assert.equal(metadata.main_module, undefined);
      assert.equal(metadata.bindings, undefined);
      assert.equal(metadata.assets.config.not_found_handling, '404-page');
      return {success:true,result:{has_assets:true,deployment_id:'version'}};
    }
    assert.deepEqual(call.body,{enabled:true,previews_enabled:false});
    return {success:true};
  };
  const fetcher = async (url, options) => {
    assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/ACCOUNT/workers/assets/upload?base64=true');
    assert.equal(options.headers.Authorization,'Bearer UPLOAD_SECRET');
    assert.equal(await options.body.get('0'.repeat(32)).text(), btoa('x'));
    return {ok:true,json:async()=>({success:true,result:{jwt:'COMPLETE_SECRET'}})};
  };
  const result = await deployStatic(request,fetcher,'ACCOUNT','synthetic-site',bundle());
  assert.equal(result.success,true);
  assert.equal(calls.length,3);
  assert.ok(!JSON.stringify(result).includes('SECRET'));
});

test('failed asset upload cannot publish a new version', async () => {
  let calls=0;
  const request=async()=>{calls++;return {result:{jwt:'secret',buckets:[['0'.repeat(32)]]}};};
  await assert.rejects(deployStatic(request,async()=>({ok:false,status:500}),'ACCOUNT','synthetic-site',bundle()),/upload failed/);
  assert.equal(calls,1);
});

test('deployment rejects extra paths and private-preview payloads before any request', async () => {
  const request=async()=>assert.fail('Must not contact Cloudflare');
  const extra=bundle(); extra.files['/.env']=extra.files['/app.js'];
  await assert.rejects(deployStatic(request,request,'ACCOUNT','synthetic-site',extra),/Unexpected asset/);
  const privateData=bundle();privateData.files['/public-data.json'].base64=btoa(JSON.stringify({schemaVersion:1,synthetic:false,payments:[]}));
  await assert.rejects(deployStatic(request,request,'ACCOUNT','synthetic-site',privateData),/public aggregate contract/);
});


test('nested private fields and non-scalar metrics fail before any network request', async () => {
  const request=async()=>assert.fail('Must not contact Cloudflare');
  const mutations = [
    d => { d.coverage.sourceRef='synthetic-private-reference'; },
    d => { d.tokens[0].wallet='synthetic-private-wallet'; },
    d => { d.windows[0].payments=[]; },
    d => { d.windows[0].cells[0].sourceRef='synthetic-private-reference'; },
    d => { d.windows[0].cells[0].series.day[0].payer='synthetic-private-wallet'; },
    d => { d.windows[0].cells[0].movements={private:'synthetic-secret'}; },
    d => { d.windows[0].label='synthetic private workflow'; },
    d => { d.windows[0].cells[0].series.day[0].amountAtomic='50 synthetic-secret'; },
  ];
  for (const mutate of mutations) {
    const data=publicData(); mutate(data);
    await assert.rejects(deployStatic(request,request,'ACCOUNT','synthetic-site',bundle(data)),/public aggregate contract/);
  }
});

function attributedData() {
  const d=publicData(), now=new Date().toISOString();
  d.schemaVersion=2;d.release='public-service-aggregates-v2';d.generatedAt=now;
  d.serviceAttribution={schemaVersion:1,method:'public-catalog-memo-v1',evidence:'model-inferred',
    confidence:'unverified-memo',historicalValidity:'unverified',
    catalog:{source:'https://mpp.dev/api/services',observedAt:now,snapshotSha256:'a'.repeat(64),maxAgeDays:7},
    services:[{id:'service-1',label:'Example Search',status:'resolved'},
      {id:'service-2',label:'Unknown service',status:'unknown'}]};
  const group=(service,payers)=>({service,amountAtomic:'50',movements:2,transactions:1,payerAddresses:payers,recipientAddresses:1});
  const row=period=>({period,amountAtomic:'100',movements:4,transactions:2,payerAddresses:2,recipientAddresses:1,
    serviceBreakdown:[group('service-1',2),group('service-2',1)]});
  const aggregate={amountAtomic:'200',movements:8,transactions:4,payerAddresses:2,recipientAddresses:1,
    serviceBreakdown:[{...group('service-1',2),amountAtomic:'100',movements:4,transactions:2},
      {...group('service-2',1),amountAtomic:'100',movements:4,transactions:2}]};
  d.coverage.start='2026-01-06';d.coverage.end='2026-01-13';
  d.windows=[{id:'all',start:d.coverage.start,end:d.coverage.end,label:'All observed dates',cells:[{
    token:'token-1',...aggregate,series:{day:[row('2026-01-06'),row('2026-01-13')],
      week:[row('2026-01-05'),row('2026-01-12')],month:[{period:'2026-01-01',...structuredClone(aggregate)}]}}]}];
  return d;
}

test('v2 permits overlapping distincts and calendar periods intersecting a partial window', async()=>{
  let contacted=false;
  const request=async()=>{contacted=true;throw Error('validated without upload');};
  await assert.rejects(deployStatic(request,request,'ACCOUNT','synthetic-site',bundle(attributedData())),/validated without upload/);
  assert.equal(contacted,true);
});

test('v2 rejects stale replay, invalid periods and impossible distinct counts before upload', async()=>{
  const mutations=[
    ['stale replay',d=>{d.generatedAt='2020-01-02T00:00:00Z';d.serviceAttribution.catalog.observedAt='2020-01-01T00:00:00Z';}],
    ['future catalog',d=>{d.generatedAt='2099-01-02T00:00:00Z';d.serviceAttribution.catalog.observedAt='2099-01-01T00:00:00Z';}],
    ['duplicate period',d=>{d.windows[0].cells[0].series.day[1].period='2026-01-06';}],
    ['unsorted periods',d=>{d.windows[0].cells[0].series.day.reverse();}],
    ['day outside window',d=>{d.windows[0].cells[0].series.day[1].period='2026-01-14';}],
    ['week not Monday',d=>{d.windows[0].cells[0].series.week[0].period='2026-01-06';}],
    ['week before window',d=>{d.windows[0].cells[0].series.week[0].period='2025-12-29';}],
    ['month not first',d=>{d.windows[0].cells[0].series.month[0].period='2026-01-02';}],
    ['month after window',d=>{d.windows[0].cells[0].series.month[0].period='2026-02-01';}],
    ['cell distinct below period',d=>{const c=d.windows[0].cells[0];c.payerAddresses=1;for(const g of c.serviceBreakdown)g.payerAddresses=1;}],
    ['cell distinct above period sum',d=>{const c=d.windows[0].cells[0];c.payerAddresses=5;for(const g of c.serviceBreakdown)g.payerAddresses=3;}],
    ['service distinct below period',d=>{d.windows[0].cells[0].serviceBreakdown[0].payerAddresses=1;}],
    ['service distinct above period sum',d=>{d.windows[0].cells[0].serviceBreakdown[1].payerAddresses=2;
      // This passes the day/week bounds but exceeds the one monthly service's exact count.
    }],
  ];
  for(const [name,mutate] of mutations) {
    const d=attributedData();mutate(d);let contacted=false;
    const request=async()=>{contacted=true;throw Error('unexpected request');};
    await assert.rejects(deployStatic(request,request,'ACCOUNT','synthetic-site',bundle(d)),/public aggregate contract/,name);
    assert.equal(contacted,false,name);
  }
});
