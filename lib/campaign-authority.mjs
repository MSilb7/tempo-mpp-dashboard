// Opt-in continuity for cooperating local campaign writers. Keep this store outside
// campaign backups. It is NOT a cloud authority, expiring lease or SQLMesh fence.
import {checkPipelineOwner} from './pipeline-owner.mjs';
import {mkdir,readFile,readdir,lstat,realpath,rm,open} from 'node:fs/promises';
import {resolve,join,sep,dirname} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {atomicMemoWrite} from './memo-discover.mjs';
import {runMemoCampaign,validateCampaignConfig,inspectCampaignStore,campaignSearch} from './memo-campaign.mjs';
const stable=v=>JSON.stringify(v,(_k,x)=>x && typeof x==='object' && !Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const identity=(config,synthetic)=>createHash('sha256').update(stable({config,synthetic})).digest('hex');
const counters=()=>({rpc:0,logs:0,receipts:0});
const methods=new Set(['eth_chainId','eth_getBlockByNumber','eth_getTransactionReceipt','eth_getLogs']);
const uuid=v=>typeof v==='string' && /^[a-f0-9-]{36}$/.test(v);
const check=(ok,message)=>{if(!ok) throw new Error(message);};
async function readSmall(path) {
  const stat=await lstat(path);
  check(stat.isFile() && !stat.isSymbolicLink() && stat.size<=16384,'Invalid authority file');
  return JSON.parse(await readFile(path,'utf8'));
}
async function syncDirectory(home) {const fd=await open(home,'r');try {await fd.sync();} finally {await fd.close();}}
function valid(record,config,synthetic) {
  check(record && Object.keys(record).sort().join(',')===['schemaVersion','kind','authorityId','campaignId','synthetic','caps','generation','counters'].sort().join(','), 'Invalid authority shape');
  check(record.schemaVersion===1 && record.kind==='local-campaign-authority' && uuid(record.authorityId) && record.synthetic===synthetic &&
    record.campaignId===identity(config,synthetic) && stable(record.caps)===stable(config.campaignCaps) &&
    Number.isSafeInteger(record.generation) && record.generation>=0,'Authority scope mismatch');
  check(record.counters && Object.keys(record.counters).sort().join(',')==='logs,receipts,rpc','Invalid authority counters');
  for(const k of Object.keys(counters())) check(Number.isSafeInteger(record.counters[k]) && record.counters[k]>=0 && record.counters[k]<=record.caps[k],'Invalid authority counters');
  check(record.counters.logs+record.counters.receipts<=record.counters.rpc,'Invalid authority counters');
}
export async function initializeCampaignAuthority(input,directory,{synthetic=false}={}) {
  check(typeof synthetic==='boolean','Invalid provenance mode');
  const config=validateCampaignConfig(input),home=resolve(directory);
  // No automatic recreation: a missing authority for an existing campaign is a
  // recovery incident, not permission to reset counters.
  await mkdir(home,{mode:0o700});
  const record={schemaVersion:1,kind:'local-campaign-authority',authorityId:randomUUID(),campaignId:identity(config,synthetic),
    synthetic,caps:config.campaignCaps,generation:0,counters:counters()};
  await atomicMemoWrite(join(home,'authority.json'),record);
  await syncDirectory(dirname(home));
  return {authorityId:record.authorityId,campaignId:record.campaignId};
}
export async function runGuardedCampaign(input,directory,authorityDirectory,rpc,{newBatch=false,synthetic=false,reserveHourly=null,expectedScope}={}) {
  await checkPipelineOwner(authorityDirectory);
  check(reserveHourly===null || typeof reserveHourly==='function','Invalid hourly reservation hook');
  check(newBatch===true && typeof synthetic==='boolean','Guarded execution requires an explicit new batch');
  const config=validateCampaignConfig(input),originalAuthority=resolve(authorityDirectory),originalHome=resolve(directory);
  const hourly = config.segments.some(s => Date.parse(s.endUtc) - Date.parse(s.startUtc) === 3600000);
  check(!hourly || reserveHourly !== null, 'Hourly campaign requires durable hourly reservation');
  campaignSearch(config, !synthetic && expectedScope === undefined ? 'broad' : expectedScope);
  check(!(await lstat(originalAuthority)).isSymbolicLink(),'Authority root cannot be a symlink');
  const authorityHome=await realpath(originalAuthority);
  await mkdir(originalHome,{recursive:true,mode:0o700});
  check(!(await lstat(originalHome)).isSymbolicLink(),'Campaign root cannot be a symlink');
  const home=await realpath(originalHome);
  check(home!==authorityHome && !home.startsWith(authorityHome+sep) && !authorityHome.startsWith(home+sep),'Authority and campaign stores must be disjoint');
  check((await readdir(authorityHome)).every(n=>n==='authority.json' || n==='.writer-lock' || n==='.pipeline.json'),'Unexpected authority dependency');
  const path=join(authorityHome,'authority.json'),lock=join(authorityHome,'.writer-lock'),ownerPath=join(lock,'owner.json'),owner=randomUUID();
  // No TTL/takeover: an interrupted lock blocks until a stopped writer is proven.
  await mkdir(lock,{mode:0o700}).catch(()=>{throw new Error('Authority writer lock exists; verify stopped writer before recovery');});
  let record,owned=false,poisoned=false;
  try {
    await atomicMemoWrite(ownerPath,{owner});owned=true;
    record=await readSmall(path);valid(record,config,synthetic);
    check(record.generation<Number.MAX_SAFE_INTEGER,'Authority generation exhausted');
    record.generation++;
    await atomicMemoWrite(path,record);
    const assertOwned=async()=>{
      await checkPipelineOwner(authorityHome);
      check(!poisoned,'Authority session requires recovery');
      check((await readSmall(ownerPath)).owner===owner,'Authority ownership lost');
      check(stable(await readSmall(path))===stable(record),'Authority continuity changed');
    };
    const continuity={
      id:record.authorityId,
      hourlyMetered: hourly,
      assertOwned,
      async reconcile(local) {
        await assertOwned();
        check(stable(local)===stable(record.counters),'Authority/checkpoint counters differ; recovery required');
      },
      async reserve(method,next) {
        await assertOwned();check(methods.has(method),'Invalid reserved method');
        const expected={...record.counters,rpc:record.counters.rpc+1};
        if(method==='eth_getLogs') expected.logs++;
        if(method==='eth_getTransactionReceipt') expected.receipts++;
        check(stable(next)===stable(expected),'Authority request sequence mismatch');
        for(const k of Object.keys(expected)) check(expected[k]<=record.caps[k],'Authority budget exhausted');
        if(reserveHourly) {
          await reserveHourly(method);
          await assertOwned();
        }
        const replacement={...record,counters:expected};
        // An ambiguous write stays charged/blocked. Never refund a reservation.
        try {await atomicMemoWrite(path,replacement);record=replacement;} catch(e) {poisoned=true;throw e;}
      },
    };
    return await runMemoCampaign(config,home,rpc,{newBatch,synthetic,continuity,expectedScope});
  } finally {
    // A replaced/missing owner must never cause deletion of a successor's lock.
    if(owned && (await readSmall(ownerPath).catch(()=>null))?.owner===owner) {
      await rm(lock,{recursive:true});await syncDirectory(authorityHome);
    }
  }
}


// Called only while the migration supervisor owns the legacy directory lock.
// A reviewed checkpoint + ledger digest pins the selected current local history.
export async function migrateCampaignAuthority(directory,authorityDirectory,{lockToken,checkpointSha256,ledgerSha256}) {
 const home=resolve(directory),lock=join(home,'.writer-lock','migration-owner.json');
 const assertLock=async()=>check((await readSmall(lock)).token===lockToken,'Migration ownership lost');
 await assertLock();
 const raw=await readFile(join(home,'checkpoint.json')),ledger=await readFile(join(home,'requests.jsonl'));
 check(createHash('sha256').update(raw).digest('hex')===checkpointSha256 && createHash('sha256').update(ledger).digest('hex')===ledgerSha256,'Reviewed migration input changed');
 const state=JSON.parse(raw);check(!state.authorityId,'Campaign already bound');
 const report=await inspectCampaignStore(home);
 // Ambiguous interrupted state requires separate reconciliation, never refund.
 check(stable(report.checkpointCounters)===stable(report.chargedCounters),'Checkpoint trails charged ledger; reconciliation required');
 check(!state.runs.some(r=>r.status==='running'),'Interrupted run requires reconciliation');
 const config=validateCampaignConfig(state.config),authority=resolve(authorityDirectory);
 check(home!==authority && !home.startsWith(authority+sep) && !authority.startsWith(home+sep),'Stores must be disjoint');
 const record={schemaVersion:1,kind:'local-campaign-authority',authorityId:randomUUID(),campaignId:report.campaignId,synthetic:state.synthetic,caps:config.campaignCaps,generation:0,counters:report.chargedCounters};
 valid(record,config,state.synthetic);await mkdir(authority,{mode:0o700});
 await atomicMemoWrite(join(authority,'authority.json'),record);await syncDirectory(dirname(authority));
 await assertLock();state.authorityId=record.authorityId;await atomicMemoWrite(join(home,'checkpoint.json'),state);
 return {campaignId:report.campaignId,counters:record.counters,config,synthetic:state.synthetic};
}
