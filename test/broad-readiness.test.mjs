import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { campaignFixture } from './memo-campaign-fixtures.mjs';
import { initializeCampaignAuthority, runGuardedCampaign } from '../lib/campaign-authority.mjs';
import { ingest } from '../lib/ingest.mjs';

test('offline reconciliation preserves the original prefix and rejects gaps and tampering', async t => {
  const root = await mkdtemp(join(tmpdir(),'broad-readiness-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const f = campaignFixture({days:1,runCaps:{rpc:100,logs:2,receipts:1}});
  const segment = f.config.segments[0];
  segment.endUtc='2026-01-01T01:00:00Z';
  const stamp=segment.startUtc.slice(0,13);
  const config={...f.config,tokens:'all-native',fingerprints:'any'};
  const authority=join(root,'budget');
  await initializeCampaignAuthority(config,authority,{synthetic:true});
  const state=await runGuardedCampaign(config,
    join(root,stamp+'-campaign'),authority,f.rpc,{synthetic:true,reserveHourly:async()=>{},newBatch:true,expectedScope:'broad'});
  const key=state.latestManifest.sha256;
  const warehouse=join(root,stamp+'-warehouse');
  await mkdir(warehouse);
  await mkdir(join(root,'snapshots'));
  await writeFile(join(warehouse,'latest.json'),JSON.stringify({acquisition:{
    manifestSha256:key,requestedDays:[{receiptsVerified:1}]}}));
  const check=(end=segment.endUtc)=>JSON.parse(execFileSync(process.execPath,
    ['scripts/broad-readiness.mjs',root,root,segment.startUtc,end],{stdio:'pipe'}));
  const index=join(root,'index.json');
  await writeFile(index,'{}');
  assert.throws(()=>check(),/Unverified candidates/);
  const transactionHashes=[...f.receipts.keys()].filter(h=>!state.snapshots[0].transactionHashes.includes(h));
  const snap=await ingest({chainId:'4217',tokens:'all-native',transactionHashes},f.rpc,
    {synthetic:true,source:new URL(f.config.endpoint).origin});
  const bytes=JSON.stringify(snap);
  const sha256=createHash('sha256').update(bytes).digest('hex');
  const file='snapshots/'+sha256+'.json';
  await writeFile(join(root,file),bytes);
  await writeFile(index,JSON.stringify({[key]:{hour:segment.startUtc,searchScope:'broad',
    failures:{},refs:[{sha256,file,transactionHashes}]}}));
  const result=check();
  assert.equal(result.synthetic,true);
  assert.deepEqual(result.totals,{discovered:2,warehouseReceipts:1,supplementalReceipts:1,eligibleMovements:2});
  assert.throws(()=>check('2026-01-01T02:00:00Z'),/ENOENT/);
  await writeFile(join(root,file),'{}');
  assert.throws(()=>check(),/Snapshot artifact changed/);
});
