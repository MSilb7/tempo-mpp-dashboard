// Invented RPC only. The authority survives copies/rollbacks of campaign stores.
import test from 'node:test';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,cp,rm,mkdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initializeCampaignAuthority,runGuardedCampaign} from '../lib/campaign-authority.mjs';
import {runMemoCampaign,inspectCampaignStore} from '../lib/memo-campaign.mjs';
import {campaignFixture} from './memo-campaign-fixtures.mjs';
const options={synthetic:true,newBatch:true};
const json=async p=>JSON.parse(await readFile(p,'utf8'));
async function setup(t,settings) {
  const root=await mkdtemp(join(tmpdir(),'campaign-authority-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const f=campaignFixture(settings),authority=join(root,'authority'),home=join(root,'campaign');
  await initializeCampaignAuthority(f.config,authority,{synthetic:true});
  return {...f,root,authority,home,record:()=>json(join(authority,'authority.json')),
    run:(rpc=f.rpc,path=home)=>runGuardedCampaign(f.config,path,authority,rpc,options)};
}
test('every dispatch is charged independently; completed replay is a no-op with conserved payments',async t=>{
  const f=await setup(t);
  const state=await f.run(async(method,params)=>{
    assert.equal((await f.record()).counters.rpc,f.calls.length+1);
    return f.rpc(method,params);
  });
  assert.equal(state.status,'complete');
  assert.deepEqual((await f.record()).counters,state.counters);
  assert.equal((await f.record()).campaignId,state.campaignId);
  const hashes=state.snapshots.flatMap(s=>s.transactionHashes);
  assert.equal(hashes.length,6);assert.equal(new Set(hashes).size,6);
  const before=f.calls.length,manifest=state.latestManifest;
  const replay=await f.run();assert.equal(f.calls.length,before);
  assert.deepEqual(replay.latestManifest,manifest);
  await inspectCampaignStore(f.home);
});
test('old backup cannot renew budgets or bypass binding through the legacy runner',async t=>{
  const f=await setup(t,{runCaps:{rpc:100,logs:1,receipts:1}});
  await f.run();const old=join(f.root,'old');await cp(f.home,old,{recursive:true});
  await f.run();const before=f.calls.length,spent=(await f.record()).counters;
  await assert.rejects(f.run(f.rpc,old),/counters differ/);
  assert.equal(f.calls.length,before);assert.deepEqual((await f.record()).counters,spent);
  await assert.rejects(runMemoCampaign(f.config,old,f.rpc,options),/original authority/);
  assert.equal(f.calls.length,before);
  // A newly initialized replacement authority does not match the bound checkpoint.
  const replacement=join(f.root,'replacement');await initializeCampaignAuthority(f.config,replacement,{synthetic:true});
  await assert.rejects(runGuardedCampaign(f.config,old,replacement,f.rpc,options),/original authority/);
  assert.equal(f.calls.length,before);
});
test('separate campaign copies cannot write concurrently under one authority',async t=>{
  const f=await setup(t);let release,started;
  const gate=new Promise(r=>release=r),ready=new Promise(r=>started=r);
  const first=f.run(async(m,p)=>{if(!f.calls.length){started();await gate;}return f.rpc(m,p);});
  await ready;
  try {await assert.rejects(f.run(f.rpc,join(f.root,'second')),/writer lock exists/);}
  finally {release();}
  assert.equal((await first).status,'complete');
});
test('owner replacement stops dispatch and checkpoint/publication writes, retaining successor lock',async t=>{
  const f=await setup(t);const ownerPath=join(f.authority,'.writer-lock/owner.json');
  await assert.rejects(f.run(async(m,p)=>{
    await writeFile(ownerPath,JSON.stringify({owner:'successor'}));return f.rpc(m,p);
  }),/ownership lost/);
  assert.equal(f.calls.length,1);
  const state=await json(join(f.home,'checkpoint.json'));
  assert.equal(state.latestManifest,null);assert.equal(state.counters.rpc,0);
  assert.equal((await json(ownerPath)).owner,'successor');
  await assert.rejects(f.run(),/writer lock exists/);assert.equal(f.calls.length,1);
});
test('failed RPC remains charged and ordinary retry does not reset allowance',async t=>{
  const f=await setup(t);
  await assert.rejects(f.run(async(m,p)=>{await f.rpc(m,p);throw new Error('synthetic failure');}),/synthetic failure/);
  assert.equal((await f.record()).counters.rpc,1);
  const state=await f.run();assert.equal(state.status,'complete');
  assert.equal(state.counters.rpc,f.calls.length);
});
test('ahead authority after ambiguous reservation blocks before any further dispatch',async t=>{
  const f=await setup(t,{runCaps:{rpc:100,logs:1,receipts:1}});await f.run();
  const record=await f.record();record.counters.rpc++;
  await writeFile(join(f.authority,'authority.json'),JSON.stringify(record));
  const before=f.calls.length;await assert.rejects(f.run(),/counters differ/);
  assert.equal(f.calls.length,before);
});
test('scope, missing/corrupt authority, initialization and path guards fail before RPC',async t=>{
  const f=await setup(t);
  await assert.rejects(initializeCampaignAuthority(f.config,f.authority,{synthetic:true}));
  await assert.rejects(runGuardedCampaign(f.config,f.home,f.authority,f.rpc,{...options,synthetic:false}),/scope mismatch/);
  await assert.rejects(runGuardedCampaign(f.config,f.home,f.authority,f.rpc),/explicit new batch/);
  const changed=structuredClone(f.config);changed.campaignCaps.rpc--;
  await assert.rejects(runGuardedCampaign(changed,f.home,f.authority,f.rpc,options),/scope mismatch/);
  await assert.rejects(f.run(f.rpc,f.authority),/disjoint/);
  const link=join(f.root,'alias');await symlink(f.authority,link);
  await assert.rejects(runGuardedCampaign(f.config,f.home,link,f.rpc,options),/symlink/);
  await writeFile(join(f.authority,'authority.json'),'{}');await assert.rejects(f.run(),/shape/);
  await rm(join(f.authority,'authority.json'));await assert.rejects(f.run(),/ENOENT/);
  assert.equal(f.calls.length,0);
});
test('existing unguarded campaign needs explicit reviewed migration',async t=>{
  const f=await setup(t,{runCaps:{rpc:100,logs:1,receipts:1}});
  await runMemoCampaign(f.config,f.home,f.rpc,options);const before=f.calls.length;
  await assert.rejects(f.run(),/reviewed authority migration/);assert.equal(f.calls.length,before);
});
test('abandoned lock never expires or automatically takes over',async t=>{
  const f=await setup(t);await mkdir(join(f.authority,'.writer-lock'));
  await assert.rejects(f.run(),/writer lock exists/);assert.equal(f.calls.length,0);
});

test('ownership loss at final chain check prevents a new serving manifest',async t=>{
  const f=await setup(t);
  await runMemoCampaign(f.config,join(f.root,'baseline'),f.rpc,options);
  const total=f.calls.length;f.calls.length=0;
  await assert.rejects(f.run(async(m,p)=>{
    const response=await f.rpc(m,p);
    if(f.calls.length===total) {
      const record=await f.record();record.generation++;
      await writeFile(join(f.authority,'authority.json'),JSON.stringify(record));
    }
    return response;
  }),/continuity changed/);
  assert.equal(f.calls.length,total);
  const state=await json(join(f.home,'checkpoint.json'));
  assert.equal(state.latestManifest,null);
  await assert.rejects(readFile(join(f.home,'manifests')),{code:'ENOENT'});
});
test('CLI initializes an ignored authority without dispatch and refuses reset or external path',async t=>{
  const root=fileURLToPath(new URL('../',import.meta.url));
  await mkdir(join(root,'.local'),{recursive:true});
  const home=await mkdtemp(join(root,'.local/authority-cli-'));
  t.after(()=>rm(home,{recursive:true,force:true}));
  const f=campaignFixture(),config=join(home,'config.json');
  await writeFile(config,JSON.stringify(f.config));
  const script=join(root,'scripts/guarded-campaign.mjs'),authority=home+'-authority';
  t.after(()=>rm(authority,{recursive:true,force:true}));
  const execute=promisify(execFile);
  const output=await execute(process.execPath,[script,'init',config,authority]);
  assert.equal(JSON.parse(output.stdout).authorityId,(await json(join(authority,'authority.json'))).authorityId);
  assert.deepEqual((await json(join(authority,'authority.json'))).counters,{rpc:0,logs:0,receipts:0});
  await assert.rejects(execute(process.execPath,[script,'init',config,authority]));
  await assert.rejects(execute(process.execPath,[script,'init',config,join(tmpdir(),'outside-authority')]));
});

test('hourly log and receipt denials stop before dispatch and preserve lifetime accounting',async t=>{
  for(const denied of ['eth_getLogs','eth_getTransactionReceipt']) {
    const f=await setup(t);
    const attempts=[];
    const hourly={...options,reserveHourly:async method=>{
      attempts.push(method);
      if(method===denied) throw new Error('Hourly request cap exhausted');
    }};
    await assert.rejects(runGuardedCampaign(f.config,f.home,f.authority,f.rpc,hourly),/Hourly request cap exhausted/);
    assert.equal(attempts.at(-1),denied);
    assert.ok(!f.calls.some(([method])=>method===denied));
    const {counters}=await f.record();
    assert.equal(counters.rpc,f.calls.length);
    assert.equal(counters.logs,f.calls.filter(([method])=>method==='eth_getLogs').length);
    assert.equal(counters.receipts,f.calls.filter(([method])=>method==='eth_getTransactionReceipt').length);
  }
});

test('one aligned UTC hour keeps canonical movements and replay does not dispatch',async t=>{
  const f=await setup(t,{days:1});
  const config=structuredClone(f.config);
  const [segment]=config.segments;
  segment.endUtc=segment.startUtc.replace('T00:00:00Z','T01:00:00Z');
  const authority=join(f.root,'hour-authority');
  await initializeCampaignAuthority(config,authority,{synthetic:true});
  await assert.rejects(runMemoCampaign(config,f.home,f.rpc,options),/durable hourly reservation/);
  await assert.rejects(runGuardedCampaign(config,f.home,authority,f.rpc,options),/durable hourly reservation/);
  assert.equal(f.calls.length,0);
  const metered={...options,reserveHourly:async()=>{}};
  const state=await runGuardedCampaign(config,f.home,authority,f.rpc,metered);
  assert.equal(state.status,'complete');
  assert.equal(state.snapshots.flatMap(snapshot=>snapshot.transactionHashes).length,2);
  const calls=f.calls.length;
  await runGuardedCampaign(config,f.home,authority,f.rpc,metered);
  assert.equal(f.calls.length,calls);
});
