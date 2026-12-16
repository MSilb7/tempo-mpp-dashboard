import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignFixture} from './memo-campaign-fixtures.mjs';
import {tick,network} from '../edge/hourly.mjs';
import {classify} from '../edge/project.mjs';
import {build} from '../edge/build.mjs';

const H=3600000;
const policy={tokens:{},clients:{},servers:{},unknown:{key:'unknown',label:'Unknown service',status:'unknown'},
  missing:{key:'missing',label:'Missing app identity',status:'missing',source:null},registryDigest:'b'.repeat(64),
  catalog:{source:'https://mpp.dev/api/services',observedAt:new Date().toISOString(),snapshotSha256:'c'.repeat(64),maxAgeDays:7}};
class Bucket{
  store=new Map();
  async get(key){
    const item=this.store.get(key);
    if(!item)return null;
    return Object.assign(new Response(item.value),{etag:item.etag});
  }
  async put(key,value,{onlyIf}={}){
    const old=this.store.get(key);
    if(onlyIf?.etagMatches&&old?.etag!==onlyIf.etagMatches||onlyIf?.etagDoesNotMatch==='*'&&old)return null;
    const item={value,etag:String(Number(old?.etag??0)+1)};
    this.store.set(key,item);
    return item;
  }
  async read(key){return (await this.get(key))?.json();}
}
function fixture(){
  const f=campaignFixture({days:1});
  const start=Math.floor(Date.now()/H)*H-H;
  const rpc=async(method,args)=>{
    if(method==='eth_getBlockByNumber'){
      const n=args[0]==='finalized'?1002:Number(args[0]);
      const b=f.blocks.get('0x'+Math.max(1000,n).toString(16));
      return {...b,number:'0x'+n.toString(16),timestamp:'0x'+(start/1000+(n-1001)*3600).toString(16)};
    }
    return f.rpc(method,args);
  };
  rpc.batch=list=>Promise.all(list.map(([m,p])=>rpc(m,p)));
  rpc.stats=()=>({});
  return {start,rpc};
}
test('edge release resumes pending evidence after failure and preserves its cursor',async()=>{
  const b=new Bucket(),{start,rpc}=fixture();
  const broken=Object.assign(async(...args)=>rpc(...args),rpc,{batch:async()=>{throw Error('HTTP 429');}});
  await assert.rejects(tick(b,policy,()=>{},start,()=>broken),/429/);
  assert.ok(await b.get('hours/'+start+'/discovery.gz'));
  assert.equal(await b.get('current.json'),null);
  const state=await b.read('control.json');
  assert.equal(state.next,start);
  assert.ok(state.pace.resumeAt>Date.now());
  state.pace.resumeAt=0;
  await b.put('control.json',JSON.stringify(state));
  await tick(b,policy,d=>assert.equal(d.windows[0].cells[0].unvaluedMovements,2),start,()=>rpc);
  assert.equal((await b.read('current.json')).count,2);
  assert.equal((await b.read('control.json')).next,start+H);
  await tick(b,policy,()=>assert.fail(),start,()=>assert.fail());
});
test('standalone scheduled module validates the complete public payload with no external packages',async()=>{
  const b=new Bucket(),{start,rpc}=fixture();
  const script=build(policy,start);
  const mod=await import('data:text/javascript;base64,'+Buffer.from(script+'\nexport {validate}').toString('base64'));
  assert.equal(mod.default.fetch,undefined);
  await tick(b,policy,mod.validate,start,()=>rpc);
  assert.equal((await b.read('current.json')).count,2);
});
test('paid response stops future dispatch and never promotes',async()=>{
  const b=new Bucket(),{start}=fixture();
  const make=()=>network(0,async()=>new Response('',{status:402}));
  await assert.rejects(tick(b,policy,()=>{},start,make),/402/);
  assert.equal((await b.read('control.json')).stop,true);
  await tick(b,policy,()=>assert.fail(),start,()=>assert.fail());
  assert.equal(await b.get('current.json'),null);
});
test('ordinary memo eligibility never requires known labels or a valuation',()=>{
  const t={movement:'transfer',attribution:{status:'mpp-v1'},payer:'a',recipient:'b',amountAtomic:'1'};
  assert.equal(classify(t),null);
  assert.equal(classify({...t,recipient:'a'}),'self');
  assert.equal(classify({...t,amountAtomic:'0'}),'zero-value');
  assert.equal(classify({...t,movement:'mint'}),'non-transfer');
  assert.equal(classify({...t,attribution:{status:'unsupported-version'}}),'non-mpp-v1');
});
import reader from '../edge/reader.mjs';
test('public route refuses private keys, query overrides and mutation',async()=>{
  const b=new Bucket(),env={ARCHIVE:b,ASSETS:{fetch:()=>new Response(null,{status:404})}};
  const fetch=(path,method='GET')=>reader.fetch(new Request('https://example.org/'+path,{method}),env,{});
  await b.put('current.json',JSON.stringify({key:'hours/private'}));
  assert.equal((await fetch('public-data.json')).status,503);
  assert.equal((await fetch('hours/private')).status,404);
  assert.equal((await fetch('public-data.json','POST')).status,405);
  const {start,rpc}=fixture();
  await tick(b,policy,()=>{},start,()=>rpc);
  const response=await fetch('public-data.json?key=hours/private');
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.equal((await response.json()).windows[0].cells[0].movements,2);
});
test('Workers manual redirects fail without following a new origin',async()=>{
  let calls=0;
  const rpc=network(0,async(url,opts)=>{
    assert.equal(opts.redirect,'manual');
    assert.equal(url,'https://rpc.tempo.xyz');
    calls++;
    return new Response('',{status:307,headers:{Location:'https://example.org'}});
  });
  await assert.rejects(rpc('eth_chainId',[]),/HTTP 307/);
  assert.equal(calls,1);
});
test('free RPC retries a throttled batch with fresh ids and respects Retry-After',async()=>{
  const waits=[],ids=[];
  const rpc=network(200,async(url,opts)=>{
    const [item]=JSON.parse(opts.body);
    ids.push(item.id);
    return ids.length===1?new Response('',{status:429,headers:{'retry-after':'32'}}):
      Response.json([{jsonrpc:'2.0',id:item.id,result:'ok'}]);
  },async ms=>waits.push(ms));
  assert.deepEqual(await rpc.batch([['eth_getTransactionReceipt',[]]]),['ok']);
  assert.deepEqual(ids,[1,2]);
  assert.ok(waits[1]>=32000);
  assert.equal(rpc.stats().attempts,2);
  assert.equal(rpc.stats().retries,1);
});
test('long provider cooldown defers the checkpoint and does not sleep past budget',async()=>{
  const rpc=network(100,async()=>new Response('',{status:429,headers:{'retry-after':'1200'}}),async()=>{});
  await assert.rejects(rpc('eth_chainId',[]),e=>e.retryAfter==='1200');
  assert.equal(rpc.stats().requests,1);
});
test('recovery publishes the acquired boundary without claiming missing hours',async()=>{
  const bucket=new Bucket(),{start,rpc}=fixture();
  const now=Date.now;
  try{
    Date.now=()=>start+3*H;
    await tick(bucket,policy,()=>{},start,()=>rpc);
    assert.equal((await bucket.read('current.json')).end,start+H);
    assert.equal((await bucket.read('control.json')).next,start+H);
  }finally{Date.now=now;}
});

import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {readHistory} from '../edge/reader.mjs';
import {historyDays,checkHistory,historyRow} from '../edge/history.mjs';
test('UTC cutover combines only disjoint verified blocks and protects internal fields',async()=>{
  const b=new Bucket(),at=1797339600000;
  const hours=[[at-H,10,20,2,5,6,4,1,'12000000']];
  const live=[[at,21,30,3,3,4,2,2,'2500000']];
  const hash=body=>createHash('sha256').update(body).digest('hex');
  const local=JSON.stringify({version:1,policy:'abc',hours}),key='history/local/'+hash(local)+'.json';
  await b.put(key,local);await b.put('history/archive.json',JSON.stringify({key}));
  const source=JSON.stringify(live),part='history/live/'+hash(source)+'.gz';
  await b.put(part,gzipSync(source));
  const pointer={end:at+H,history:{end:at+H,version:1,lo:21,policy:'abc',months:[
    {month:'2026-12',key:part,days:historyDays(live)}]}};
  const clock=Date.now;
  try{
    Date.now=()=>at+H;
    assert.deepEqual((await readHistory(b,pointer)).days,[['2026-12-15',2,5,8,10,6,3,'14500000']]);
    assert.deepEqual((await readHistory(b,pointer,'2026-12')).hours,[[at-H,2,5,6,4,1,'12000000'],[at,3,3,4,2,2,'2500000']]);
    assert.throws(()=>checkHistory([...hours,...hours],at,true));
    pointer.history.lo=22;
    await assert.rejects(readHistory(b,pointer),/Cutover/);
    pointer.history.lo=21;
    await b.put(key,local+' ');
    await assert.rejects(readHistory(b,pointer),/digest/);
  }finally{Date.now=clock;}
});
test('historical counts deduplicate transactions and preserve unpriced payments',()=>{
  const rows=[{tx:'a',amount:'123',token:'s'},{tx:'a',amount:'9007199254740993',token:'u'}];
  assert.deepEqual(historyRow({at:0,lo:1,hi:2,windows:1,count:1,rows},
    {tokens:{s:{usdPeg:'1',decimals:3}}}),[0,1,2,1,1,2,1,1,'123000']);
});
test('timeouts retry briefly inside a pass, provider refusal still stops',async()=>{
  let calls=0;
  const rpc=network(350,async(url,opts)=>{
    if(!calls++)throw new DOMException('Timed out','TimeoutError');
    return Response.json({jsonrpc:'2.0',id:JSON.parse(opts.body).id,result:'0x1079'});
  },async()=>{});
  assert.equal(await rpc('eth_chainId',[]),'0x1079');
  assert.equal(rpc.stats().retries,1);
});
import {acquire} from '../edge/hourly.mjs';
test('neighbor hints must straddle both UTC boundaries or fall back to search',async()=>{
  const {start,rpc}=fixture();
  const run=async hint=>{
    let calls=0;
    const wrapped=Object.assign(async(...args)=>{calls++;return rpc(...args);},rpc);
    const h=await acquire(new Bucket(),wrapped,start,async()=>{},hint);
    return {lo:h.lo,hi:h.hi,calls};
  };
  const original=await run();
  const accelerated=await run({lower:1001,upper:1002});
  assert.equal(original.lo,accelerated.lo);
  assert.equal(original.hi,accelerated.hi);
  assert.ok(accelerated.calls<original.calls);
  const wrong=await run({lower:900,upper:999});
  assert.equal(wrong.lo,original.lo);
  assert.equal(wrong.hi,original.hi);
});
