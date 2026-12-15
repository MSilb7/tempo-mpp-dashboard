// Multi-day public acquisition. Campaign budgets persist across explicit batches.
import {checkPipelineOwner} from './pipeline-owner.mjs';
import assert from 'node:assert/strict';
import { readFile, mkdir, rm, open, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { ingest } from './ingest.mjs';
import { hex, quantity } from './tempo.mjs';
import { validateMemoConfig, discoverMemoWindow, verifyDiscoveredLogs, atomicMemoWrite } from './memo-discover.mjs';

const stable = value => JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const encoded = value => JSON.stringify(value, null, 2) + '\n';
const q = n => '0x' + BigInt(n).toString(16);
const now = () => new Date().toISOString();
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const integer = (v, low, high) => Number.isSafeInteger(v) && v >= low && v <= high;
const iso = v => typeof v === 'string' && /Z$/.test(v) && Number.isFinite(Date.parse(v));
const keys = (v, required, optional = []) => object(v) && required.every(k => Object.hasOwn(v, k)) &&
  Object.keys(v).every(k => required.includes(k) || optional.includes(k));
function check(ok, message = 'Invalid campaign data') { if (!ok) throw new Error(message); }
const emptyCounts = () => ({ rpc: 0, logs: 0, receipts: 0 });
const METHODS = new Set(['eth_chainId','eth_getBlockByNumber','eth_getTransactionReceipt','eth_getLogs']);
const LIMITS = { rpc: 12000, logs: 120, receipts: 3000 };

export function validateCampaignConfig(input) {
  check(keys(input, ['chainId','tokens','fingerprints','endpoint','segments'], ['windowBlocks','batchSize','campaignCaps','runCaps']), 'Invalid campaign config');
  const c = { ...input, windowBlocks: input.windowBlocks ?? 10000, batchSize: input.batchSize ?? 25,
    campaignCaps: input.campaignCaps ?? { ...LIMITS }, runCaps: input.runCaps ?? { rpc: 1400, logs: 20, receipts: 300 } };
  check(integer(c.windowBlocks, 1, 10000) && integer(c.batchSize, 1, 100));
  const endpoint = new URL(c.endpoint);
  check(endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash,
    'Expected anonymous HTTPS endpoint without query, fragment or credentials');
  c.endpoint = endpoint.href;
  check(Array.isArray(c.segments) && integer(c.segments.length, 1, 14));
  let previous;
  c.segments = c.segments.map(s => {
    check(keys(s, ['id','startUtc','endUtc','fromBlock','toBlock']) && /^\d{4}-\d{2}-\d{2}$/.test(s.id));
    const duration = Date.parse(s.endUtc) - Date.parse(s.startUtc);
    const aligned = iso(s.startUtc) && iso(s.endUtc) && s.startUtc.slice(0,10) === s.id;
    const day = duration === 86400000 && s.startUtc === `${s.id}T00:00:00Z`;
    const hour = c.segments.length === 1 && duration === 3600000 && s.startUtc.endsWith(':00:00Z');
    check(aligned && (day || hour), 'Expected UTC day segments or one aligned UTC hour');
    check(integer(s.fromBlock, 1, Number.MAX_SAFE_INTEGER - 1) && integer(s.toBlock, s.fromBlock, Number.MAX_SAFE_INTEGER - 1));
    check(!previous || (s.fromBlock > previous.toBlock && Date.parse(s.startUtc) >= Date.parse(previous.endUtc)), 'Segments must be disjoint and ordered');
    previous = s;
    return { id: s.id, startUtc: s.startUtc, endUtc: s.endUtc, fromBlock: s.fromBlock, toBlock: s.toBlock };
  });
  const tokenConfig = validateMemoConfig({ chainId: c.chainId, tokens: c.tokens, fingerprints: c.fingerprints, fromBlock: 1, toBlock: 1 });
  c.tokens = tokenConfig.tokens; c.fingerprints = tokenConfig.fingerprints;
  for (const cap of ['campaignCaps', 'runCaps']) {
    check(keys(c[cap], ['rpc','logs','receipts']));
    for (const key of Object.keys(LIMITS)) check(integer(c[cap][key], 1, cap === 'campaignCaps' ? LIMITS[key] : c.campaignCaps[key]), 'Invalid campaign/run budget');
  }
  check(c.segments.reduce((n, s) => n + Math.ceil((s.toBlock - s.fromBlock + 1) / c.windowBlocks), 0) <= 1000, 'At most 1000 planned windows');
  return JSON.parse(stable(c));
}

// Always derive scope from canonical selectors, never from observed identities.
export function campaignSearch(config, expected) {
  const c = validateCampaignConfig(config);
  const searchScope = c.tokens === 'all-native' ? 'broad' : 'targeted';
  check(expected === undefined || expected === searchScope,
    'Search scope mismatch: check pinned selectors before dispatch');
  const {startUtc, endUtc} = c.segments[0];
  return { searchScope, segmentUnit: Date.parse(endUtc) - Date.parse(startUtc) === 3600000 ? 'hour' : 'day',
    chainId: c.chainId, windowBlocks: c.windowBlocks, segments: c.segments.length,
    ranges: c.segments.map(({startUtc,endUtc,fromBlock,toBlock}) => ({startUtc,endUtc,fromBlock,toBlock})) };
}

const windowConfig = (config, window) => ({ chainId: config.chainId, tokens: config.tokens, fingerprints: config.fingerprints,
  fromBlock: window.fromBlock, toBlock: window.toBlock });
const initialWindows = config => config.segments.flatMap(s => {
  const windows = [];
  for (let n = s.fromBlock; n <= s.toBlock; n += config.windowBlocks)
    windows.push({ segmentId: s.id, fromBlock: n, toBlock: Math.min(s.toBlock, n + config.windowBlocks - 1), discovery: null });
  return windows;
});
function block(value, expected) {
  check(object(value) && quantity(value.number) === BigInt(expected), 'RPC boundary block mismatch');
  return { number: expected, hash: hex(value.hash, 32), timestamp: quantity(value.timestamp).toString() };
}
function validateAnchors(anchors, config, allowMissing = false) {
  check(Array.isArray(anchors) && (allowMissing ? anchors.length <= config.segments.length : anchors.length === config.segments.length));
  const seen = new Set();
  for (const a of anchors) {
    const segment = config.segments.find(s => s.id === a.id);
    check(segment && !seen.has(a.id) && keys(a, ['id','from','to'])); seen.add(a.id);
    for (const [side, number] of [['from', segment.fromBlock], ['to', segment.toBlock]]) {
      const b = a[side]; check(keys(b, ['number','hash','timestamp']) && b.number === number && /^\d+$/.test(b.timestamp)); hex(b.hash, 32);
      check(BigInt(b.timestamp) >= BigInt(Date.parse(segment.startUtc) / 1000) && BigInt(b.timestamp) < BigInt(Date.parse(segment.endUtc) / 1000), 'Anchor outside requested UTC day');
    }
  }
}
async function validateWindows(windows, config, counters) {
  check(Array.isArray(windows) && windows.length >= initialWindows(config).length && windows.length <= initialWindows(config).length + counters.logs);
  const candidateMap = new Map(); let queries = 0;
  let offset = 0;
  for (const segment of config.segments) {
    let next = segment.fromBlock;
    while (offset < windows.length && windows[offset].segmentId === segment.id) {
      const w = windows[offset++];
      check(keys(w, ['segmentId','fromBlock','toBlock','discovery']) && w.fromBlock === next &&
        integer(w.toBlock, w.fromBlock, segment.toBlock) && w.toBlock - w.fromBlock < config.windowBlocks, 'Invalid window partition');
      next = w.toBlock + 1;
      if (w.discovery === null) continue;
      queries++;
      const d = w.discovery;
      const broad = config.tokens === 'all-native';
      check(keys(d, ['fromBlock','toBlock','returnedLogs','uniqueLogs','mppLogs','candidates','chainCompletenessVerified',
        ...(broad ? ['review'] : [])]) &&
        d.fromBlock === w.fromBlock && d.toBlock === w.toBlock && d.chainCompletenessVerified === false &&
        integer(d.returnedLogs, 0, Number.MAX_SAFE_INTEGER) && integer(d.uniqueLogs, 0, d.returnedLogs) && integer(d.mppLogs, 0, d.uniqueLogs) &&
        Array.isArray(d.candidates) && d.candidates.length <= d.mppLogs);
      const evidence = []; const seen = new Set();
      for (const c of d.candidates) {
        check(keys(c, ['transactionHash','evidence']) && Array.isArray(c.evidence) && c.evidence.length > 0);
        const hash = hex(c.transactionHash, 32);
        check(c.transactionHash === hash && !seen.has(hash) && !candidateMap.has(hash) && c.evidence.every(l => l.transactionHash === hash));
        seen.add(hash); candidateMap.set(hash, { ...c, segmentId: segment.id }); evidence.push(...c.evidence);
      }
      check(evidence.length <= d.mppLogs);
      if (broad) {
        check(Array.isArray(d.review) && evidence.length === d.mppLogs &&
          evidence.length + d.review.length <= d.uniqueLogs, 'Invalid broad discovery counts');
        for (const item of d.review) evidence.push(item.evidence);
      }
      const replay = await discoverMemoWindow(windowConfig(config, w), async () => evidence);
      if (broad) check(stable(replay.review) === stable(d.review), 'Changed MPP review evidence');
      check(stable(replay.candidates) === stable(d.candidates), 'Saved discovery differs from canonical memo selection');
    }
    check(next === segment.toBlock + 1, 'Window gap or missing day');
  }
  check(offset === windows.length && queries + windows.length - initialWindows(config).length <= counters.logs);
  return candidateMap;
}
function validateCounts(counters, caps) {
  check(keys(counters, ['rpc','logs','receipts']));
  for (const k of Object.keys(LIMITS)) check(integer(counters[k], 0, caps[k]), 'Invalid request counters');
  check(counters.logs + counters.receipts <= counters.rpc, 'RPC counters do not conserve requests');
}
function validateSnapshotDays(snapshot, candidates, config) {
  const blocks = new Map(snapshot.rawEvidence.blocks.map(b => [b.number, b]));
  for (const receipt of snapshot.rawEvidence.receipts) {
    const candidate = candidates.get(receipt.transactionHash);
    const segment = config.segments.find(s => s.id === candidate?.segmentId);
    const header = blocks.get(receipt.blockNumber);
    check(segment && header, 'Receipt has no matching day or block');
    const time = quantity(header.timestamp);
    check(time >= BigInt(Date.parse(segment.startUtc) / 1000) && time < BigInt(Date.parse(segment.endUtc) / 1000),
      'Receipt block timestamp outside candidate UTC day');
  }
}

export async function validateSnapshots(snapshots, candidates, home, config, synthetic, replay = true, observedAt = null) {
  check(Array.isArray(snapshots)); const selected = new Set(); const files = new Set();
  for (const ref of snapshots) {
    check(keys(ref, ['file','sha256','transactionHashes']) && /^[0-9a-f]{64}$/.test(ref.sha256) && ref.file === `snapshots/${ref.sha256}.json` &&
      !files.has(ref.file) && Array.isArray(ref.transactionHashes) && integer(ref.transactionHashes.length, 1, 100));
    files.add(ref.file);
    for (const hash of ref.transactionHashes) { check(candidates.has(hash) && !selected.has(hash), 'Snapshot selection absent or duplicated'); selected.add(hash); }
    if (!home) continue;
    const bytes = await readFile(join(home, ref.file)); check(sha(bytes) === ref.sha256, 'Snapshot artifact changed');
    const snapshot = JSON.parse(bytes);
    check(iso(snapshot.acquiredAt) && Date.parse(snapshot.acquiredAt) <= Date.now() &&
      (observedAt === null || Date.parse(snapshot.acquiredAt) <= Date.parse(observedAt)), 'Invalid snapshot acquisition chronology');
    check(snapshot.synthetic === synthetic && snapshot.chainId === config.chainId && snapshot.source === new URL(config.endpoint).origin &&
      stable(snapshot.rawEvidence.receipts.map(r => r.transactionHash)) === stable(ref.transactionHashes), 'Snapshot scope mismatch');
    for (const hash of ref.transactionHashes) verifyDiscoveredLogs(candidates.get(hash), snapshot);
    validateSnapshotDays(snapshot, candidates, config);
    if (replay) {
      check(snapshot.rawEvidence.blocks.every(b => quantity(b.timestamp) <= BigInt(Math.floor(Date.parse(snapshot.acquiredAt) / 1000))),
        'Block timestamp exceeds snapshot acquisition');
      const receipts = new Map(snapshot.rawEvidence.receipts.map(r => [r.transactionHash, r]));
      const blocks = new Map(snapshot.rawEvidence.blocks.map(b => [b.number, b]));
      check(blocks.size === snapshot.rawEvidence.blocks.length);
      const boundary = { number: q(snapshot.finality.blockNumber), hash: snapshot.finality.blockHash };
      const result = await ingest({ chainId: config.chainId, tokens: config.tokens, transactionHashes: ref.transactionHashes }, async (m, p) =>
        m === 'eth_chainId' ? q(config.chainId) : m === 'eth_getTransactionReceipt' ? receipts.get(p[0]) :
          p[0] === 'finalized' ? boundary : blocks.get(p[0]) ?? (p[0] === boundary.number ? boundary : null), { source: snapshot.source, synthetic });
      result.acquiredAt = snapshot.acquiredAt;
      assert.deepEqual(snapshot, result, 'Snapshot does not match canonical offline replay');
    }
  }
  return selected;
}

export async function validateCampaignManifest(manifest, home) {
  check(keys(manifest, ['schemaVersion','kind','campaignId','runId','observedAt','config','synthetic','status','chainCompletenessVerified',
    'counters','anchors','windows','snapshots','finality'], ['searchScope']), 'Invalid campaign manifest envelope');
  check(manifest.schemaVersion === 1 && manifest.kind === 'memo-campaign-manifest' && typeof manifest.synthetic === 'boolean' && iso(manifest.observedAt) &&
    Date.parse(manifest.observedAt) <= Date.now() && integer(manifest.runId, 1, 1000) && ['complete','partial'].includes(manifest.status) && manifest.chainCompletenessVerified === false);
  const config = validateCampaignConfig(manifest.config);
  campaignSearch(config, manifest.searchScope);
  check(manifest.campaignId === sha(stable({ config, synthetic: manifest.synthetic })) && stable(manifest.config) === stable(config));
  validateCounts(manifest.counters, config.campaignCaps); validateAnchors(manifest.anchors, config);
  check(keys(manifest.finality, ['number','hash']) && integer(manifest.finality.number, Math.max(...config.segments.map(s => s.toBlock)) + 1, Number.MAX_SAFE_INTEGER));
  hex(manifest.finality.hash, 32);
  check(Array.isArray(manifest.windows));
  const windows = manifest.windows.map(w => {
    check(keys(w, ['segmentId','fromBlock','toBlock','queryCompleted','discovery','candidateHashes','verifiedHashes']) &&
      typeof w.queryCompleted === 'boolean' && w.queryCompleted === (w.discovery !== null) && Array.isArray(w.candidateHashes) && Array.isArray(w.verifiedHashes));
    return { segmentId: w.segmentId, fromBlock: w.fromBlock, toBlock: w.toBlock, discovery: w.discovery };
  });
  const candidates = await validateWindows(windows, config, manifest.counters);
  const verified = await validateSnapshots(manifest.snapshots, candidates, home, config, manifest.synthetic, true, manifest.observedAt);
  check(verified.size <= manifest.counters.receipts);
  for (const w of manifest.windows) {
    const hashes = w.discovery?.candidates.map(c => c.transactionHash) ?? [];
    check(stable(w.candidateHashes) === stable(hashes) && stable(w.verifiedHashes) === stable(hashes.filter(h => verified.has(h))), 'Window receipt coverage mismatch');
  }
  const complete = windows.every(w => w.discovery !== null) && verified.size === candidates.size;
  check(manifest.status === (complete ? 'complete' : 'partial'), 'Manifest completion overclaim');
  return manifest;
}

async function validateState(state, config, home, synthetic) {
  check(keys(state, ['schemaVersion','kind','campaignId','config','synthetic','createdAt','counters','runs','anchors','windows','snapshots','cursor','latestManifest','servingValid','status'], ['authorityId']), 'Invalid campaign checkpoint');
  if(Object.hasOwn(state,'authorityId')) check(typeof state.authorityId==='string' && /^[a-f0-9-]{36}$/.test(state.authorityId),'Invalid authority binding');
  check(state.schemaVersion === 1 && state.kind === 'memo-campaign-checkpoint' && state.campaignId === sha(stable({ config, synthetic })) && state.synthetic === synthetic &&
    stable(state.config) === stable(config) && iso(state.createdAt) && typeof state.servingValid === 'boolean' &&
    ['pending','running','partial','complete','pending-budget','pending-error'].includes(state.status), 'Checkpoint scope or state mismatch');
  validateCounts(state.counters, config.campaignCaps); validateAnchors(state.anchors, config, true);
  check(keys(state.cursor, ['discovery','receipts']) && Object.values(state.cursor).every(n => integer(n, 0, config.segments.length - 1)));
  check(Array.isArray(state.runs) && state.runs.length <= 1000);
  const sum = emptyCounts();
  const { searchScope } = campaignSearch(config);
  state.runs.forEach((run, index) => {
    check(keys(run, ['id','status','startedAt','endedAt','counters','reason'], ['searchScope']) &&
      (!Object.hasOwn(run,'searchScope') || run.searchScope === searchScope) && run.id === index + 1 &&
      ['running','interrupted','partial','complete','pending-budget','pending-error'].includes(run.status) && iso(run.startedAt) &&
      (run.endedAt === null || iso(run.endedAt)) && (run.reason === null || typeof run.reason === 'string'));
    check(index === state.runs.length - 1 || run.status !== 'running');
    validateCounts(run.counters, config.runCaps);
    for (const k of Object.keys(sum)) sum[k] += run.counters[k];
  });
  check(stable(sum) === stable(state.counters), 'Run ledger counters mismatch');
  const candidates = await validateWindows(state.windows, config, state.counters);
  const verified = await validateSnapshots(state.snapshots, candidates, home, config, synthetic);
  check(verified.size <= state.counters.receipts);
  if (state.latestManifest !== null) {
    check(keys(state.latestManifest, ['file','sha256']) && /^[0-9a-f]{64}$/.test(state.latestManifest.sha256) &&
      state.latestManifest.file === `manifests/${state.latestManifest.sha256}.json`);
    check(sha(await readFile(join(home, state.latestManifest.file))) === state.latestManifest.sha256, 'Last good manifest changed');
  }
  check(!state.servingValid || state.latestManifest !== null);
  return { candidates, verified };
}

// A tiny fsynced append-only ledger charges every dispatched RPC, including control
// and failed requests. Full candidate state is only rewritten at durable work boundaries.
async function recoverRequests(home, state, config) {
  let bytes;
  try { bytes = await readFile(join(home, 'requests.jsonl'), 'utf8'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; bytes = ''; }
  check(bytes === '' || bytes.endsWith('\n'), 'Interrupted request ledger requires conservative reconciliation');
  const counts = state.runs.map(() => emptyCounts()); let sequence = 0; let previousRun = 0;
  for (const line of bytes.split('\n').filter(Boolean)) {
    const entry = JSON.parse(line);
    check(keys(entry, ['seq','runId','method']) && entry.seq === ++sequence &&
      integer(entry.runId, 1, state.runs.length) && entry.runId >= previousRun && METHODS.has(entry.method), 'Invalid request ledger sequence');
    previousRun = entry.runId;
    const c = counts[entry.runId - 1]; c.rpc++;
    if (entry.method === 'eth_getLogs') c.logs++;
    if (entry.method === 'eth_getTransactionReceipt') c.receipts++;
    validateCounts(c, config.runCaps);
  }
  const total = emptyCounts();
  for (let i = 0; i < counts.length; i++) {
    for (const key of Object.keys(total)) {
      check(integer(state.runs[i].counters[key], 0, counts[i][key]), 'Checkpoint requests exceed durable ledger');
      total[key] += counts[i][key];
    }
    state.runs[i].counters = counts[i];
  }
  for (const key of Object.keys(total)) check(integer(state.counters[key], 0, total[key]), 'Checkpoint counters exceed durable ledger');
  validateCounts(total, config.campaignCaps); state.counters = total;
  return sequence;
}

// Read-only structural assessment; never grants permission to resume acquisition.
// The caller must bound/inventory a quiescent trusted store. Reconciliation occurs
// only in memory and cannot prove that this directory is the latest generation.
export async function inspectCampaignStore(directory) {
  const home = resolve(directory);
  const state = JSON.parse(await readFile(join(home, 'checkpoint.json'), 'utf8'));
  check(object(state) && typeof state.synthetic === 'boolean' && Array.isArray(state.runs) && object(state.counters) &&
    state.runs.every(r => object(r) && object(r.counters)), 'Invalid checkpoint envelope');
  const config = validateCampaignConfig(state.config);
  const checkpointCounters = structuredClone(state.counters);
  await recoverRequests(home, state, config);
  await validateState(state, config, home, state.synthetic);
  if (state.latestManifest !== null) {
    const manifest = await validateCampaignManifest(JSON.parse(await readFile(join(home, state.latestManifest.file), 'utf8')), home);
    check(manifest.campaignId === state.campaignId && manifest.runId <= state.runs.length &&
      Object.keys(state.counters).every(k => manifest.counters[k] <= state.counters[k]), 'Manifest differs from campaign');
  }
  return { schemaVersion: 1, resumeAllowed: false, synthetic: state.synthetic,
    campaignId: state.campaignId, checkpointCounters, chargedCounters: state.counters,
    snapshots: state.snapshots.length, runs: state.runs.length };
}

class BudgetStop extends Error { constructor() { super('Campaign or run request budget exhausted'); } }

export async function runMemoCampaign(input, directory, rpc, { newBatch = false, synthetic = false, continuity = null, expectedScope } = {}) {
  await checkPipelineOwner(directory);
  check(typeof synthetic === 'boolean');
  const config = validateCampaignConfig(input); const home = resolve(directory);
  const { searchScope } = campaignSearch(config, newBatch && !synthetic && expectedScope === undefined
    ? 'broad' : expectedScope);
  if (newBatch && config.tokens === 'all-native' && !synthetic)
    check(continuity, 'Live broad discovery requires independent budget authority');
  if (newBatch && config.segments.some(s => Date.parse(s.endUtc) - Date.parse(s.startUtc) === 3600000)) {
    check(continuity?.hourlyMetered === true, 'Hourly campaign requires durable hourly reservation');
  }
  if(newBatch && !continuity && (await readdir(home).catch(e=>{if(e.code==='ENOENT')return [];throw e;})).includes('.pipeline.json'))throw new Error('Pipeline campaign requires independent budget authority');
  await mkdir(home, { recursive: true, mode: 0o700 });
  const lock = join(home, '.writer-lock');
  try { await mkdir(lock); } catch { throw new Error('Campaign writer lock exists; inspect interrupted writer before removing'); }
  try {
    const path = join(home, 'checkpoint.json'); let state;
    try { state = JSON.parse(await readFile(path, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (state !== undefined) {
      // Validate the envelope before using ledger-controlled run indexes.
      check(object(state) && Array.isArray(state.runs) && object(state.counters) && state.runs.every(r => object(r) && object(r.counters)));
      await recoverRequests(home, state, config);
      await validateState(state, config, home, synthetic);
    }
    else {
      check((await readdir(home)).every(name => name === '.writer-lock' || name === '.pipeline.json'),
        'Campaign checkpoint is missing but store is not pristine; restore checkpoint before continuing');
      check(newBatch, 'First campaign run requires explicit --new-batch');
      state = { schemaVersion: 1, kind: 'memo-campaign-checkpoint', campaignId: sha(stable({ config, synthetic })), config, synthetic, createdAt: now(),
        counters: emptyCounts(), runs: [], anchors: [], windows: initialWindows(config), snapshots: [], cursor: { discovery: 0, receipts: 0 },
        latestManifest: null, servingValid: false, status: 'pending' };
    }
    if (newBatch) {
      if(state.authorityId || continuity) {
        if(!state.authorityId) {
          check(state.runs.length===0 && state.counters.rpc===0 && continuity,'Existing campaigns require a reviewed authority migration');
          state.authorityId=continuity.id;
        }
        check(continuity && state.authorityId===continuity.id,'Bound campaign requires its original authority');
        await continuity.reconcile(state.counters);
      }
    }
    if (!newBatch || state.status === 'complete') return state;
    // A new batch cannot refresh observation time or spend control requests when
    // immutable campaign limits make the next acquisition phase impossible.
    const discoveryPending = state.windows.some(w => w.discovery === null);
    const broadReceiptWork = config.tokens === 'all-native' &&
      state.counters.receipts < config.campaignCaps.receipts &&
      state.windows.reduce((n,w) => n + (w.discovery?.candidates.length ?? 0), 0) >
        state.snapshots.reduce((n,s) => n + s.transactionHashes.length, 0);
    if (state.counters.rpc >= config.campaignCaps.rpc ||
      (!broadReceiptWork && (discoveryPending ? state.counters.logs >= config.campaignCaps.logs : state.counters.receipts >= config.campaignCaps.receipts)))
      return state;
    check(state.runs.length < 1000, 'Campaign run count cap');
    const save = async () => {if(continuity) await continuity.assertOwned();await atomicMemoWrite(path,state);};
    const previous = state.runs.at(-1);
    if (previous?.status === 'running') { previous.status = 'interrupted'; previous.endedAt = now(); previous.reason = 'Interrupted run; spent requests remain charged'; }
    const run = { id: state.runs.length + 1, searchScope, status: 'running', startedAt: now(), endedAt: null, counters: emptyCounts(), reason: null };
    state.runs.push(run); state.status = 'running'; state.servingValid = false; await save();
    const endReserve = 2 * config.segments.length + 1;
    const remaining = key => Math.min(config.runCaps[key] - run.counters[key], config.campaignCaps[key] - state.counters[key]);
    let working = false;
    const ledger = await open(join(home, 'requests.jsonl'), 'a', 0o600);
    const parentDirectory = await open(home, 'r');
    try { await parentDirectory.sync(); } finally { await parentDirectory.close(); }
    const metered = async (method, params) => {
      check(METHODS.has(method), 'RPC method not allowed');
      const category = method === 'eth_getLogs' ? 'logs' : method === 'eth_getTransactionReceipt' ? 'receipts' : null;
      if (remaining('rpc') <= (working ? endReserve : 0) || (category && remaining(category) <= 0)) throw new BudgetStop();
      const next = { ...state.counters, rpc: state.counters.rpc + 1 };
      if (category) next[category]++;
      if(continuity) await continuity.reserve(method,next);
      state.counters = next; run.counters.rpc++;
      if (category) run.counters[category]++;
      const entry = { seq: state.counters.rpc, runId: run.id, method };
      await ledger.write(encoded(entry).replace(/\n\s*/g, '') + '\n');
      await ledger.sync(); // Failed/interrupted calls remain charged; no automatic retries.
      if(continuity) await continuity.assertOwned();
      return rpc(method, params);
    };
    const immutable = async (folder, value) => {
      if(continuity) await continuity.assertOwned();
      const bytes = encoded(value); const digest = sha(bytes); const file = `${folder}/${digest}.json`;
      await mkdir(join(home, folder), { recursive: true, mode: 0o700 });
      try { check((await readFile(join(home, file), 'utf8')) === bytes, 'Immutable artifact changed'); }
      catch (e) { if (e.code !== 'ENOENT') throw e; await atomicMemoWrite(join(home, file), value); }
      return { file, sha256: digest };
    };
    try {
      check(quantity(await metered('eth_chainId', [])).toString() === config.chainId, 'Wrong RPC chain');
      const finalized = await metered('eth_getBlockByNumber', ['finalized', false]);
      const finality = { number: Number(quantity(finalized.number)), hash: hex(finalized.hash, 32) };
      check(Number.isSafeInteger(finality.number) && config.segments.every(s => s.toBlock < finality.number), 'Campaign days are not finalized');
      for (const segment of config.segments) {
        const prior = state.anchors.find(a => a.id === segment.id);
        const from = block(await metered('eth_getBlockByNumber', [q(segment.fromBlock), false]), segment.fromBlock);
        const to = block(await metered('eth_getBlockByNumber', [q(segment.toBlock), false]), segment.toBlock);
        if (prior) check(prior.from.hash === from.hash && prior.to.hash === to.hash, 'Campaign range canonical anchor changed');
        else {
          const before = block(await metered('eth_getBlockByNumber', [q(segment.fromBlock - 1), false]), segment.fromBlock - 1);
          const after = block(await metered('eth_getBlockByNumber', [q(segment.toBlock + 1), false]), segment.toBlock + 1);
          const start = BigInt(Date.parse(segment.startUtc) / 1000); const end = BigInt(Date.parse(segment.endUtc) / 1000);
          check(BigInt(before.timestamp) < start && BigInt(from.timestamp) >= start && BigInt(to.timestamp) < end && BigInt(after.timestamp) >= end,
            'Block bounds do not enclose exactly the requested UTC interval');
          state.anchors.push({ id: segment.id, from, to }); await save();
        }
      }
      validateAnchors(state.anchors, config);
      working = true;
      // Finish bounded discovery across days before receipt acquisition. Round-robin cursor persists across runs.
      while (state.windows.some(w => w.discovery === null) && remaining('logs') > 0 && remaining('rpc') > endReserve) {
        let index = -1;
        for (let step = 0; step < config.segments.length; step++) {
          const day = (state.cursor.discovery + step) % config.segments.length;
          index = state.windows.findIndex(w => w.segmentId === config.segments[day].id && w.discovery === null);
          if (index >= 0) { state.cursor.discovery = (day + 1) % config.segments.length; break; }
        }
        const w = state.windows[index];
        try { w.discovery = await discoverMemoWindow(windowConfig(config, w), metered); }
        catch (e) {
          if (!e.splitRange || w.fromBlock === w.toBlock) throw e;
          const midpoint = Math.floor((w.fromBlock + w.toBlock) / 2);
          state.windows.splice(index, 1, { ...w, toBlock: midpoint }, { ...w, fromBlock: midpoint + 1 });
        }
        await save();
      }
      if (config.tokens === 'all-native' || state.windows.every(w => w.discovery !== null)) {
        const verified = new Set(state.snapshots.flatMap(s => s.transactionHashes));
        while (remaining('receipts') > 0) {
          const allowance = Math.min(config.batchSize, remaining('receipts'), Math.floor((remaining('rpc') - endReserve - 3) / 3));
          if (allowance < 1) break;
          let candidates;
          for (let step = 0; step < config.segments.length; step++) {
            const day = (state.cursor.receipts + step) % config.segments.length;
            candidates = state.windows.filter(w => w.segmentId === config.segments[day].id)
              .flatMap(w => w.discovery?.candidates ?? []).filter(c => !verified.has(c.transactionHash)).slice(0, allowance)
              .map(c => ({ ...c, segmentId: config.segments[day].id }));
            if (candidates.length) { state.cursor.receipts = (day + 1) % config.segments.length; break; }
          }
          if (!candidates?.length) break;
          const hashes = candidates.map(c => c.transactionHash);
          const snapshot = await ingest({ chainId: config.chainId, tokens: config.tokens, transactionHashes: hashes }, metered,
            { source: new URL(config.endpoint).origin, synthetic });
          for (const c of candidates) verifyDiscoveredLogs(c, snapshot);
          validateSnapshotDays(snapshot, new Map(candidates.map(c => [c.transactionHash, c])), config);
          const ref = await immutable('snapshots', snapshot);
          state.snapshots.push({ ...ref, transactionHashes: hashes }); hashes.forEach(h => verified.add(h)); await save();
        }
      }
      working = false;
      // Only fresh endpoint checks permit a new serving manifest; failures preserve earlier immutable manifests.
      for (const a of state.anchors) {
        for (const side of ['from','to']) {
          const current = block(await metered('eth_getBlockByNumber', [q(a[side].number), false]), a[side].number);
          check(current.hash === a[side].hash, 'Campaign range canonical anchor changed at completion');
        }
      }
      const finalCheck = await metered('eth_getBlockByNumber', [q(finality.number), false]);
      check(quantity(finalCheck.number) === BigInt(finality.number) && hex(finalCheck.hash, 32) === finality.hash, 'Campaign finalized anchor changed at completion');
      const verified = new Set(state.snapshots.flatMap(s => s.transactionHashes));
      const complete = state.windows.every(w => w.discovery !== null && w.discovery.candidates.every(c => verified.has(c.transactionHash)));
      run.status = complete ? 'complete' : 'partial'; run.endedAt = now(); state.status = run.status;
      const manifest = { schemaVersion: 1, kind: 'memo-campaign-manifest', searchScope, campaignId: state.campaignId, runId: run.id, observedAt: now(), config, synthetic,
        status: run.status, chainCompletenessVerified: false, counters: structuredClone(state.counters), anchors: structuredClone(state.anchors),
        windows: state.windows.map(w => ({ ...w, queryCompleted: w.discovery !== null,
          candidateHashes: w.discovery?.candidates.map(c => c.transactionHash) ?? [],
          verifiedHashes: w.discovery?.candidates.map(c => c.transactionHash).filter(h => verified.has(h)) ?? [] })),
        snapshots: structuredClone(state.snapshots), finality };
      await validateCampaignManifest(manifest, home);
      state.latestManifest = await immutable('manifests', manifest); state.servingValid = true; await save();
      return state;
    } catch (error) {
      run.status = error instanceof BudgetStop ? 'pending-budget' : 'pending-error'; run.endedAt = now();
      run.reason = error instanceof BudgetStop ? 'Campaign or run request budget exhausted' : 'Acquisition or consistency check failed; inspect before next batch';
      state.status = run.status; state.servingValid = false; await save();
      if (!(error instanceof BudgetStop)) throw error;
      return state;
    } finally { await ledger.close(); }
  } finally { await rm(lock, { recursive: true }); }
}
