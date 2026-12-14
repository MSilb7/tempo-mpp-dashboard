import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { campaignFixture } from './memo-campaign-fixtures.mjs';
import { runMemoCampaign, validateCampaignManifest } from '../lib/memo-campaign.mjs';
import { discoverMemoWindow } from '../lib/memo-discover.mjs';

const broad = { tokens: 'all-native', fingerprints: 'any' };
const memo = version => '0xef1ed712' + version + '99'.repeat(27);
const address = n => '0x20c000000000000000000000' + n.toString(16).padStart(16, '0');
async function temporary(t) {
  const home = await mkdtemp(join(tmpdir(), 'broad-mpp-'));
  t.after(() => rm(home, {recursive:true, force:true}));
  return home;
}

test('topic-only discovery preserves unrecognized versions and excludes unrelated transfers', async t => {
  const home = await temporary(t);
  const f = campaignFixture({days:1, receiptsPerDay:7});
  const rows = [...f.receipts.values()];
  rows[1].logs[1].topics[3] = memo('01');
  for (const log of rows[2].logs) log.address = address(234);
  rows[2].logs[1].topics[3] = memo('01');
  rows[3].logs[1].topics[3] = memo('02');
  rows[4].logs[1].topics[3] = memo('ff');
  rows[5].logs[1].topics[3] = '0x' + 'ab'.repeat(32);
  for (const log of rows[6].logs) log.address = '0x20c0' + 'a'.repeat(36);
  const config = {...f.config, ...broad};
  const state = await runMemoCampaign(config, home, f.rpc, {synthetic:true,newBatch:true});
  assert.equal(state.counters.receipts, 3);
  assert.equal(Object.hasOwn(f.calls.find(([method]) => method === 'eth_getLogs')[1][0], 'address'), false);
  const manifest = JSON.parse(await readFile(join(home, state.latestManifest.file)));
  const d = manifest.windows[0].discovery;
  assert.deepEqual(d.review.map(r => [r.version,r.native]), [[2,true],[255,true],[1,false]]);
  assert.equal(d.candidates.length,3);
  assert.equal(d.chainCompletenessVerified,false);
  await validateCampaignManifest(manifest,home);
  d.review[0].version = 1;
  await assert.rejects(validateCampaignManifest(manifest,home),/review evidence/);
  await assert.rejects(runMemoCampaign(f.config,home,f.rpc,{synthetic:true,newBatch:true}));
});

test('broad batches replay over 20 unlisted token addresses without widening legacy selectors', async t => {
  const home = await temporary(t);
  const f = campaignFixture({days:1,receiptsPerDay:22,batchSize:25});
  let n = 0;
  for (const r of f.receipts.values()) {
    for (const log of r.logs) log.address = address(n);
    n++;
  }
  const state = await runMemoCampaign({...f.config,...broad},home,f.rpc,{synthetic:true,newBatch:true});
  const snapshot = JSON.parse(await readFile(join(home,state.snapshots[0].file)));
  assert.equal(snapshot.coverage.tokenAllowlist.length,22);
  assert.equal(snapshot.transfers.length,22);
  const window = {chainId:'4217',fromBlock:1001,toBlock:1001,...broad};
  await assert.rejects(discoverMemoWindow({...window,fingerprints:[]},f.rpc));
  await assert.rejects(discoverMemoWindow({...window,tokens:[]},f.rpc));
});

test('partial log budget still verifies discovered native candidates', async t => {
  const home = await temporary(t);
  const f = campaignFixture({days:1,blocksPerDay:2,runCaps:{rpc:80,logs:1,receipts:2}});
  const state = await runMemoCampaign({...f.config,...broad,windowBlocks:1},home,f.rpc,{synthetic:true,newBatch:true});
  assert.equal(state.status,'partial');
  assert.equal(state.counters.receipts,1);
  assert.equal(state.windows[1].discovery,null);
});

test('future-only hours retain the tagged log without fetching receipts or inventing payments', async t => {
  const home = await temporary(t);
  const f = campaignFixture({days:1,receiptsPerDay:1});
  const log = [...f.receipts.values()][0].logs[1];
  log.topics[3] = memo('00');
  const state = await runMemoCampaign({...f.config,...broad},home,f.rpc,{synthetic:true,newBatch:true});
  assert.equal(state.counters.receipts,0);
  assert.equal(state.snapshots.length,0);
  assert.equal(state.windows[0].discovery.review[0].version,0);
  assert.equal(state.windows[0].discovery.review[0].evidence.topics[3],memo('00'));
});

test('an unpaired native memo blocks publication and retains the receipt debit', async t => {
  const home = await temporary(t);
  const f = campaignFixture({days:1,receiptsPerDay:1});
  [...f.receipts.values()][0].logs.shift();
  const config = {...f.config,...broad};
  await assert.rejects(runMemoCampaign(config,home,f.rpc,{synthetic:true,newBatch:true}),/Unpaired/);
  const state = JSON.parse(await readFile(join(home,'checkpoint.json')));
  assert.equal(state.counters.receipts,1);
  assert.equal(state.servingValid,false);
  assert.equal(state.snapshots.length,0);
});
