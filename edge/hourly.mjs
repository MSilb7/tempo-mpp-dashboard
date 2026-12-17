import {checkHistory,historyDays,historyRow} from './history.mjs';
import {discoverMemoWindow,verifyDiscoveredLogs} from '../lib/memo-discover.mjs';
import {ingest} from '../lib/ingest.mjs';
import {hex,quantity} from '../lib/tempo.mjs';
import {ordered,endpoint,slowDown,initialPace,Congestion} from '../lib/free-rpc.mjs';
import {fact,project} from './project.mjs';

const H=3600000,MiB=1048576;
const encode=value=>new TextEncoder().encode(JSON.stringify(value));
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const get=async(bucket,key)=>(await bucket.get(key))?.json();
const numberHex=n=>'0x'+n.toString(16);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export function network(delay,transport=fetch,pause=sleep) {
  let calls=0,attempts=0,requests=0;
  const deadline=Date.now()+12*60000;
  let retries=0;
  async function send(list,batch){
    for(let attempt=0;;attempt++){
      if(Date.now()+delay+21000>deadline)throw Error('Yield before runtime deadline');
      try{return await once(list,batch);}
      catch(e){
        const transient=e instanceof Congestion||e.name==='TimeoutError'||e.message==='fetch failed';
        if(!transient||attempt>=2||retries>=4)throw e;
        const hint=e.retryAfter?.trim();
        const requested=!hint?0:/^\d+$/.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now();
        const wait=Math.max(requested||0,15000*2**attempt)+Math.ceil(Math.random()*3000);
        if(wait>90000||Date.now()+wait+25000>deadline)throw e;
        retries++;
        delay=Math.min(2000,Math.max(500,delay*2));
        await pause(wait);
      }
    }
  }
  async function once(list,batch){
    if(++requests>950||list.length>25)throw Error('HTTP allowance');
    const payload=list.map(([method,params])=>{
      if(!['eth_chainId','eth_getLogs','eth_getBlockByNumber','eth_getTransactionReceipt'].includes(method))throw Error('Method');
      if(method==='eth_getTransactionReceipt'&&++attempts>4000)throw Error('Receipt allowance');
      if(++calls>14000)throw Error('Request allowance');
      return {method,params,id:calls,jsonrpc:'2.0'};
    });
    await pause(batch?delay:Math.min(250,Math.ceil(delay/4)));
    const res=await transport(endpoint,{method:'POST',redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(20000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify(batch?payload:payload[0])});
    if(!res.ok){
      await res.body?.cancel();
      if(res.status===429||res.status>=500)throw new Congestion('HTTP throttle',res.headers.get('Retry-After'));
      throw Error('HTTP '+res.status);
    }
    let size=0;
    const decoder=new TextDecoder(),parts=[];
    for await(const bytes of res.body){
      if((size+=bytes.length)>8*MiB)throw Error('Response too large');
      parts.push(decoder.decode(bytes,{stream:true}));
    }
    const data=JSON.parse(parts.join('')+decoder.decode());
    return ordered(batch?data:[data],payload);
  }
  const rpc=async(m,p)=>(await send([[m,p]],false))[0];
  rpc.batch=async list=>{
    const result=[];
    for(let i=0;i<list.length;i+=25)result.push(...await send(list.slice(i,i+25),true));
    return result;
  };
  rpc.stats=()=>({requests,calls,attempts,retries,delay});
  return rpc;
}

async function header(rpc,n){
  const b=await rpc('eth_getBlockByNumber',[n==='finalized'?n:numberHex(n),false]);
  const height=Number(quantity(b.number));
  if(!Number.isSafeInteger(height)||n!=='finalized'&&n!==height)throw Error('Wrong height');
  return {height,hash:hex(b.hash,32),time:Number(quantity(b.timestamp))*1000};
}
async function discover(rpc,at,adjacent){
  if(quantity(await rpc('eth_chainId',[]))!==4217n)throw Error('Chain');
  const final=await header(rpc,'finalized');
  if(final.time<at+H)throw Error('Not finalized');
  async function bound(target,upper){
    let lo=0,hi=upper;
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2);
      if((await header(rpc,mid)).time<target)lo=mid+1;
      else hi=mid;
    }
    if((await header(rpc,lo-1)).time>=target||(await header(rpc,lo)).time<target)throw Error('UTC boundary');
    return lo;
  }
  // A neighboring hour is a hint only. Confirm both sides against finalized RPC data.
  async function adjacentBoundary(target,hint,top){
    if(Number.isSafeInteger(hint)&&hint>0&&hint<=top&&
       (await header(rpc,hint-1)).time<target&&(await header(rpc,hint)).time>=target)return hint;
    return bound(target,top);
  }
  const hi=await adjacentBoundary(at+H,adjacent?.upper,final.height)-1;
  const lo=await adjacentBoundary(at,adjacent?.lower,hi+1);
  if(hi<lo||hi-lo>=10500)throw Error('Discovery bounds');
  const first=await header(rpc,lo),last=await header(rpc,hi),windows=[];
  for(let from=lo;from<=hi;from+=1750){
    windows.push(await discoverMemoWindow({chainId:'4217',tokens:'all-native',fingerprints:'any',
      fromBlock:from,toBlock:Math.min(hi,from+1749)},rpc));
  }
  return {at,lo,hi,first,last,windows,observed:new Date().toISOString()};
}
async function anchors(rpc,d){
  for(const b of [d.first,d.last])if((await header(rpc,b.height)).hash!==b.hash)throw Error('Anchor changed');
}
async function gzip(value) {
  const stream=new Response(value).body.pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function unpack(obj){
  return new Response(obj.body.pipeThrough(new DecompressionStream('gzip'))).json();
}
export async function acquire(bucket,rpc,at,save,adjacent){
  const prefix='hours/'+at+'/';
  const old=await bucket.get(prefix+'discovery.gz');
  const d=old?await unpack(old):await discover(rpc,at,adjacent);
  if(!old)await save(prefix+'discovery.gz',await gzip(encode(d)));
  const candidates=d.windows.flatMap(w=>w.candidates);
  if(new Set(candidates.map(c=>c.transactionHash)).size!==candidates.length)throw Error('Overlapping candidates');
  await anchors(rpc,d);
  const rows=[],refs=[];
  for(let i=0;i<candidates.length;i+=100){
    const group=candidates.slice(i,i+100),key=prefix+i+'.gz',prior=await bucket.get(key);
    const hashes=group.map(c=>c.transactionHash);
    const snapshot=prior?await unpack(prior):await ingest({chainId:'4217',tokens:'all-native',transactionHashes:hashes},rpc,{source:endpoint});
    if(snapshot.synthetic||snapshot.chainId!=='4217'||snapshot.rawEvidence.receipts.length!==group.length)throw Error('Receipt coverage');
    for(const c of group)verifyDiscoveredLogs(c,snapshot);
    for(const t of snapshot.transfers){
      if(!hashes.includes(t.transactionHash)||Math.floor(+t.timestamp/3600)*H!==at)throw Error('Movement outside target');
      const row=fact(t);
      if(row)rows.push(row);
    }
    const bytes=encode(snapshot);
    refs.push(await digest(bytes));
    if(!prior)await save(key,await gzip(bytes));
  }
  await anchors(rpc,d);
  const summary={at,lo:d.lo,hi:d.hi,windows:d.windows.length,count:candidates.length,
    review:d.windows.reduce((n,w)=>n+w.review.length,0),rows,observed:new Date().toISOString(),
    manifest:await digest(encode([await digest(encode(d)),refs]))};
  await save(prefix+'facts.gz',await gzip(encode(summary)));
  return summary;
}

async function refreshCatalog(bucket,policy,save){
  const key='catalog/'+policy.catalog.snapshotSha256;
  const last=await get(bucket,key)??policy.catalog;
  const age=Date.now()-Date.parse(last.observedAt);
  if(age<4*86400000)return last;
  const response=await fetch(last.source,{credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(response.ok){
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength<=8*MiB&&await digest(bytes)===policy.sourceHash){
      const observedAt=new Date().toISOString();
      const normalized={...policy.snapshot,observedAt};
      const renewed={...last,observedAt,snapshotSha256:await digest(encode(normalized))};
      await save('catalog/observations/'+renewed.snapshotSha256,encode(normalized));
      await save(key,encode(renewed));
      return renewed;
    }
  }
  if(age>=7*86400000)throw Error('Mapping review required');
  return last;
}

export async function tick(bucket,policy,validate,start,makeRpc=network) {
  const now=Date.now(),end=Math.floor(now/H)*H;
  const obj=await bucket.get('control.json');
  const state=obj?await obj.json():{next:start,spent:0,ledger:[],pace:initialPace};
  if(!Number.isSafeInteger(state.next)||state.next<start||state.next%H)throw Error('Invalid cursor');
  if(state.stop||state.busy>now||state.pace.resumeAt>now||state.next>=end)return;
  state.ledger=state.ledger.filter(t=>t>now-H);
  if(state.ledger.length>=5)return;
  // Charge before dispatch. A killed invocation retains its complete reservation.
  const reservation=12*MiB;
  if(state.spent+reservation>5_000_000_000)throw Error('Archive budget exhausted');
  state.busy=now+16*60000;
  state.spent+=reservation;
  state.ledger.push(now);
  const lease=await bucket.put('control.json',JSON.stringify(state),{onlyIf:obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}});
  if(!lease)return;
  let used=0;
  async function save(key,bytes){
    if(used+bytes.byteLength>reservation)throw Error('Hour storage allowance');
    used+=bytes.byteLength;
    await bucket.put(key,bytes);
  }
  const rpc=makeRpc(state.pace.delayMs);
  try{
    // Commit one closed hour independently. Recovery wakes return before RPC when current.
    const hour=await acquire(bucket,rpc,state.next,save,{lower:state.last?.hi+1});
    state.last={at:hour.at,hi:hour.hi,count:hour.count,eligible:hour.rows.length,review:hour.review};
    {
      const hours=[hour];
      for(let i=1;i<24&&state.next-i*H>=start;i++){
        const prior=await bucket.get('hours/'+(state.next-i*H)+'/facts.gz');
        if(!prior)throw Error('Missing previous hour');
        const previous=await unpack(prior);
        if(hours.reduce((n,h)=>n+h.rows.length,0)+previous.rows.length>30000)break;
        hours.unshift(previous);
      }
      const catalog=await refreshCatalog(bucket,policy,save);
      const source=await digest(encode(hours.map(h=>h.manifest)));
      const data=project(hours,{...policy,catalog},source,false);
      validate(data);
      const body=encode(data);
      if(body.length>8*MiB)throw Error('Public payload allowance');
      const key='releases/'+await digest(body)+'.gz';
      await save(key,await gzip(body));
      const history=await extendHistory(bucket,policy,start,hour,save);
      await save('current.json',encode({key,history,end:state.next+H,count:data.windows[0].cells[0].movements}));
      state.publicEnd=state.next+H;
    }
    state.next+=H;
    state.error=null;
    state.pace={...initialPace,delayMs:Math.max(350,(rpc.stats().delay??state.pace.delayMs)-100)};
  }catch(e){
    state.error=String(e.message).slice(0,100);
    if(state.error.includes('402'))state.error='HTTP 402';
    if(/402|Anchor changed|Wrong RPC chain/.test(state.error))state.stop=true;
    else state.pace=slowDown(state.pace,e);
    throw e;
  }finally{
    state.spent-=reservation-used;
    state.stats=rpc.stats();
    state.busy=0;
    state.checked=new Date().toISOString();
    if(!await bucket.put('control.json',JSON.stringify(state),{onlyIf:{etagMatches:lease.etag}}))throw Error('Lost writer lock');
  }
}
async function extendHistory(bucket,policy,start,hour,save){
  const policyId=await digest(encode([policy.sourceHash,policy.historyRegistryDigest??policy.registryDigest,policy.tokens]));
  const pointer=await get(bucket,'current.json');
  const index=pointer?.history??{version:1,policy:policyId,months:[],end:start};
  if(index.policy!==policyId||index.end>hour.at+H||hour.at-index.end>48*H)throw Error('History requires replay');
  if(index.end===hour.at+H)return index;
  const pending=[];
  for(let at=index.end;at<hour.at;at+=H){
    const prior=await bucket.get('hours/'+at+'/facts.gz');
    if(!prior)throw Error('Missing history evidence');
    const h=await unpack(prior);
    if(h.at!==at)throw Error('Wrong history hour');
    pending.push(h);
  }
  for(const h of [...pending,hour]){
    const month=new Date(h.at).toISOString().slice(0,7);
    let part=index.months.at(-1);
    if(part?.month!==month){
      part={month,hours:[]};
      index.months.push(part);
    }
    if(!part.hours){
      if(!/^history\/live\/[a-f0-9]{64}\.gz$/.test(part.key))throw Error('Bad history reference');
      const bytes=await new Response((await bucket.get(part.key)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      if(await digest(bytes)!==part.key.slice(-67,-3))throw Error('History digest');
      part.hours=JSON.parse(new TextDecoder().decode(bytes));
    }
    if(h.at!==index.end||index.hi!=null&&h.lo!==index.hi+1)throw Error('History gap');
    part.hours.push(historyRow(h,policy));
    index.end=h.at+H;index.hi=h.hi;
    index.lo??=h.lo;
  }
  for(const part of index.months){
    if(!part.hours)continue;
    checkHistory(part.hours,start,false);
    const body=encode(part.hours);
    part.key='history/live/'+await digest(body)+'.gz';
    part.days=historyDays(part.hours);
    await save(part.key,await gzip(body));
    delete part.hours;
  }
  return index;
}
