// Private supplement only. Never mutate a discovery campaign or publish a release.
import { mkdir, readFile, readdir, rmdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { atomicMemoWrite as save } from '../lib/memo-discover.mjs';
import { validateCampaignManifest, validateSnapshots, campaignSearch } from '../lib/memo-campaign.mjs';
import { seedHistory } from '../lib/history-replay.mjs';
import { ingest } from '../lib/ingest.mjs';
import { endpoint, freeRpc, reserve, limits, initialPace, speedUp, slowDown, Congestion } from '../lib/free-rpc.mjs';

process.umask(0o077);
const [action, path, ...roots] = process.argv.slice(2);
const history = action==='history';
const mode = history ? 'run' : action;
if (history && (roots.length!==1 || !/\d{4}-\d\d-\d\dT\d\d-campaign$/.test(roots[0])))
  throw Error('Expected one historical campaign directory');
if (!['init','audit','run'].includes(mode) || !path || !roots.length) throw new Error('Expected init|audit|run store sources...');
const shared = resolve(path);
const home = history ? resolve(roots[0]+'-supplement') : shared;
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const digest = data => createHash('sha256').update(data).digest('hex');
const ledgerFile = join(shared,'budget.json');
const indexFile = join(home,'index.json');
const lock = join(shared,'lock');
if (mode === 'init') {
  await mkdir(home);
  await mkdir(join(home,'snapshots'));
  await save(ledgerFile, []);
  await save(indexFile, {});
  process.exit(0);
}
const paceFile = join(shared,'pace.json');
const maxRun = Number(process.env.VERIFY_LIMIT || 4000);
if (!Number.isInteger(maxRun) || maxRun < 1 || maxRun > 4000) throw new Error('Invalid run size');

async function sources(index) {
  const jobs = [];
  const hours = new Set();
  const unavailable = [];
  const inputs = [];
  if (history) inputs.push({dir:roots[0]});
  else for (const root of roots) {
    for (const folder of (await readdir(root)).filter(name => /^\d{4}-\d\d-\d\dT\d\d-campaign$/.test(name)))
      inputs.push({dir:join(root,folder)});
  }
  if ((await readdir(home)).includes('retained.json')) {
    for (const entry of await read(join(home,'retained.json'))) {
      if (!entry.sha256) throw new Error('Archive manifest pin required');
      inputs.push(entry);
    }
  }
  const seen = new Set();
  for (const {dir,sha256,reuse} of inputs) {
    const state = await read(join(dir,'checkpoint.json'));
    if (!state.servingValid || !state.latestManifest) {
      unavailable.push(dir.split('/').at(-1));
      continue;
    }
    const key = state.latestManifest.sha256;
    if ((sha256 && key !== sha256) || !/^[0-9a-f]{64}$/.test(key)) throw new Error('Invalid manifest key');
    const data = await readFile(join(dir,'manifests',key+'.json'));
    if (digest(data) !== key) throw new Error('Manifest changed');
    const m = await validateCampaignManifest(JSON.parse(data),dir);
    const {searchScope,segmentUnit} = campaignSearch(m.config);
    const hour = m.config.segments[0].startUtc;
    if (m.synthetic || m.config.chainId !== '4217' || m.config.endpoint !== endpoint + '/' ||
        (sha256 ? segmentUnit !== 'day' : m.config.segments.length !== 1 || segmentUnit !== 'hour') || hours.has(hour) ||
        m.campaignId !== state.campaignId) throw new Error('Unexpected verification source');
    hours.add(hour);
    const candidates = new Map();
    for (const w of m.windows) {
      for (const hash of w.candidateHashes) {
        if (seen.has(hash)) throw new Error('Overlapping candidate sources');
        seen.add(hash);
      }
      const done = new Set(w.verifiedHashes);
      for (const c of w.discovery?.candidates ?? []) {
        if (!done.has(c.transactionHash)) candidates.set(c.transactionHash,{...c,segmentId:w.segmentId});
      }
    }
    if (history && (!state.authorityId || searchScope!=='broad' || !m.windows.every(w=>w.queryCompleted)))
      throw Error('Unmetered or incomplete historical discovery');
    if (history && !index[key]) {
      if (Object.keys(index).length) throw Error('Historical manifest changed');
      index[key]={hour,searchScope,refs:await seedHistory(shared,home,m,candidates),failures:{}};
      await save(indexFile,index);
    }
    const record = index[key] ??= {hour,searchScope,refs:[],failures:{}};
    const checked = await validateSnapshots(record.refs,candidates,home,m.config,false);
    if (reuse) {
      const bytes = await readFile(join(reuse.dir,'manifests',reuse.sha256+'.json'));
      if (digest(bytes) !== reuse.sha256) throw new Error('Invalid overlap manifest');
      const other = await validateCampaignManifest(JSON.parse(bytes),reuse.dir);
      if (other.synthetic || other.config.endpoint !== m.config.endpoint) throw new Error('Invalid overlap source');
      const prior = await validateSnapshots(other.snapshots,candidates,reuse.dir,m.config,false);
      for (const hash of prior) {
        if (checked.has(hash)) throw new Error('Duplicate receipt');
        checked.add(hash);
      }
    }
    const pending = [...candidates.keys()].filter(h => !checked.has(h));
    jobs.push({m,key,hour,searchScope,candidates,record,pending,segmentUnit});
  }
  if (Object.keys(index).length !== jobs.length) throw new Error('Previously indexed source missing or changed');
  if (!jobs.length) throw new Error('No validated sources');
  jobs.sort((a,b) => b.hour.localeCompare(a.hour));
  const live = jobs.filter(j => j.segmentUnit === 'hour');
  if (!live.length) throw new Error('No live sources');
  for (let i=1; i<live.length; i++) {
    if (Date.parse(live[i-1].hour)-Date.parse(live[i].hour) !== 3600000)
      unavailable.push('Gap after '+live[i].hour);
  }
  return {jobs,unavailable};
}

async function run() {
  let pace = (await readdir(shared)).includes('pace.json') ? await read(paceFile) : initialPace;
  if (![pace.groupLimit,pace.delayMs,pace.strikes,pace.resumeAt].every(n => Number.isSafeInteger(n) && n >= 0) ||
      pace.groupLimit < 25 || pace.groupLimit > 4000 || pace.delayMs < 100 || pace.delayMs > 2000)
    throw new Error('Invalid pace');
  const limit = Math.min(maxRun,pace.groupLimit);
  let ledger = await read(ledgerFile);
  const index = await read(indexFile);
  const {jobs,unavailable} = await sources(index);
  const start = Date.now();
  let attempted = 0, verified = 0, http = 0, rpc = 0;
  const status = async reason => {
    if (['run bound','queue scanned','rolling hour budget'].includes(reason) && verified > 0) {
      pace = speedUp(pace,verified);
      await save(paceFile,pace);
    }
    const coverage = jobs.map(({hour,searchScope,m,pending,record,segmentUnit}) => ({
      hour,endUtc:m.config.segments.at(-1).endUtc,segmentUnit,searchScope,windowsComplete:m.windows.every(w => w.queryCompleted),
      discovered:m.windows.reduce((n,w) => n + w.candidateHashes.length,0),
      pending:pending.length,quarantined:Object.values(record.failures).filter(f => f.count >= 3).length
    }));
    const hours = coverage.filter(c => c.segmentUnit === 'hour');
    const retained = coverage.filter(c => c.segmentUnit === 'day');
    const summary = {at:new Date().toISOString(),reason,pace,attempted,verified,http,rpc,ms:Date.now()-start,unavailable,hours,retained};
    await save(join(home,'status.json'),summary);
    console.log(JSON.stringify(summary));
  };
  if (mode === 'audit') return status('offline replay');
  if (Date.now() < pace.resumeAt) return status('cooldown');
  for (const {m,record,pending,candidates} of jobs) {
    if (!pending.length) continue;
    const ready = pending.filter(h => !record.failures[h]);
    const retries = pending.filter(h => record.failures[h]?.count < 3 && record.failures[h].after <= Date.now());
    while (ready.length || retries.length) {
      if (attempted >= limit || Date.now()-start > 240000) return status('run bound');
      const available = reserve(ledger,0,0);
      const room = Math.min(limits.receipts-available.reduce((n,r)=>n+r.receipts,0),
        Math.floor((limits.rpc-5-available.reduce((n,r)=>n+r.rpc,0))/3));
      if (history && (room < 1 || available.reduce((n,r)=>n+r.receipts,0)>=35000 ||
          available.reduce((n,r)=>n+r.rpc,0)>=120000 || Date.now()-start>100000 ||
          new Date().getUTCMinutes()>=58)) return status('fresh reserve');
      if (room < 1) return status('rolling hour budget');
      const segment = candidates.get(ready[0] ?? retries[0]).segmentId;
      const anchor = m.anchors.find(a => a.id === segment);
      if (!anchor) throw new Error('Missing segment anchor');
      const hashes = [];
      if (!ready.length) hashes.push(retries.shift());
      while (ready.length && hashes.length < Math.min(25,room,limit-attempted) &&
             candidates.get(ready[0]).segmentId === segment) hashes.push(ready.shift());
      const stats = {http:0,rpc:0,reserved:5+3*hashes.length};
      ledger = reserve(ledger,stats.reserved,hashes.length);
      if (!ledger) throw new Error('Budget denied');
      await save(ledgerFile,ledger);
      attempted += hashes.length;
      const request = freeRpc(stats,25,fetch,pace.delayMs);
      let ref;
      try {
        const snapshot = await ingest({chainId:'4217',tokens:m.config.tokens,transactionHashes:hashes},
          request,{source:endpoint});
        const anchors = [anchor.from,anchor.to];
        const headers = await request.batch(anchors.map(a => ['eth_getBlockByNumber',['0x'+a.number.toString(16),false]]));
        if (headers.some((b,i)=>b?.hash !== anchors[i].hash || Number(b.number) !== anchors[i].number))
          throw new Error('Campaign anchor changed');
        const sha256 = digest(JSON.stringify(snapshot,null,2)+'\n');
        ref = {file:'snapshots/'+sha256+'.json',sha256,transactionHashes:hashes};
        await save(join(home,ref.file),snapshot);
        await validateSnapshots([ref],candidates,home,m.config,false);
      } catch (err) {
        http += stats.http;
        rpc += stats.rpc;
        if (err instanceof Congestion || err.name === 'TimeoutError') {
          pace = slowDown(pace,err);
          await save(paceFile,pace);
          return status(err instanceof Congestion ? err.message : 'Timeout');
        }
        const reason = /^HTTP \d+$/.test(err.message) ? err.message : err.name;
        if (reason === 'HTTP 402' || err.message === 'Campaign anchor changed') {
          await save(join(shared,'paused.json'),{reason,at:Date.now()});
        } else {
          for (const h of hashes) {
            const count = (record.failures[h]?.count ?? 0)+1;
            record.failures[h] = {count,reason,after:Date.now()+count*300000};
          }
          await save(indexFile,index);
        }
        process.exitCode = 1;
        console.error('Verification failed',reason);
        return status(reason);
      }
      record.refs.push(ref);
      for (const hash of hashes) {
        pending.splice(pending.indexOf(hash),1);
        delete record.failures[hash];
      }
      await save(indexFile,index);
      verified += hashes.length;
      rpc += stats.rpc;
      http += stats.http;
      console.log(JSON.stringify({verified,http,rpc,ms:Date.now()-start}));
    }
  }
  await status('queue scanned');
}
await mkdir(lock);
try {
  if (mode === 'run' && (await readdir(shared)).includes('paused.json')) throw new Error('Operator review required');
  if (history) {
    const fresh=await read(join(shared,'status.json'));
    if (fresh.unavailable.length || [...fresh.hours,...fresh.retained].some(h=>h.pending || !h.windowsComplete || h.quarantined) ||
        Date.parse(fresh.hours[0].endUtc)!==Math.floor(Date.now()/3600000)*3600000 ||
        fresh.hours[0].searchScope!=='broad') throw Error('Fresh priority');
    if (!(await readdir(resolve(home,'..'))).includes(home.split('/').at(-1))) {
      await mkdir(home);
      await mkdir(join(home,'snapshots'));
      await save(indexFile,{});
    }
  }
  await run();
} finally { await rmdir(lock); }
