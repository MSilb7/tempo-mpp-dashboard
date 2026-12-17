import test,{beforeEach} from 'node:test';
beforeEach(t=>t.mock.method(Date,'now',()=>Date.parse('2027-03-01T00:00:00Z')));
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import worker,{tick,study} from '../edge/cohorts.mjs';
import {historyDays} from '../edge/history.mjs';
import {fact} from '../edge/project.mjs';
const H=3600000,D=24*H,start=Date.parse('2026-12-16T00:00:00Z');
const encode=x=>Buffer.from(JSON.stringify(x));
const sha=b=>createHash('sha256').update(b).digest('hex');
const status='cohorts/v1/status.json',feed='cohorts/v1/review.json';
class Store{
  data=new Map();
  put(key,data,options){
    const old=this.get(key);
    if(options?.onlyIf?.etagMatches&&options.onlyIf.etagMatches!==old?.etag)return null;
    this.data.set(key,Buffer.from(data));return this.get(key);
  }
  get(k){
    const b=this.data.get(k);
    if(b)return {etag:sha(b),size:b.length,body:new Response(b).body,json:()=>JSON.parse(b)};
  }
  head(k){return this.get(k);}
}
function fixture({gap=false,bad=false}={}){
  const bucket=new Store(),at=start,tx='0x'+'2'.repeat(64),id='4217:'+tx+':0';
  const t={id,chainId:'4217',movement:'transfer',transactionHash:tx,blockNumber:'11',logIndex:'0',
    payer:'a',recipient:'b',timestamp:String(at/1000),evidence:'chain-verified',finalityStatus:'rpc-finalized',
    token:'0x20c0000000000000000000000000000000000000',amountAtomic:'25',attribution:{status:'mpp-v1'}};
  const batch={synthetic:false,chainId:'4217',rawEvidence:{receipts:[{transactionHash:tx,status:'0x1'}]},transfers:[t]};
  const discovery={windows:[{candidates:[{transactionHash:tx}]}]};
  const hour={at,lo:11,hi:11,windows:1,count:1,rows:[fact(t)],manifest:sha(encode([sha(encode(discovery)),[sha(encode(batch))]]))};
  for(const [k,v] of Object.entries({'facts':hour,discovery,0:batch}))bucket.put('hours/'+at+'/'+k+'.gz',gzipSync(encode(v)));
  const rows=Array.from({length:24},(_,i)=>[at+i*H,11+i,11+i,1,i?0:1,i?0:1,i?0:1,0,i?'0':'25']);
  if(gap)rows.splice(2,1);
  const key='history/live/'+sha(encode(rows))+'.gz';
  bucket.put(key,gzipSync(encode(rows)));
  bucket.put('current.json',encode({end:start+D,history:{version:1,end:start+D,policy:'a'.repeat(64),
    months:[{key,month:'2026-12',days:historyDays(rows)}]}}));
  const binding={role:'customer_charge',role_ref:'proof',account_ref:'proof',path_ref:'proof',client:'demo',service:'search',
    account:'demo:1',transfer_id:id,movement_sha256:bad?'0'.repeat(64):sha(encode(Object.fromEntries(Object.entries(t).sort())))};
  const payload=encode({at,bindings:[binding]}),digest=sha(payload);
  bucket.put('cohorts/v1/reviews/'+digest+'.json',payload);
  bucket.put(feed,encode({schema:'reviewed-hours-v1',synthetic:false,role_policy:'reviewed',identity:'accounts',
    revision:'one',hours:[[at,digest]]}));
  return bucket;
}
test('private scheduled worker, binding, cache, withdrawal and no public writes',async()=>{
  const bucket=fixture(),before=bucket.get('current.json').etag;
  assert.equal(worker.fetch,undefined);
  const first=await tick(bucket);
  assert.equal(first.charges,1);
  assert.deepEqual(first.blockers,['coverage']);
  assert.equal(first.metrics,null);
  bucket.data.delete('hours/'+start+'/0.gz');
  assert.equal((await tick(bucket)).charges,1);
  bucket.put(feed,encode({...bucket.get(feed).json(),revision:'two',hours:[]}));
  const last=await tick(bucket);
  assert.equal(last.unresolved,1);
  assert.equal(last.charges,0);
  assert.equal(bucket.get('current.json').etag,before);
});
test('gaps, stale bindings and duplicate hour reviews fail closed',async()=>{
  const duplicate=fixture(),r=duplicate.get(feed).json();
  duplicate.put(feed,encode({...r,hours:r.hours.concat(r.hours)}));
  for(const bucket of [fixture({gap:true}),fixture({bad:true}),duplicate]){
    await assert.rejects(worker.scheduled({},{ARCHIVE:bucket}));
    assert.equal(bucket.get(status).json().status,'invalid');
  }
});
test('same synthetic economics and switching as the Python fixture',()=>{
  const rows=[[0,1,'a',10],[1,1,'b',5],[0,2,'a',10],[0,3,'b',5],[30,1,'b',30],[31,3,'a',20]]
    .map(([day,account,path,micro],index)=>({day:day*D,block:day,index,account,path:JSON.stringify(['demo',path]),micro}));
  const out=study(rows,0);
  assert.equal(out.cutoff,'30');
  assert.equal(out.best_n,1);
  const a=out.first[0].value;
  assert.deepEqual(a.ecosystem_spend_retention,{numerator:'6',denominator:'5'});
  assert.equal(a.path_return.numerator,'0');
  assert.equal(a.future_per_entrant.numerator,'15');
  assert.equal(out.baseline[1].value.n,2);
  assert.equal(out.actions.find(a=>a.key[0]==='active_days_at_least').value[0].numerator,'1');
});

test('mature window produces metrics and withdrawal removes them',async()=>{
  const bucket=fixture(),months=new Map();
  for(let i=0;i<66*24;i++){
    const at=start+i*H,month=new Date(at).toISOString().slice(0,7);
    if(!months.has(month))months.set(month,[]);
    months.get(month).push([at,11+i,11+i,1,i?0:1,i?0:1,i?0:1,0,i?'0':'25']);
  }
  const p=bucket.get('current.json').json();
  p.end=p.history.end=start+66*D;
  p.history.months=[...months].map(([month,rows])=>{
    const key='history/live/'+sha(encode(rows))+'.gz';
    bucket.put(key,gzipSync(encode(rows)));
    return {key,month,days:historyDays(rows)};
  });
  bucket.put('current.json',encode(p));
  const ready=await tick(bucket);
  assert.equal(ready.status,'ready');
  assert.equal(ready.metrics.first[0].value.n,1);
  bucket.put(feed,encode({...bucket.get(feed).json(),revision:'two',hours:[]}));
  const withdrawn=await tick(bucket);
  assert.equal(withdrawn.metrics,null);
  assert.deepEqual(withdrawn.blockers,['unknown_role']);
});
