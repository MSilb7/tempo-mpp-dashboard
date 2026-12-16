import {gunzipSync} from 'node:zlib';
// One private hour per process. The supervisor owns the lock and dispatch budget.
import {readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {acquire,network} from './hourly.mjs';
import {privateAcquisitionDirectory} from '../lib/memo-discover.mjs';
import {slowDown,initialPace} from '../lib/free-rpc.mjs';

export const FIRST=Date.parse('2026-01-16T20:00:00Z'),CUT=Date.parse('2026-12-15T13:00:00Z');
export async function localHour(at,delay){
  if(!Number.isSafeInteger(at)||at%3600000||at<FIRST||at>=CUT||
     !Number.isInteger(delay)||delay<350||delay>2000)throw Error('Archive bounds');
  process.umask(0o077);
  const repo=fileURLToPath(new URL('../',import.meta.url));
  const path=await privateAcquisitionDirectory(repo,join(repo,'.local/history-v1/hours',String(at)));
  const local=key=>{
    if(!new RegExp('^hours/'+at+'/(discovery|facts|[0-9]+)[.]gz$').test(key))throw Error('Key');
    return join(path,key.split('/')[2]);
  };
  const bucket={async get(key){
    try{return new Response(await readFile(local(key)));}
    catch(e){if(e.code!=='ENOENT')throw e;return null;}
  }};
  const rpc=network(delay);
  try{
    let upper;
    if(at+3600000<CUT){
      try{
        const next=JSON.parse(gunzipSync(await readFile(join(repo,'.local/history-v1/hours',String(at+3600000),'facts.gz'))));
        if(next.at===at+3600000)upper=next.lo;
      }catch(e){if(e.code!=='ENOENT')throw e;}
    }
    const h=await acquire(bucket,rpc,at,async(key,b)=>{
      const dest=local(key);
      await writeFile(dest+'.part',b);
      await rename(dest+'.part',dest);
    },{upper});
    return {at,count:h.count,eligible:h.rows.length,manifest:h.manifest,stats:rpc.stats()};
  }catch(e){
    const pace=slowDown({...initialPace,delayMs:delay},e);
    return {at,error:String(e.message).slice(0,80),resumeAt:pace.resumeAt,stats:rpc.stats()};
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(process.argv[2]!=='--broad-all-native')throw Error('Expected --broad-all-native');
  console.log(JSON.stringify(await localHour(Number(process.argv[3]),Number(process.argv[4]))));
}
