// Private cron only. Never dispatch RPC or write to acquisition or serving keys.
import {checkHistory,historyDays,historyRow} from './history.mjs';
import {fact} from './project.mjs';
import registry from '../data/token-registry.json' with {type:'json'};

const H=3600000,D=24*H,CUT=Date.parse('2026-12-15T13:00:00Z'),FIRST=Math.ceil(CUT/D)*D;
const ROOT='cohorts/v1/',FEED=ROOT+'review.json',STATE=ROOT+'state.json',STATUS=ROOT+'status.json';
const policy={tokens:Object.fromEntries(registry.tokens.filter(t=>t.status==='approved'&&t.chainId==='4217').map(t=>[t.address,t]))};
const bytes=v=>new TextEncoder().encode(JSON.stringify(v));
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const ordered=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const assert=(ok,message)=>{if(!ok)throw Error(message);};
const shaPattern=/^[a-f0-9]{64}$/;
const fields=(x,keys)=>x&&Object.keys(x).sort().join(',')===keys.sort().join(',');
const known=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_.:-]{0,127}$/.test(x)&&
  !['unknown','missing','shared','unresolved','inferred','conflicting','ambiguous'].includes(x);
async function read(bucket,key,gzip=false,digest=null){
  const obj=await bucket.get(key);
  assert(obj&&obj.size<=4000000,'object missing or oversized');
  const raw=await new Response(gzip?obj.body.pipeThrough(new DecompressionStream('gzip')):obj.body).arrayBuffer();
  assert(raw.byteLength<=16000000&&(!digest||await hash(raw)===digest),'object digest or size');
  return JSON.parse(new TextDecoder().decode(raw));
}
function ratio(a,b){
  let x=BigInt(a),y=BigInt(b);
  while(y)[x,y]=[y,x%y];
  return {numerator:String(BigInt(a)/x),denominator:String(BigInt(b)/x)};
}
const sum=rows=>rows.reduce((n,r)=>n+BigInt(r.micro),0n);
const entry=(map,key,value)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(value);};

// Match the fixed 7-day entry and 30/30-day follow-up in analytics.path_economics.
export function study(charges,start){
  const accounts=new Map(),first=new Map(),baseline=new Map(),cohort=[];
  const seen=new Set();
  for(const c of charges){
    const key=c.block+':'+c.index;
    assert(!seen.has(key),'ambiguous order');
    seen.add(key);
    entry(accounts,c.account,c);
  }
  for(const history of accounts.values()){
    history.sort((a,b)=>a.block-b.block||a.index-b.index);
    const at=history[0].day;
    if(at<start||at>=start+7*D)continue;
    const initial=history.filter(r=>r.day<at+30*D),early=initial.filter(r=>r.day<at+7*D);
    const later=history.filter(r=>r.day>=at+30*D&&r.day<at+60*D);
    const member={initial,early,later,spend:sum(later)};
    cohort.push(member);
    entry(first,initial[0].path,member);
    for(const path of new Set(initial.map(r=>r.path)))entry(baseline,path,member);
  }
  function summarize(groups){
    return [...groups].map(([path,members])=>{
      let base=0n,after=0n,same=0n,again=0n,returned=0,reused=0;
      for(const m of members){
        base+=sum(m.initial);after+=m.spend;
        same+=sum(m.initial.filter(r=>r.path===path));
        const next=m.later.filter(r=>r.path===path);
        again+=sum(next);returned+=Number(m.later.length>0);reused+=Number(next.length>0);
      }
      const n=members.length;
      return {key:JSON.parse(path),value:{n,future_per_entrant:ratio(after,n),ecosystem_return:ratio(returned,n),
        path_return:ratio(reused,n),ecosystem_spend_retention:ratio(after,base),path_spend_retention:ratio(again,same)}};
    });
  }
  const result={first:summarize(first),baseline:summarize(baseline),actions:null};
  if(!cohort.length)return result;
  const cutoff=cohort.map(m=>m.spend).sort((x,y)=>x===y?0:x>y?-1:1)[Math.ceil(cohort.length/10)-1];
  const best=cohort.filter(m=>m.spend>=cutoff).length,other=cohort.length-best;
  Object.assign(result,{cutoff:String(cutoff),best_n:best,other_n:other});
  if(!other||!cutoff)return result;
  const actions=new Map();
  for(const m of cohort){
    const active=new Set(m.early.map(r=>r.day)).size;
    const keys=new Set(m.early.map(r=>JSON.stringify(['used',JSON.parse(r.path)])));
    for(let i=2;i<=active;i++)keys.add(JSON.stringify(['active_days_at_least',i]));
    for(const k of keys){
      if(!actions.has(k))actions.set(k,[0,0]);
      actions.get(k)[m.spend>=cutoff?0:1]++;
    }
  }
  result.actions=[...actions].map(([k,[a,b]])=>({key:JSON.parse(k),value:[ratio(a,best),ratio(b,other)]}));
  return result;
}

async function reviewHour(bucket,row,digest){
  const [at,lo,hi,,count]=row,prefix='hours/'+at+'/';
  assert(count<=4000,'hour capacity');
  const data=await read(bucket,ROOT+'reviews/'+digest+'.json',false,digest);
  assert(fields(data,['at','bindings'])&&data.at===at&&Array.isArray(data.bindings)&&data.bindings.length<=10000,'review format');
  const pending=new Map();
  for(const b of data.bindings){
    const keys=['transfer_id','movement_sha256','role','role_ref'];
    if(b.role==='customer_charge')keys.push('account','account_ref','client','service','path_ref');
    assert(fields(b,keys)&&['provider_settlement','customer_charge','refund'].includes(b.role)&&
      keys.slice(3).every(k=>known(b[k]))&&shaPattern.test(b.movement_sha256)&&!pending.has(b.transfer_id),'invalid binding');
    pending.set(b.transfer_id,b);
  }
  const h=await read(bucket,prefix+'facts.gz',true),discovery=await read(bucket,prefix+'discovery.gz',true);
  assert(ordered(historyRow(h,policy))===ordered(row),'history mismatch');
  const hashes=discovery.windows.flatMap(w=>w.candidates.map(c=>c.transactionHash));
  assert(hashes.length===count&&new Set(hashes).size===count,'candidate mismatch');
  const refs=[],charges=[];
  let matched=0,providers=0,refunds=0,unpriced=0;
  for(let i=0;i<count;i+=100){
    const batch=await read(bucket,prefix+i+'.gz',true);
    refs.push(await hash(bytes(batch)));
    assert(batch.synthetic===false&&batch.chainId==='4217','wrong source');
    const receipts=new Map(batch.rawEvidence.receipts.map(r=>[r.transactionHash,r]));
    const group=hashes.slice(i,i+100);
    assert(group.length===receipts.size&&group.every(tx=>receipts.has(tx)),'receipt mismatch');
    for(const t of batch.transfers){
      const f=fact(t);
      if(f)assert(ordered(h.rows[matched++])===ordered(f),'movement mismatch');
      const b=pending.get(t.id);
      if(!b)continue;
      pending.delete(t.id);
      const block=Number(t.blockNumber),index=Number(t.logIndex);
      assert(t.evidence==='chain-verified'&&t.finalityStatus==='rpc-finalized'&&t.chainId==='4217'&&
        t.id==='4217:'+t.transactionHash+':'+index&&Number.isSafeInteger(index)&&index>=0&&Number.isSafeInteger(block)&&
        block>=lo&&block<=hi&&Math.floor(+t.timestamp/3600)*H===at&&receipts.get(t.transactionHash)?.status==='0x1'&&
        await hash(new TextEncoder().encode(ordered(t)))===b.movement_sha256,'stale binding');
      if(b.role==='refund'){assert(t.movement==='mint','invalid refund');refunds++;continue;}
      assert(f,'ineligible binding');
      if(b.role==='provider_settlement'){providers++;continue;}
      const token=policy.tokens[t.token];
      if(token?.usdPeg!=='1'){unpriced++;continue;}
      charges.push({account:b.account,path:JSON.stringify([b.client,b.service]),day:Math.floor(at/D)*D,
        block,index,micro:String(BigInt(t.amountAtomic)*10n**BigInt(6-token.decimals))});
    }
  }
  assert(!pending.size&&matched===h.rows.length&&h.manifest===await hash(bytes([await hash(bytes(discovery)),refs])),'review reconciliation');
  return {digest,charges,providers,refunds,unpriced};
}

export async function tick(bucket){
  const [pointer,feed,prior]=await Promise.all(['current.json',FEED,STATE].map(k=>bucket.get(k)));
  assert(pointer&&feed&&feed.size<=500000,'missing source');
  const p=await pointer.json(),review=await feed.json(),hist=p.history;
  assert(hist?.version===1&&Number.isSafeInteger(p.end)&&p.end===hist.end&&p.end%H===0&&
    p.end>=FIRST&&p.end<=Date.now()&&shaPattern.test(hist.policy),'bad cursor');
  assert(fields(review,['schema','synthetic','role_policy','identity','revision','hours'])&&
    review.schema==='reviewed-hours-v1'&&review.synthetic===false&&known(review.role_policy)&&known(review.identity)&&
    known(review.revision)&&Array.isArray(review.hours)&&review.hours.length<=1700,'review header');
  const end=Math.floor(p.end/D)*D,start=Math.max(FIRST,end-66*D);
  const requests=new Map();
  for(const pair of review.hours){
    assert(Array.isArray(pair)&&pair.length===2&&Number.isSafeInteger(pair[0])&&pair[0]%H===0&&
      pair[0]>=CUT&&pair[0]<p.end&&shaPattern.test(pair[1])&&!requests.has(pair[0]),'review hour');
    if(pair[0]>=start)requests.set(...pair);
  }
  const state=prior?await prior.json():{};
  assert(!state.through||p.end>=state.through,'cursor regression');
  const fingerprint=await hash(bytes(['cohorts-v1',hist.policy,registry,review.role_policy,review.identity]));
  const cache=state.fingerprint===fingerprint?state.hours:{};
  const rows=[];
  for(const part of hist.months){
    if(part.month<new Date(start).toISOString().slice(0,7))continue;
    assert(/^history\/live\/[a-f0-9]{64}\.gz$/.test(part.key),'history reference');
    const block=await read(bucket,part.key,true,part.key.slice(-67,-3));
    assert(ordered(historyDays(block))===ordered(part.days),'daily mismatch');
    rows.push(...block.filter(r=>r[0]>=start));
  }
  checkHistory(rows,CUT,false);
  assert(rows.length===(p.end-start)/H&&rows.every((r,i)=>r[0]===start+i*H),'hour gap');
  const hours={},charges=[];
  let eligible=0,providers=0,refunds=0,unpriced=0,unknown=0,pending=0,processed=0;
  for(const row of rows){
    const [at,,,,,n]=row;
    eligible+=n;
    const digest=requests.get(at);
    let value=null;
    if(digest){
      const rowKey=JSON.stringify(row);
      if(cache[at]?.digest===digest&&cache[at].rowKey===rowKey)value=cache[at];
      else if(processed===0){
        processed++;
        value=await reviewHour(bucket,row,digest);
        value.rowKey=rowKey;
      }else pending++;
      if(value)hours[at]=value;
    }
    if(value){
      charges.push(...value.charges);
      providers+=value.providers;refunds+=value.refunds;unpriced+=value.unpriced;
    }
    if(at<end)unknown+=n-(value?value.charges.length+value.providers+value.unpriced:0);
  }
  const blockers=[];
  if(pending)blockers.push('review_pending');
  if(end-start!==66*D)blockers.push('coverage');
  if(unknown)blockers.push('unknown_role');
  if(unpriced)blockers.push('unpriced');
  const nextState={fingerprint,hours,through:p.end};
  const next=bytes(nextState);
  assert(next.length<=4000000,'private cache capacity');
  const status={schema:1,scope:'live-broad-utc',basis:'gross-nominal-usd-micros',studyUnknown:unknown,checked:new Date().toISOString(),through:p.end,start,end,completeDays:(end-start)/D,
    observedHours:rows.length,eligible,providers,refunds,unpriced,charges:charges.length,
    unresolved:eligible-providers-unpriced-charges.length,review:review.revision,reviewEtag:feed.etag,
    sourceEtag:pointer.etag,policy:fingerprint,pending,blockers,status:blockers.length?'blocked':'ready',
    metrics:blockers.length?null:study(charges.filter(c=>c.day<end),start)};
  const payload=bytes(status);
  assert(payload.length<=1000000,'result capacity');
  const [sourceNow,feedNow]=await Promise.all(['current.json',FEED].map(k=>bucket.head(k)));
  assert(sourceNow?.etag===pointer.etag&&feedNow?.etag===feed.etag,'source changed');
  if(!prior||ordered(state)!==ordered(nextState)){
    assert(await bucket.put(STATE,next,{onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:'*'}}),'concurrent refresh');
  }
  await bucket.put(STATUS,payload);
  return status;
}

export default {
  async scheduled(event,env){
    try{await tick(env.ARCHIVE);}
    catch{
      await env.ARCHIVE.put(STATUS,bytes({schema:1,checked:new Date().toISOString(),status:'invalid',metrics:null}));
      throw Error('Private cohort refresh failed');
    }
  }
};
