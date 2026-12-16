// Emit a bounded connector call. Only aggregated numeric rows may leave the private warehouse.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {checkHistory} from './history.mjs';
const [file,account,prior,action]=process.argv.slice(2);
if(!/^[a-f0-9]{32}$/.test(account)||!(/^[0-9a-f]{64}$/.test(prior)||prior==='new')||
   !['stage','promote'].includes(action))throw Error('Expected local index, account, prior digest or new, and stage|promote');
const source=JSON.parse(readFileSync(file));
if(source.version!==1||typeof source.policy!=='string'||!/^[0-9a-f]{64}$/.test(source.policy)||
   !Array.isArray(source.hours)||!source.hours.length)throw Error('Index shape');
checkHistory(source.hours,1797339600000,true);
const body=JSON.stringify({version:1,policy:source.policy,hours:source.hours});
if(body.length>2000000)throw Error('Split the historical index before uploading');
const hash=createHash('sha256').update(body).digest('hex');
const capacity=execFileSync(process.execPath,[fileURLToPath(new URL('capacity.mjs',import.meta.url)),account],{encoding:'utf8'});
console.log(`async()=>{
 const budget=await (${capacity})();
 if(budget.stopGrowth||budget.reviewStorage)throw Error('Storage review required before historical writes');
 const base='/accounts/${account}/r2/buckets/tempo-usage-hourly-v1/objects/';
 const get=async key=>{const r=await cloudflare.request({method:'GET',path:base+key});return typeof r==='string'?JSON.parse(r):r};
 const put=async(key,data)=>{const r=await cloudflare.request({method:'PUT',path:base+key,headers:{'Content-Type':'application/octet-stream'},body:new TextEncoder().encode(JSON.stringify(data))});if(r?.success===false)throw Error('Write failed')};
 const data=${body},key='history/local/${hash}.json',pointer='history/archive.json';
 if('${action}'==='stage')await put(key,data);
 const staged=await get(key);
 if(JSON.stringify(staged)!==JSON.stringify(data))throw Error('Staged index mismatch');
 if('${action}'==='promote'){
   const active=(await get('current.json')).history;
   const last=data.hours[data.hours.length-1];
   if(!active||active.policy!==data.policy||last[2]>=active.lo||
     (last[0]+3600000===1797339600000&&last[2]+1!==active.lo))throw Error('Live boundary mismatch');
   const listing=await cloudflare.request({method:'GET',path:base.slice(0,-1),query:{prefix:pointer}});
   const exists=listing.result.some(o=>o.key===pointer);
   if(exists!==('${prior}'!=='new'))throw Error('Unexpected predecessor');
   if(exists){
     const old=(await get(pointer)).key;
     if(old!=='history/local/${prior}.json')throw Error('Stale writer');
     const previous=await get(old),byHour=new Map(data.hours.map(h=>[h[0],JSON.stringify(h)]));
     if(previous.policy!==data.policy||previous.hours.some(h=>byHour.get(h[0])!==JSON.stringify(h)))
       throw Error('Coverage regression or restatement requires review');
   }
   await put(pointer,{key});
   if((await get(pointer)).key!==key)throw Error('Readback');
 }
 return {digest:'${hash}',action:'${action}',hours:data.hours.length};
}`);
