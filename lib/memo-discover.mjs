// Bounded public RPC discovery. A matching memo is a declaration, not authenticated identity.
import { hex, quantity, decodeMemo, isNativeToken, TRANSFER_WITH_MEMO } from './tempo.mjs';
import { ingest } from './ingest.mjs';
import { mkdir, readFile, rename, rm, open, realpath, lstat } from 'node:fs/promises';
import { resolve, join, dirname, relative, isAbsolute, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const q = n => '0x' + BigInt(n).toString(16);
export function validateMemoConfig(input) {
  const allowed = ['chainId', 'fromBlock', 'toBlock', 'tokens', 'fingerprints', 'windowBlocks', 'maxLogRequests', 'maxReceiptAttempts'];
  if (!input || Object.keys(input).some(k => !allowed.includes(k))) throw new Error('Unknown memo discovery config');
  const c = { windowBlocks: 10000, maxLogRequests: 120, maxReceiptAttempts: 200, ...input };
  if (!['4217', '42431'].includes(c.chainId)) throw new Error('Expected Tempo chain');
  for (const [key, low, high] of [['fromBlock', 0, Number.MAX_SAFE_INTEGER], ['toBlock', 0, Number.MAX_SAFE_INTEGER],
    ['windowBlocks', 1, 10000], ['maxLogRequests', 1, 120], ['maxReceiptAttempts', 1, 200]]) {
    if (!Number.isSafeInteger(c[key]) || c[key] < low || c[key] > high) throw new Error(`Invalid ${key}`);
  }
  if (c.toBlock < c.fromBlock || c.toBlock - c.fromBlock >= 1200000) throw new Error('Select at most 1,200,000 blocks');
  // Only this explicit pair broadens discovery. Empty arrays remain errors.
  if (c.tokens === 'all-native' && c.fingerprints === 'any') return c;
  if (!Array.isArray(c.tokens) || !c.tokens.length || c.tokens.length > 20) throw new Error('Expected 1–20 tokens');
  c.tokens = [...new Set(c.tokens.map(t => hex(t, 20)))].sort();
  if (c.tokens.some(t => !t.startsWith('0x20c0'))) throw new Error('Expected native TIP-20');
  if (!Array.isArray(c.fingerprints) || !c.fingerprints.length || c.fingerprints.length > 20) throw new Error('Expected public fingerprints');
  c.fingerprints = [...new Set(c.fingerprints.map(f => hex(f, 10)))].sort();
  return Object.fromEntries(allowed.map(key => [key, c[key]]));
}

export function createMemoRpc(url, { fetchImpl = fetch, maxBytes = 8 * 1024 * 1024 } = {}) {
  const endpoint = new URL(url);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
    throw new Error('Expected anonymous HTTPS RPC without credentials/query/fragment');
  let id = 0;
  return async (method, params) => {
    if (!['eth_chainId', 'eth_getBlockByNumber', 'eth_getTransactionReceipt', 'eth_getLogs'].includes(method)) throw new Error('RPC method not allowed');
    const requestId = ++id;
    let response;
    try { response = await fetchImpl(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }) }); }
    catch { throw new Error('Public RPC transport failed; pending without automatic retries'); }
    if (!response.ok) { await response.body?.cancel(); throw new Error(`Public RPC HTTP ${response.status}; no authentication or payment attempted`); }
    const reader = response.body.getReader(); const chunks = []; let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        size += value.length;
        if (size > maxBytes) { const e = new Error('RPC response size limit'); e.splitRange = method === 'eth_getLogs'; throw e; }
        chunks.push(value);
      }
    } finally { await reader.cancel(); }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Error('Invalid RPC JSON'); }
    if (body.id !== requestId || body.jsonrpc !== '2.0') throw new Error('Mismatched RPC response');
    if (body.error) {
      const e = new Error('Public RPC rejected request');
      // Only explicit range/size errors permit subdivision; auth/rate/unknown errors stay pending.
      e.splitRange = method === 'eth_getLogs' && [-32005, -32602].includes(body.error.code) &&
        /block range|too many (results|logs)|response size/i.test(String(body.error.message));
      throw e;
    }
    if (!Object.hasOwn(body, 'result')) throw new Error('Missing RPC result');
    return body.result;
  };
}

export async function discoverMemoWindow(config, rpc) {
  const c = validateMemoConfig(config);
  if (c.toBlock - c.fromBlock >= 10000) throw new Error('Window exceeds 10000 blocks');
  const broad = c.tokens === 'all-native';
  const review = [];
  const logs = await rpc('eth_getLogs', [{ fromBlock: q(c.fromBlock), toBlock: q(c.toBlock),
    ...(broad ? {} : { address: c.tokens }), topics: [TRANSFER_WITH_MEMO] }]);
  if (!Array.isArray(logs)) throw new Error('Expected log array');
  const selected = new Map(); const seen = new Map(); let mppLogs = 0;
  for (const log of logs) {
    const height = quantity(log.blockNumber);
    if (height < BigInt(c.fromBlock) || height > BigInt(c.toBlock)) throw new Error('Log outside requested window');
    if (log.removed === true || (!broad && !c.tokens.includes(hex(log.address, 20))) || !Array.isArray(log.topics) ||
      log.topics.length !== 4 || hex(log.topics[0], 32) !== TRANSFER_WITH_MEMO) throw new Error('Log differs from requested filter');
    const normalized = { transactionHash: hex(log.transactionHash, 32), blockHash: hex(log.blockHash, 32),
      blockNumber: q(height), logIndex: q(quantity(log.logIndex)), address: hex(log.address, 20),
      topics: log.topics.map(t => hex(t, 32)), data: hex(log.data, 32) };
    const key = `${normalized.transactionHash}:${normalized.logIndex}`;
    if (seen.has(key)) {
      if (JSON.stringify(seen.get(key)) !== JSON.stringify(normalized)) throw new Error('Conflicting duplicate log');
      continue;
    }
    seen.set(key, normalized);
    const memo = decodeMemo(normalized.topics[3]);
    if (broad && memo.version !== undefined &&
        (memo.version !== 1 || !isNativeToken(normalized.address))) {
      review.push({ version: memo.version, native: isNativeToken(normalized.address), evidence: normalized });
      continue;
    }
    if (memo.status !== 'mpp-v1') continue;
    mppLogs++;
    if (!broad && ![memo.serverFingerprint, memo.clientFingerprint].some(f => c.fingerprints.includes(f))) continue;
    if (!selected.has(normalized.transactionHash)) selected.set(normalized.transactionHash, []);
    selected.get(normalized.transactionHash).push(normalized);
  }
  return { fromBlock: c.fromBlock, toBlock: c.toBlock, returnedLogs: logs.length, uniqueLogs: seen.size, mppLogs, ...(broad ? { review } : {}),
    candidates: [...selected].map(([transactionHash, evidence]) => ({ transactionHash, evidence })),
    chainCompletenessVerified: false };
}

export function verifyDiscoveredLogs(candidate, snapshot) {
  const receipt = snapshot.rawEvidence?.receipts?.find(r => r.transactionHash.toLowerCase() === candidate.transactionHash);
  if (!receipt) throw new Error('Discovery receipt missing');
  for (const wanted of candidate.evidence) {
    const log = receipt.logs.find(l => quantity(l.logIndex) === quantity(wanted.logIndex));
    if (!log || hex(log.transactionHash, 32) !== wanted.transactionHash || hex(log.blockHash, 32) !== wanted.blockHash ||
      quantity(log.blockNumber) !== quantity(wanted.blockNumber) || hex(log.address, 20) !== wanted.address ||
      hex(log.data, 32) !== wanted.data || JSON.stringify(log.topics.map(t => hex(t, 32))) !== JSON.stringify(wanted.topics))
      throw new Error('Discovery log/verified receipt mismatch');
  }
}

const stable = value => JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v);
const inside = (base, path) => { const rel = relative(base, path); return rel !== '' && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel); };

// CLI evidence writes must be owned by this checkout, including all existing symlink ancestors.
export async function privateAcquisitionDirectory(repository, directory) {
  const root = await realpath(repository);
  const requested = resolve(directory);
  const lexicalBase = resolve(repository, '.local');
  if (!inside(lexicalBase, requested)) throw new Error('Acquisition output must be below this repository .local/');
  const base = join(root, '.local');
  try { if ((await lstat(base)).isSymbolicLink()) throw new Error('Acquisition .local must not be a symlink'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  await mkdir(base, { recursive: true, mode: 0o700 });
  let target = base;
  for (const part of relative(lexicalBase, requested).split(sep)) {
    target = join(target, part);
    try { await lstat(target); }
    catch (e) { if (e.code !== 'ENOENT') throw e; await mkdir(target, { mode: 0o700 }); }
    const actual = await realpath(target);
    if (!inside(base, actual)) throw new Error('Acquisition output symlink escapes repository .local/');
    target = actual;
  }
  return target;
}

// fsync the new bytes before rename and its parent afterward: power loss must not
// reset consumed request counters. Budgets are lifetime limits; extension is unsupported.
export async function atomicMemoWrite(path, value, io = { open, rename, rm }) {
  const temp = path + '.' + randomUUID() + '.tmp';
  let file;
  try {
    file = await io.open(temp, 'wx', 0o600);
    await file.writeFile(JSON.stringify(value, null, 2) + '\n');
    await file.sync(); await file.close(); file = null;
    await io.rename(temp, path);
    const directory = await io.open(dirname(path), 'r');
    try { await directory.sync(); } finally { await directory.close(); }
  } finally { if (file) await file.close(); await io.rm(temp, { force: true }); }
}

export async function validateMemoCheckpoint(state, config, source) {
  const invalid = () => { throw new Error('Invalid memo checkpoint state'); };
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  const keys = (value, required, optional = []) => record(value) && required.every(k => Object.hasOwn(value, k)) &&
    Object.keys(value).every(k => required.includes(k) || optional.includes(k));
  const count = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
  const date = value => typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
  if (!keys(state, ['schemaVersion','config','source','anchor','startedAt','logRequests','receiptAttempts','windows',
    'snapshots','status','chainCompletenessVerified','selection','limitation'], ['updatedAt','error']) || state.schemaVersion !== 1 ||
    state.chainCompletenessVerified !== false || typeof state.selection !== 'string' || typeof state.limitation !== 'string' ||
    !date(state.startedAt) || (state.updatedAt !== undefined && !date(state.updatedAt)) ||
    (state.error !== undefined && typeof state.error !== 'string')) invalid();
  if (stable(validateMemoConfig(state.config)) !== stable(config) || state.source !== source) throw new Error('Checkpoint scope/source mismatch');
  if (!count(state.logRequests, config.maxLogRequests) || !count(state.receiptAttempts, config.maxReceiptAttempts) ||
    !['pending','complete','pending-budget','pending-error'].includes(state.status) ||
    !keys(state.anchor, ['number','hash']) || state.anchor.number !== config.toBlock) invalid();
  hex(state.anchor.hash, 32);
  if (!record(state.snapshots) || Object.keys(state.snapshots).length > state.receiptAttempts ||
    !Array.isArray(state.windows) || !state.windows.length) invalid();
  const originalWindows = Math.ceil((config.toBlock - config.fromBlock + 1) / config.windowBlocks);
  if (state.windows.length < originalWindows || state.windows.length > originalWindows + state.logRequests) invalid();
  let next = config.fromBlock; let discovered = 0; const candidates = new Set();
  for (const window of state.windows) {
    if (!keys(window, ['fromBlock','toBlock','status'], ['discovery']) || window.fromBlock !== next ||
      !Number.isSafeInteger(window.toBlock) || window.toBlock < window.fromBlock || window.toBlock > config.toBlock ||
      window.toBlock - window.fromBlock >= config.windowBlocks || !['pending','complete'].includes(window.status)) invalid();
    next = window.toBlock + 1;
    if (window.discovery !== undefined) {
      discovered++;
      const d = window.discovery;
      if (!keys(d, ['fromBlock','toBlock','returnedLogs','uniqueLogs','mppLogs','candidates','chainCompletenessVerified']) ||
        d.fromBlock !== window.fromBlock || d.toBlock !== window.toBlock || d.chainCompletenessVerified !== false ||
        !count(d.returnedLogs, Number.MAX_SAFE_INTEGER) || !count(d.uniqueLogs, d.returnedLogs) || !count(d.mppLogs, d.uniqueLogs) ||
        !Array.isArray(d.candidates) || d.candidates.length > d.mppLogs) invalid();
      const localHashes = new Set(); const evidence = [];
      for (const candidate of d.candidates) {
        if (!keys(candidate, ['transactionHash','evidence']) || !Array.isArray(candidate.evidence) || !candidate.evidence.length) invalid();
        const hash = hex(candidate.transactionHash, 32);
        if (candidate.transactionHash !== hash || localHashes.has(hash) || candidate.evidence.some(log => log.transactionHash !== hash)) invalid();
        localHashes.add(hash); candidates.add(hash); evidence.push(...candidate.evidence);
      }
      if (evidence.length > d.mppLogs) invalid();
      const replay = await discoverMemoWindow({ ...config, fromBlock: window.fromBlock, toBlock: window.toBlock }, async () => evidence);
      if (stable(replay.candidates) !== stable(d.candidates)) invalid();
      if (window.status === 'complete' && d.candidates.some(c => !state.snapshots[c.transactionHash])) invalid();
    } else if (window.status === 'complete') invalid();
  }
  if (next !== config.toBlock + 1 || discovered + state.windows.length - originalWindows > state.logRequests ||
    (state.status === 'complete' && state.windows.some(w => w.status !== 'complete'))) invalid();
  for (const [hash, saved] of Object.entries(state.snapshots)) {
    if (!candidates.has(hash) || !keys(saved, ['file','sha256']) || saved.file !== `${hex(hash, 32)}.json` ||
      typeof saved.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(saved.sha256)) invalid();
  }
  return state;
}

// One directory per immutable selection. Snapshot import uses the existing SQLMesh loader separately.
export async function runMemoAcquisition(input, directory, rpc, { source = 'public-rpc', verify = ingest } = {}) {
  const config = validateMemoConfig(input); const home = resolve(directory);
  if (config.tokens === 'all-native') throw new Error('Broad discovery requires a bounded campaign');
  await mkdir(home, { recursive: true, mode: 0o700 });
  const lock = join(home, '.writer-lock');
  try { await mkdir(lock); } catch { throw new Error('Checkpoint writer lock exists; inspect interrupted writer before removing'); }
  try {
    const path = join(home, 'checkpoint.json'); let state;
    let loaded = false;
    try { state = JSON.parse(await readFile(path, 'utf8')); loaded = true; }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (loaded) await validateMemoCheckpoint(state, config, source);
    const save = () => atomicMemoWrite(path, state);
    const checkedBlock = async number => {
      const b = await rpc('eth_getBlockByNumber', [q(number), false]);
      if (!b || quantity(b.number) !== BigInt(number)) throw new Error('Range block mismatch');
      return { number, hash: hex(b.hash, 32) };
    };
    if (quantity(await rpc('eth_chainId', [])).toString() !== config.chainId) throw new Error('Wrong chain');
    const finalized = await rpc('eth_getBlockByNumber', ['finalized', false]);
    if (!finalized || quantity(finalized.number) < BigInt(config.toBlock)) throw new Error('Range not finalized');
    const anchor = await checkedBlock(config.toBlock);
    if (state && state.anchor.hash !== anchor.hash) throw new Error('Range canonical anchor changed');
    if (!state) {
      const windows = [];
      for (let start = config.fromBlock; start <= config.toBlock; start += config.windowBlocks)
        windows.push({ fromBlock: start, toBlock: Math.min(config.toBlock, start + config.windowBlocks - 1), status: 'pending' });
      state = { schemaVersion: 1, config, source, anchor, startedAt: new Date().toISOString(), logRequests: 0, receiptAttempts: 0,
        windows, snapshots: {}, status: 'pending', chainCompletenessVerified: false,
        selection: 'MPP v1 memo server OR client fingerprint match in approved tokens; unauthenticated declarations, not verified project membership',
        limitation: 'Single public RPC; omitted logs cannot be ruled out. Receipts include adjacent movements, not necessarily selected project demand.' };
      await save();
    }
    for (const [hash, saved] of Object.entries(state.snapshots)) {
      if (saved.file !== `${hex(hash, 32)}.json`) throw new Error('Invalid checkpoint snapshot path');
      if (createHash('sha256').update(await readFile(join(home, saved.file))).digest('hex') !== saved.sha256)
        throw new Error('Checkpoint snapshot changed');
    }
    state.status = 'pending'; delete state.error; await save();
    try {
      for (let index = 0; index < state.windows.length; index++) {
        const window = state.windows[index];
        if (window.status === 'complete') continue;
        if (!window.discovery) {
          if (state.logRequests >= config.maxLogRequests) break;
          state.logRequests++; await save(); // Interrupted/failed requests consume budget too.
          try { window.discovery = await discoverMemoWindow({ ...config, fromBlock: window.fromBlock, toBlock: window.toBlock }, rpc); }
          catch (e) {
            if (e.splitRange && window.toBlock > window.fromBlock) {
              const mid = Math.floor((window.fromBlock + window.toBlock) / 2);
              state.windows.splice(index, 1, { fromBlock: window.fromBlock, toBlock: mid, status: 'pending' },
                { fromBlock: mid + 1, toBlock: window.toBlock, status: 'pending' });
              await save(); index--; continue;
            }
            throw e;
          }
          await save();
        }
        for (const candidate of window.discovery.candidates) {
          if (state.snapshots[candidate.transactionHash]) {
            verifyDiscoveredLogs(candidate, JSON.parse(await readFile(join(home, state.snapshots[candidate.transactionHash].file), 'utf8')));
            continue;
          }
          if (state.receiptAttempts >= config.maxReceiptAttempts) break;
          state.receiptAttempts++; await save();
          const snapshot = await verify({ chainId: config.chainId, tokens: config.tokens, transactionHashes: [candidate.transactionHash] }, rpc, { source });
          verifyDiscoveredLogs(candidate, snapshot);
          const file = `${candidate.transactionHash}.json`;
          await atomicMemoWrite(join(home, file), snapshot);
          state.snapshots[candidate.transactionHash] = { file, sha256: createHash('sha256').update(await readFile(join(home, file))).digest('hex') };
          await save();
        }
        if (window.discovery.candidates.every(c => state.snapshots[c.transactionHash])) window.status = 'complete';
        await save();
        if (window.status !== 'complete') break;
      }
      if ((await checkedBlock(config.toBlock)).hash !== state.anchor.hash) throw new Error('Range canonical anchor changed');
      state.status = state.windows.every(w => w.status === 'complete') ? 'complete' : 'pending-budget';
      state.updatedAt = new Date().toISOString(); await save();
    } catch (e) { state.status = 'pending-error'; state.error = e.message; await save(); throw e; }
    return state;
  } finally { await rm(lock, { recursive: true }); }
}
