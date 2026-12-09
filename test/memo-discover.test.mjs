import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, mkdir, symlink, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMemoRpc, discoverMemoWindow, runMemoAcquisition, verifyDiscoveredLogs, privateAcquisitionDirectory, atomicMemoWrite } from '../lib/memo-discover.mjs';
import { fixture, token, hash } from './fixtures.mjs';
const config = { chainId: '4217', fromBlock: 10, toBlock: 10, tokens: [token], fingerprints: ['0x' + 'ab'.repeat(10)] };
const setup = () => {
  const f = fixture(); let logsCalls = 0;
  const rpc = async (m, p) => m === 'eth_getLogs' ? (++logsCalls, [f.log(1, true), f.log(3, true)]) : f.rpc(m, p);
  return { ...f, rpc, count: () => logsCalls };
};
test('memo selection deduplicates logs, keeps unknown declarations out, and refuses bad range/filter', async () => {
  const f = fixture();
  const result = await discoverMemoWindow(config, async () => [f.log(1, true), f.log(1, true)]);
  assert.equal(result.candidates.length, 1); assert.equal(result.uniqueLogs, 1);
  assert.equal(result.chainCompletenessVerified, false);
  assert.equal((await discoverMemoWindow({ ...config, fingerprints: ['0x' + 'ee'.repeat(10)] }, async () => [f.log(1, true)])).candidates.length, 0);
  for (const bad of [{ ...f.log(1, true), blockNumber: '0xb' }, { ...f.log(1, true), removed: true },
    { ...f.log(1, true), address: '0x20c0' + 'f'.repeat(36) }])
    await assert.rejects(discoverMemoWindow(config, async () => [bad]), /window|filter/);
});
test('HTTP 402 and other access failures stop once, without payment/auth/retry', async () => {
  for (const status of [401, 402, 429, 500]) {
    let calls = 0;
    const rpc = createMemoRpc('https://example.com', { fetchImpl: async (_url, options) => {
      calls++; assert.deepEqual(Object.keys(options.headers), ['Content-Type']); return new Response('', { status });
    } });
    await assert.rejects(rpc('eth_getLogs', []), new RegExp(`HTTP ${status}`)); assert.equal(calls, 1);
  }
});
test('receipt comparison detects a plausible discovery log with altered amount', () => {
  const f = fixture(); const log = f.log(1, true);
  assert.throws(() => verifyDiscoveredLogs({ transactionHash: hash(1), evidence: [{ ...log, data: hash(99) }] },
    { rawEvidence: { receipts: [f.receipt] } }), /mismatch/);
});
test('durable restart reuses verified receipts and discovers no duplicate movements', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'memo-test-')); const f = setup();
  try {
    const first = await runMemoAcquisition(config, dir, f.rpc, { source: 'synthetic-rpc' });
    const second = await runMemoAcquisition(config, dir, f.rpc, { source: 'synthetic-rpc' });
    assert.equal(first.status, 'complete'); assert.equal(second.receiptAttempts, 1); assert.equal(f.count(), 1);
    assert.equal(Object.keys(second.snapshots).length, 1);
    const snapshot = JSON.parse(await readFile(join(dir, `${hash(1)}.json`)));
    assert.equal(snapshot.transfers.length, 2); // two paired movements, not four logs
    await assert.rejects(runMemoAcquisition({ ...config, fingerprints: ['0x' + 'ee'.repeat(10)] }, dir, f.rpc), /scope/);
  } finally { await rm(dir, { recursive: true }); }
});
test('interruption consumes attempt budget; resume stays pending without requery', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'memo-test-')); const f = setup();
  try {
    const c = { ...config, maxReceiptAttempts: 1 };
    await assert.rejects(runMemoAcquisition(c, dir, f.rpc, { verify: async () => { throw new Error('interrupted'); } }), /interrupted/);
    const state = await runMemoAcquisition(c, dir, f.rpc);
    assert.equal(state.status, 'pending-budget'); assert.equal(state.receiptAttempts, 1);
    assert.equal(state.windows[0].status, 'pending'); assert.equal(f.count(), 1);
  } finally { await rm(dir, { recursive: true }); }
});
test('overlapping selections keep identical canonical movement IDs', async () => {
  const dirs = await Promise.all([1, 2].map(() => mkdtemp(join(tmpdir(), 'memo-overlap-'))));
  try {
    const states = await Promise.all(dirs.map(d => runMemoAcquisition(config, d, setup().rpc)));
    const snapshots = await Promise.all(dirs.map(d => readFile(join(d, `${hash(1)}.json`), 'utf8').then(JSON.parse)));
    assert.equal(states[0].status, 'complete');
    assert.deepEqual(snapshots[0].transfers.map(t => t.id), snapshots[1].transfers.map(t => t.id));
    assert.equal(new Set(snapshots.flatMap(s => s.transfers.map(t => t.id))).size, 2);
  } finally { await Promise.all(dirs.map(d => rm(d, { recursive: true }))); }
});
test('known range-size errors subdivide within request budget, other errors remain pending', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'memo-split-'));
  const c = { ...config, toBlock: 11, maxLogRequests: 2 };
  let calls = 0;
  const rpc = async (method, params) => {
    if (method === 'eth_chainId') return '0x1079';
    if (method === 'eth_getBlockByNumber') return { number: params[0] === 'finalized' ? '0xb' : params[0], hash: hash(11) };
    if (++calls === 1) { const e = new Error('response size'); e.splitRange = true; throw e; }
    return [];
  };
  try {
    const state = await runMemoAcquisition(c, dir, rpc);
    assert.equal(state.logRequests, 2); assert.equal(state.status, 'pending-budget');
    assert.deepEqual(state.windows.map(w => [w.fromBlock, w.toBlock, w.status]), [[10, 10, 'complete'], [11, 11, 'pending']]);
  } finally { await rm(dir, { recursive: true }); }
});
test('reorged range anchor prevents a resumed run before further log/receipt queries', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'memo-reorg-')); const f = setup();
  try {
    await runMemoAcquisition(config, dir, f.rpc);
    await assert.rejects(runMemoAcquisition(config, dir, async (m, p) => m === 'eth_getBlockByNumber' ?
      { number: '0xa', hash: hash(99) } : f.rpc(m, p)), /anchor changed/);
    assert.equal(f.count(), 1);
  } finally { await rm(dir, { recursive: true }); }
});
test('RPC wrong response ID never becomes a successful empty discovery', async () => {
  const rpc = createMemoRpc('https://example.com', { fetchImpl: async () =>
    new Response(JSON.stringify({ jsonrpc: '2.0', id: 999, result: [] })) });
  await assert.rejects(discoverMemoWindow(config, rpc), /Mismatched/);
});
test('output confinement rejects tracked paths and symlink escapes before creating evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'memo-path-'));
  const outside = await mkdtemp(join(tmpdir(), 'memo-outside-'));
  try {
    const local = join(root, '.local');
    assert.equal(await privateAcquisitionDirectory(root, join(local, 'new', 'run')), await realpath(join(local, 'new', 'run')));
    await assert.rejects(privateAcquisitionDirectory(root, join(root, 'data', 'run')), /repository .local/);
    await symlink(outside, join(local, 'escape'));
    await assert.rejects(privateAcquisitionDirectory(root, join(local, 'escape', 'new-run')), /symlink escapes/);
    await assert.rejects(readFile(join(outside, 'new-run', 'checkpoint.json')), /ENOENT/);
    await rm(local, { recursive: true }); await symlink(outside, local);
    await assert.rejects(privateAcquisitionDirectory(root, join(local, 'run')), /must not be a symlink/);
  } finally { await rm(root, { recursive: true }); await rm(outside, { recursive: true }); }
});
test('atomic evidence write syncs bytes before rename and directory afterward; sync failure cannot promote', async () => {
  const events = [];
  const io = {
    open: async (_path, flag) => {
      const target = flag === 'wx' ? 'file' : 'directory'; events.push(`open:${target}`);
      return { writeFile: async () => events.push('write'), sync: async () => events.push(`sync:${target}`), close: async () => events.push(`close:${target}`) };
    }, rename: async () => events.push('rename'), rm: async () => events.push('cleanup'),
  };
  await atomicMemoWrite('/tmp/synthetic-checkpoint.json', {}, io);
  assert.deepEqual(events, ['open:file','write','sync:file','close:file','rename','open:directory','sync:directory','close:directory','cleanup']);
  events.length = 0;
  await assert.rejects(atomicMemoWrite('/tmp/synthetic-checkpoint.json', {}, { ...io, open: async () => ({
    writeFile: async () => {}, sync: async () => { throw new Error('simulated failed fsync'); }, close: async () => {},
  }) }), /failed fsync/);
  assert.deepEqual(events, ['cleanup']);
});
test('equivalent reordered config resumes; lifetime budget changes require a new reviewed acquisition', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'memo-config-')); const f = setup();
  try {
    await runMemoAcquisition(config, dir, f.rpc);
    const reordered = Object.fromEntries(Object.entries(config).reverse());
    assert.equal((await runMemoAcquisition(reordered, dir, f.rpc)).status, 'complete');
    await assert.rejects(runMemoAcquisition({ ...reordered, maxReceiptAttempts: 199 }, dir, f.rpc), /scope/);
    assert.equal(f.count(), 1);
  } finally { await rm(dir, { recursive: true }); }
});
test('malformed checkpoint counters, partitions and completion claims fail before any RPC', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'memo-corrupt-')); const f = setup();
  try {
    const original = await runMemoAcquisition(config, dir, f.rpc);
    const mutations = [
      () => null,
      s => (s.logRequests = -1, s),
      s => (s.receiptAttempts = 201, s),
      s => (s.receiptAttempts = 0, s),
      s => (s.windows = [], s),
      s => (s.windows[0].fromBlock = 9, s),
      s => (s.windows[0].toBlock = 11, s),
      s => (delete s.windows[0].discovery, s),
      s => (s.windows[0].discovery.toBlock = 11, s),
      s => (s.windows[0].discovery.candidates[0].evidence[0].blockNumber = '0xb', s),
      s => (s.snapshots[hash(1)].file = '../outside.json', s),
      s => (s.snapshots = {}, s),
      s => (s.unrecognized = 'unsupported', s),
    ];
    for (const mutate of mutations) {
      await writeFile(join(dir, 'checkpoint.json'), JSON.stringify(mutate(structuredClone(original))));
      let calls = 0;
      await assert.rejects(runMemoAcquisition(config, dir, async () => { calls++; throw new Error('must not call RPC'); }));
      assert.equal(calls, 0);
    }
  } finally { await rm(dir, { recursive: true }); }
});
