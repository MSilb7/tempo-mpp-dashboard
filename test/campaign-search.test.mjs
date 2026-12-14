import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { campaignFixture } from './memo-campaign-fixtures.mjs';
import { campaignSearch, runMemoCampaign, validateCampaignManifest } from '../lib/memo-campaign.mjs';
import { initializeCampaignAuthority, runGuardedCampaign } from '../lib/campaign-authority.mjs';

async function temporary(t) {
  const path = await mkdtemp(join(tmpdir(),'campaign-search-'));
  t.after(() => rm(path,{recursive:true,force:true}));
  return path;
}
const broad = {tokens:'all-native',fingerprints:'any'};

test('legacy targeted job is rejected before a broad backfill can charge or dispatch', async t => {
  const root = await temporary(t);
  const {config,calls,rpc} = campaignFixture();
  const authority = join(root,'budget');
  await initializeCampaignAuthority(config,authority);
  const record = join(authority,'authority.json');
  const before = await readFile(record);
  await assert.rejects(runGuardedCampaign(config,join(root,'campaign'),authority,rpc,{newBatch:true}), /scope mismatch/);
  await assert.rejects(runMemoCampaign(config,join(root,'legacy'),rpc,{newBatch:true}), /scope mismatch/);
  assert.deepEqual(await readFile(record),before);
  assert.deepEqual(calls,[]);
  assert.throws(() => campaignSearch({...config,...broad},'targeted'), /scope mismatch/);
  assert.equal(campaignSearch(config,'targeted').searchScope,'targeted');
});

test('partial broad and complete targeted jobs retain distinct labels through replay', async t => {
  const root = await temporary(t);
  for (const searchScope of ['broad','targeted']) {
    const f = campaignFixture({days:1,runCaps:{rpc:100,logs:2,receipts:searchScope==='broad'?1:2}});
    const config = searchScope==='broad' ? {...f.config,...broad} : f.config;
    const home = join(root,searchScope);
    const state = await runMemoCampaign(config,home,f.rpc,{synthetic:true,newBatch:true,expectedScope:searchScope});
    assert.equal(state.runs[0].searchScope,searchScope);
    const path = join(home,state.latestManifest.file);
    const m = JSON.parse(await readFile(path));
    assert.equal(m.searchScope,searchScope);
    m.searchScope = searchScope==='broad'?'targeted':'broad';
    await assert.rejects(validateCampaignManifest(m,home),/scope mismatch/);
    delete m.searchScope;
    await writeFile(path,JSON.stringify(m));
    const report = JSON.parse(execFileSync(process.execPath,['scripts/memo-campaign.mjs','scope',path]));
    assert.equal(report.searchScope,searchScope);
    assert.equal(report.segmentUnit,'day');
    assert.equal(report.synthetic,true);
    assert.equal(report.chainId,config.chainId);
    assert.equal(report.ranges[0].startUtc,config.segments[0].startUtc);
    assert.equal(report.receiptsPending,searchScope==='broad'?1:0);
    assert.equal(report.chainCompletenessVerified,false);
  }
});
