import {historyDays,checkHistory} from './history.mjs';
const historyBoundary=1797339600000;
async function readIndex(bucket,key,compressed){
  const obj=await bucket.get(key);
  if(!obj||obj.size>4_000_000)throw Error('Missing shard');
  const bytes=await new Response(compressed?obj.body.pipeThrough(new DecompressionStream('gzip')):obj.body).arrayBuffer();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(!key.includes('/'+hash+'.'))throw Error('Index digest');
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function readHistory(bucket,pointer,month){
  const live=pointer?.history;
  if(!Number.isSafeInteger(pointer?.end)||live?.version!==1||live.end!==pointer.end||!Array.isArray(live.months))throw Error('No live index');
  const archive=await bucket.get('history/archive.json');
  let rows=[];
  if(archive){
    const {key}=await archive.json();
    if(!/^history\/local\/[0-9a-f]{64}\.json$/.test(key))throw Error('Bad archive key');
    const local=await readIndex(bucket,key,false);
    if(local.version!==1||local.policy!==live.policy)throw Error('Unreconciled mapping');
    rows=local.hours;
    checkHistory(rows,historyBoundary,true);
    const last=rows.at(-1);
    if(last&&(last[2]>=live.lo||last[0]+3600000===historyBoundary&&last[2]+1!==live.lo))
      throw Error('Cutover mismatch');
  }
  if(month){
    const part=live.months.find(p=>p.month===month);
    if(part){
      if(!/^history\/live\/[a-f0-9]{64}\.gz$/.test(part.key))throw Error('Bad live key');
      const liveRows=await readIndex(bucket,part.key,true);
      checkHistory(liveRows,historyBoundary,false);
      if(JSON.stringify(historyDays(liveRows))!==JSON.stringify(part.days))throw Error('Daily mismatch');
      rows=rows.concat(liveRows);
    }
    const hours=rows.filter(r=>new Date(r[0]).toISOString().slice(0,7)===month)
      .map(([at,,,w,c,n,t,u,v])=>[at,w,c,n,t,u,v]);
    return {version:1,end:live.end,hours};
  }
  const combined=new Map();
  for(const d of [...historyDays(rows),...live.months.flatMap(p=>p.days)]){
    if(!Array.isArray(d)||d.length!==8||typeof d[0]!=='string'||!/^\d{4}-\d\d-\d\d$/.test(d[0])||
      !d.slice(1,7).every(n=>Number.isSafeInteger(n)&&n>=0)||typeof d[7]!=='string'||!/^\d{1,52}$/.test(d[7]))
      throw Error('Invalid daily data');
    const total=combined.get(d[0])??[d[0],0,0,0,0,0,0,'0'];
    for(let i=1;i<=6;i++)total[i]+=d[i];
    total[7]=String(BigInt(total[7])+BigInt(d[7]));
    if(total[1]>24||total[1]<1||total[5]>Math.min(total[3],total[4])||total[6]>total[4])
      throw Error('Invalid daily totals');
    combined.set(d[0],total);
  }
  return {version:1,end:live.end,days:[...combined.values()]};
}
// The only dynamic route is the accepted public aggregate. Request paths never become storage keys.
const headers={
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
  'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
  'Referrer-Policy':'no-referrer',"Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"
};
export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url);
    const history=url.pathname.match(/^\/history(?:\/(20[2-9][0-9]-(?:0[1-9]|1[0-2])))?[.]json$/);
    if(!history&&url.pathname!=='/public-data.json')return env.ASSETS.fetch(request);
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers});
    const cacheKey=new Request(url.origin+url.pathname);
    const cache=globalThis.caches?.default;
    let response=await cache?.match(cacheKey);
    if(!response){
      const pointer=await env.ARCHIVE.get('current.json');
      const index=pointer&&await pointer.json();
      const key=index?.key;
      if(history){
        try{
          const data=await readHistory(env.ARCHIVE,index,history[1]);
          response=new Response(JSON.stringify(data),{headers:{...headers,'Cache-Control':'public,max-age=60'}});
        }catch{return new Response(null,{status:503,headers});}
      }else{
      if(!/^releases\/[0-9a-f]{64}\.gz$/.test(key))return new Response(null,{status:503,headers});
      const obj=await env.ARCHIVE.get(key);
      if(!obj)return new Response(null,{status:503,headers});
      response=new Response(obj.body.pipeThrough(new DecompressionStream('gzip')),
        {headers:{...headers,'Cache-Control':'public,max-age=60'}});
      }
      if(cache)ctx.waitUntil(cache.put(cacheKey,response.clone()));
    }
    return new Response(request.method==='HEAD'?null:response.body,{headers});
  }
};
