import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { campaignFixture } from './memo-campaign-fixtures.mjs';
import { runMemoCampaign, validateCampaignManifest } from '../lib/memo-campaign.mjs';
const run = (f, dir, extra = {}) => runMemoCampaign(f.config, dir, f.rpc, { newBatch: true, synthetic: true, ...extra });
const home = () => mkdtemp(join(tmpdir(), 'memo-campaign-'));
const manifest = async (dir, s) => JSON.parse(await readFile(join(dir, s.latestManifest.file), 'utf8'));

test('multi-day acquisition meters every RPC, verifies candidates and is idempotent after completion', async () => {
  const dir = await home(); const f = campaignFixture();
  try {
    const state = await run(f, dir); const m = await manifest(dir, state);
    assert.equal(state.status, 'complete'); assert.equal(state.counters.rpc, f.calls.length);
    assert.equal(state.counters.receipts, 6); assert.equal(state.counters.logs, 3);
    assert.equal(m.synthetic, true); assert.equal(m.chainCompletenessVerified, false);
    assert.deepEqual(m.windows.map(w => w.verifiedHashes.length), [2,2,2]);
    await validateCampaignManifest(m, dir);
    const calls = f.calls.length; const snapshotFiles = state.snapshots.map(s => s.file);
    const again = await run(f, dir);
    assert.equal(f.calls.length, calls); assert.deepEqual(again.snapshots.map(s => s.file), snapshotFiles);
    assert.equal(again.runs.length, 1);
    const ledger = (await readFile(join(dir, 'requests.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
    assert.equal(ledger.length, calls); assert.equal(ledger.at(-1).seq, calls);
  } finally { await rm(dir, { recursive: true }); }
});

test('discovery and receipt round-robin span days across explicit bounded batches', async () => {
  const dir = await home();
  const f = campaignFixture({ receiptsPerDay: 3, batchSize: 1, runCaps: { rpc: 100, logs: 1, receipts: 1 } });
  try {
    const first = await run(f, dir); assert.equal(first.counters.logs, 1); assert.equal(first.counters.receipts, 0);
    const second = await run(f, dir); assert.equal(second.counters.logs, 2); assert.equal(second.counters.receipts, 0);
    const third = await run(f, dir); assert.equal(third.counters.logs, 3); assert.equal(third.counters.receipts, 1);
    const fourth = await run(f, dir); const fifth = await run(f, dir);
    assert.deepEqual((await manifest(dir, fifth)).windows.map(w => w.verifiedHashes.length), [1,1,1]);
    for (const r of fifth.runs) {
      assert.ok(r.counters.rpc <= 100); assert.ok(r.counters.logs <= 1); assert.ok(r.counters.receipts <= 1);
    }
    const before = f.calls.length;
    await run(f, dir, { newBatch: false }); assert.equal(f.calls.length, before);
    assert.equal(fourth.counters.rpc < fifth.counters.rpc, true);
  } finally { await rm(dir, { recursive: true }); }
});

test('all control and failed calls consume durable budgets; exhaustion refuses dispatch', async () => {
  const dir = await home();
  const f = campaignFixture({ campaignCaps: { rpc: 4, logs: 1, receipts: 1 }, runCaps: { rpc: 4, logs: 1, receipts: 1 } });
  try {
    const state = await run(f, dir); assert.equal(state.status, 'pending-budget'); assert.equal(f.calls.length, 4);
    assert.equal(state.latestManifest, null); assert.equal(state.servingValid, false);
    const again = await run(f, dir); assert.equal(f.calls.length, 4); assert.equal(again.counters.rpc, 4); assert.equal(again.runs.length, state.runs.length);
    const changed = structuredClone(f.config); changed.campaignCaps.rpc = 5;
    await assert.rejects(runMemoCampaign(changed, dir, f.rpc, { newBatch: true, synthetic: true }), /scope|state/);
  } finally { await rm(dir, { recursive: true }); }
});

test('interrupted receipt batch is charged, remains pending and retries only via explicit new batch', async () => {
  const dir = await home(); const f = campaignFixture(); let failed = false;
  const original = f.rpc;
  f.rpc = async (method, params) => {
    if (method === 'eth_getTransactionReceipt' && !failed) { failed = true; throw new Error('simulated interrupted receipt'); }
    return original(method, params);
  };
  try {
    await assert.rejects(run(f, dir), /interrupted receipt/);
    const stopped = JSON.parse(await readFile(join(dir, 'checkpoint.json')));
    assert.equal(stopped.status, 'pending-error'); assert.equal(stopped.counters.receipts, 1); assert.equal(stopped.snapshots.length, 0);
    const state = await run(f, dir);
    assert.equal(state.status, 'complete'); assert.equal(state.counters.receipts, 7);
    assert.equal(state.snapshots.flatMap(s => s.transactionHashes).length, 6);
  } finally { await rm(dir, { recursive: true }); }
});

test('crash recovery derives lost checkpoint counters from fsynced request ledger, never resetting spent budget', async () => {
  const dir = await home(); const f = campaignFixture({ runCaps: { rpc: 100, logs: 1, receipts: 1 } });
  try {
    await run(f, dir);
    const path = join(dir, 'checkpoint.json'); const state = JSON.parse(await readFile(path));
    state.runs.at(-1).status = 'running'; state.runs.at(-1).endedAt = null;
    for (const key of ['rpc','logs','receipts']) { state.counters[key] = 0; state.runs.at(-1).counters[key] = 0; }
    await writeFile(path, JSON.stringify(state));
    const next = await run(f, dir);
    assert.equal(next.runs[0].status, 'interrupted'); assert.equal(next.runs[0].counters.logs, 1);
    assert.equal(next.counters.logs, 2);
    await writeFile(join(dir, 'requests.jsonl'), '{"seq":');
    const before = f.calls.length;
    await assert.rejects(run(f, dir), /Interrupted request ledger/); assert.equal(f.calls.length, before);
  } finally { await rm(dir, { recursive: true }); }
});

test('reordered config resumes and altered snapshot blocks publication before network', async () => {
  const dir = await home(); const f = campaignFixture({ runCaps: { rpc: 100, logs: 3, receipts: 1 } });
  try {
    const state = await run(f, dir);
    f.config = Object.fromEntries(Object.entries(f.config).reverse());
    await run(f, dir, { newBatch: false });
    await writeFile(join(dir, state.snapshots[0].file), '{}');
    const before = f.calls.length;
    await assert.rejects(run(f, dir), /artifact changed/); assert.equal(f.calls.length, before);
  } finally { await rm(dir, { recursive: true }); }
});

test('failed completion anchor prevents a new manifest while preserving a previous immutable good revision', async () => {
  const dir = await home(); const f = campaignFixture({ runCaps: { rpc: 100, logs: 3, receipts: 1 } });
  try {
    const first = await run(f, dir); const saved = await readFile(join(dir, first.latestManifest.file));
    const original = f.rpc; let seen = 0;
    f.rpc = async (method, params) => {
      const result = await original(method, params);
      if (method === 'eth_getBlockByNumber' && params[0] === '0x3e9' && ++seen >= 2) result.hash = '0x' + 'f'.repeat(64);
      return result;
    };
    await assert.rejects(run(f, dir), /anchor changed/);
    const state = JSON.parse(await readFile(join(dir, 'checkpoint.json')));
    assert.equal(state.servingValid, false); assert.deepEqual(state.latestManifest, first.latestManifest);
    assert.deepEqual(await readFile(join(dir, first.latestManifest.file)), saved);
  } finally { await rm(dir, { recursive: true }); }
});

test('overlapping campaigns preserve canonical movement IDs and no single manifest repeats a receipt', async () => {
  const dirs = [await home(), await home()];
  try {
    const f = campaignFixture(); const a = await run(f, dirs[0]);
    const g = campaignFixture(); g.config.segments = g.config.segments.slice(1);
    const b = await run(g, dirs[1]);
    const rows = [];
    for (const [i, state] of [a,b].entries()) for (const ref of state.snapshots)
      rows.push(...JSON.parse(await readFile(join(dirs[i], ref.file))).transfers);
    assert.equal(rows.length, 10); assert.equal(new Set(rows.map(r => r.id)).size, 6);
    const duplicate = await manifest(dirs[0], a); duplicate.snapshots.push(duplicate.snapshots[0]);
    await assert.rejects(validateCampaignManifest(duplicate, dirs[0]));
  } finally { await Promise.all(dirs.map(d => rm(d, { recursive: true }))); }
});

test('zero-result days are queried with zero selected receipts without claiming chain completeness', async () => {
  const dir = await home(); const f = campaignFixture({ receiptsPerDay: 0 });
  try {
    const state = await run(f, dir); const m = await manifest(dir, state);
    assert.equal(state.status, 'complete'); assert.equal(m.snapshots.length, 0);
    assert.ok(m.windows.every(w => w.queryCompleted && w.candidateHashes.length === 0));
    assert.equal(m.chainCompletenessVerified, false);
  } finally { await rm(dir, { recursive: true }); }
});

test('HTTP 402 errors stop once, charge the failed call and never publish', async () => {
  const dir = await home(); const f = campaignFixture();
  f.rpc = async () => { f.calls.push('failed'); throw new Error('Public RPC HTTP 402; no payment attempted'); };
  try {
    await assert.rejects(run(f, dir), /402/);
    const state = JSON.parse(await readFile(join(dir, 'checkpoint.json')));
    assert.equal(state.counters.rpc, 1); assert.equal(f.calls.length, 1); assert.equal(state.latestManifest, null);
  } finally { await rm(dir, { recursive: true }); }
});
test('manifest chronology cannot predate receipts or claim a future acquisition', async () => {
  const dir = await home(); const f = campaignFixture();
  try {
    const state = await run(f, dir); const m = await manifest(dir, state);
    const before = structuredClone(m); before.observedAt = '2026-01-01T00:00:00Z';
    await assert.rejects(validateCampaignManifest(before, dir), /chronology/);
    const future = structuredClone(m); future.observedAt = new Date(Date.now() + 86400000).toISOString();
    await assert.rejects(validateCampaignManifest(future, dir));
    const mixed = structuredClone(m); mixed.synthetic = false;
    await assert.rejects(validateCampaignManifest(mixed, dir));
  } finally { await rm(dir, { recursive: true }); }
});
test('receipt timestamp must match its exact UTC segment even when range edge anchors pass', async () => {
  const dir = await home(); const f = campaignFixture({ blocksPerDay: 3 });
  try {
    // Interior block is plausible by height/hash but its timestamp belongs to the following day.
    f.blocks.get('0x3ea').timestamp = f.blocks.get('0x3ec').timestamp;
    await assert.rejects(run(f, dir), /timestamp outside candidate UTC day/);
    const state = JSON.parse(await readFile(join(dir, 'checkpoint.json')));
    assert.equal(state.status, 'pending-error'); assert.equal(state.servingValid, false); assert.equal(state.latestManifest, null);
  } finally { await rm(dir, { recursive: true }); }
});
test('missing checkpoint cannot reset an existing spent request ledger or orphaned evidence store', async () => {
  const dir = await home(); const f = campaignFixture({ runCaps: { rpc: 4, logs: 1, receipts: 1 } });
  try {
    await run(f, dir);
    const ledger = await readFile(join(dir, 'requests.jsonl'));
    const before = f.calls.length;
    await rm(join(dir, 'checkpoint.json'));
    await assert.rejects(run(f, dir), /checkpoint is missing but store is not pristine/);
    assert.equal(f.calls.length, before);
    assert.deepEqual(await readFile(join(dir, 'requests.jsonl')), ledger);
    await assert.rejects(readFile(join(dir, 'checkpoint.json')), /ENOENT/);
    await rm(join(dir, 'requests.jsonl'));
    await mkdir(join(dir, 'snapshots'));
    await assert.rejects(run(f, dir), /not pristine/);
    assert.equal(f.calls.length, before);
  } finally { await rm(dir, { recursive: true }); }
});
test('exhausted receipt or discovery campaign cap makes explicit new-batch an unchanged no-op', async () => {
  for (const cap of ['receipts', 'logs']) {
    const dir = await home();
    const caps = { rpc: 200, logs: 3, receipts: 6, [cap]: 1 };
    const f = campaignFixture({ campaignCaps: caps, runCaps: caps, batchSize: 1 });
    try {
      const state = await run(f, dir);
      assert.equal(state.status, 'partial'); assert.equal(state.counters[cap], 1);
      const m = await manifest(dir, state);
      assert.ok(m.windows.some(w => !w.queryCompleted || w.verifiedHashes.length < w.candidateHashes.length));
      const before = f.calls.length;
      const checkpoint = await readFile(join(dir, 'checkpoint.json'));
      const ledger = await readFile(join(dir, 'requests.jsonl'));
      const again = await run(f, dir);
      assert.equal(f.calls.length, before); assert.equal(again.runs.length, state.runs.length);
      assert.deepEqual(again.latestManifest, state.latestManifest); assert.equal(again.status, 'partial');
      assert.deepEqual(await readFile(join(dir, 'checkpoint.json')), checkpoint);
      assert.deepEqual(await readFile(join(dir, 'requests.jsonl')), ledger);
    } finally { await rm(dir, { recursive: true }); }
  }
});
