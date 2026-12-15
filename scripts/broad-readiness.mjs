// Offline reconciliation only. No addresses, hashes or individual facts in output.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { campaignSearch, validateCampaignManifest, validateSnapshots } from '../lib/memo-campaign.mjs';

const read = async path => JSON.parse(await readFile(path));
async function pinned(root, file, sha) {
  const bytes = await readFile(join(root,file));
  if (createHash('sha256').update(bytes).digest('hex') !== sha) throw Error('Evidence changed');
  return JSON.parse(bytes);
}
const [root, store, start, end] = process.argv.slice(2);
const hour = 3600000;
if (![start,end].every(s=>/^\d{4}-\d\d-\d\dT\d\d:00:00Z$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s.replace('Z','.000Z')) ||
    Date.parse(start)>=Date.parse(end)) throw Error('Expected root store startUTC endUTC for whole hours');

const index = await read(join(store,'index.json'));
const transactions = new Set(), movements = new Set(), hours = [];
let lastBlock, synthetic;
for (let time=Date.parse(start); time<Date.parse(end); time+=hour) {
  const stamp = new Date(time).toISOString().slice(0,13);
  const dir = join(root,stamp+'-campaign');
  const state = await read(join(dir,'checkpoint.json'));
  const key = state.latestManifest?.sha256;
  if (!state.servingValid || !/^[a-f0-9]{64}$/.test(key)) throw Error('Missing validated hour '+stamp);
  const m = await validateCampaignManifest(await pinned(dir,'manifests/'+key+'.json',key),dir);
  const scope = campaignSearch(m.config,'broad');
  const [range] = scope.ranges;
  synthetic ??= m.synthetic;
  if (m.synthetic !== synthetic || m.campaignId !== state.campaignId || scope.chainId !== '4217' ||
      scope.segments !== 1 || scope.segmentUnit !== 'hour' || Date.parse(range.startUtc)!==time ||
      (lastBlock !== undefined && range.fromBlock!==lastBlock+1) || !m.windows.every(w=>w.queryCompleted))
    throw Error('Gap or incompatible source '+stamp);
  lastBlock = range.toBlock;
  const pending = new Map();
  let discovered=0;
  for (const w of m.windows) {
    const done = new Set(w.verifiedHashes);
    for (const c of w.discovery.candidates) {
      if (transactions.has(c.transactionHash)) throw Error('Duplicate transaction');
      transactions.add(c.transactionHash);
      discovered++;
      if (!done.has(c.transactionHash)) pending.set(c.transactionHash,{...c,segmentId:w.segmentId});
    }
  }
  const supplement = index[key];
  if (supplement && (supplement.hour!==range.startUtc || supplement.searchScope!=='broad' ||
      Object.keys(supplement.failures).length)) throw Error('Review supplemental failures or scope '+stamp);
  const refs = supplement?.refs ?? [];
  const extra = await validateSnapshots(refs,pending,store,m.config,m.synthetic);
  if (extra.size !== pending.size) throw Error('Unverified candidates '+stamp);
  const publication = await read(join(root,stamp+'-warehouse','latest.json'));
  const coverage = publication.acquisition;
  if (coverage.manifestSha256!==key || coverage.requestedDays.length!==1 ||
      coverage.requestedDays[0].receiptsVerified!==discovered-extra.size)
    throw Error('Warehouse publication does not match original manifest '+stamp);
  let payments=0;
  for (const [base,snapshots] of [[dir,m.snapshots],[store,refs]]) {
    for (const ref of snapshots) {
      const snapshot = await pinned(base,ref.file,ref.sha256);
      for (const t of snapshot.transfers) {
        if (movements.has(t.id)) throw Error('Duplicate movement');
        movements.add(t.id);
        if (t.movement==='transfer' && t.attribution.status==='mpp-v1' &&
            BigInt(t.amountAtomic)>0n && t.payer!==t.recipient) payments++;
      }
    }
  }
  hours.push({start:range.startUtc,discovered,warehouseReceipts:discovered-extra.size,
    supplementalReceipts:extra.size,eligibleMovements:payments});
}
const totals = Object.fromEntries(['discovered','warehouseReceipts','supplementalReceipts','eligibleMovements']
  .map(k=>[k,hours.reduce((n,r)=>n+r[k],0)]));
console.log(JSON.stringify({start,end,synthetic,scope:'broad',totals,hours}));
