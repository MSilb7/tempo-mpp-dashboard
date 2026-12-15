// Re-normalize compatible prior receipts with the broad selectors before charging any new reads.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { validateCampaignManifest, validateSnapshots } from './memo-campaign.mjs';
import { atomicMemoWrite as save } from './memo-discover.mjs';
import { ingest } from './ingest.mjs';

const read = async p=>JSON.parse(await readFile(p));
const digest = b=>createHash('sha256').update(b).digest('hex');
async function pinned(root,file,key) {
  if (!/^[0-9a-f]{64}$/.test(key)) throw Error('Invalid source digest');
  const data=await readFile(join(root,file));
  if (digest(data)!==key) throw Error('Changed historical parent');
  return JSON.parse(data);
}
export async function seedHistory(shared,home,m,candidates) {
  if (m.config.tokens!=='all-native' || !m.windows.every(w=>w.queryCompleted))
    throw Error('Complete broad discovery required');
  const first=m.config.segments[0].startUtc;
  const refs=[],origins=[],used=new Set();
  const index=await read(join(shared,'index.json'));
  for (const {dir,sha256,reuse} of await read(join(shared,'retained.json'))) {
    const t=await pinned(dir,'manifests/'+sha256+'.json',sha256);
    if (!t.config.segments.some(s=>s.startUtc<=first && first<s.endUtc)) continue;
    await validateCampaignManifest(t,dir);
    if (m.synthetic!==t.synthetic || t.config.endpoint!==m.config.endpoint || t.config.chainId!==m.config.chainId)
      throw Error('Different source mode or chain');
    const groups=[[dir,t.snapshots],[shared,index[sha256]?.refs??[]]];
    if (reuse) {
      const pilot=await validateCampaignManifest(await pinned(reuse.dir,'manifests/'+reuse.sha256+'.json',reuse.sha256),reuse.dir);
      groups.push([reuse.dir,pilot.snapshots]);
    }
    for (const [root,items] of groups) for (const ref of items) {
      const hashes=ref.transactionHashes.filter(h=>candidates.has(h));
      if (!hashes.length) continue;
      if (ref.file!=='snapshots/'+ref.sha256+'.json') throw Error('Invalid historical snapshot path');
      const s=await pinned(root,ref.file,ref.sha256);
      if (s.synthetic!==m.synthetic || s.chainId!==m.config.chainId || s.source!==new URL(m.config.endpoint).origin)
        throw Error('Invalid historical evidence mode');
      const receipts=new Map(s.rawEvidence.receipts.map(r=>[r.transactionHash,r]));
      const blocks=new Map(s.rawEvidence.blocks.map(b=>[b.number,b]));
      const boundary={number:'0x'+BigInt(s.finality.blockNumber).toString(16),hash:s.finality.blockHash};
      const replay=await ingest({chainId:s.chainId,tokens:'all-native',transactionHashes:hashes},async(method,[k])=>
        method==='eth_chainId'?'0x'+BigInt(s.chainId).toString(16):method==='eth_getTransactionReceipt'?receipts.get(k):
        k==='finalized'?boundary:blocks.get(k)??(k===boundary.number?boundary:null),{source:s.source,synthetic:s.synthetic});
      replay.acquiredAt=s.acquiredAt;
      const key=digest(JSON.stringify(replay,null,2)+'\n');
      const file='snapshots/'+key+'.json';
      await save(join(home,file),replay);
      refs.push({sha256:key,file,transactionHashes:hashes});
      origins.push({sha256:key,from:ref.sha256,parent:sha256});
      hashes.forEach(h=>used.add(h));
    }
    for (const w of t.windows) for (const hash of w.candidateHashes)
      if (candidates.has(hash) && !used.has(hash)) throw Error('Retained receipt missing during replay');
  }
  await validateSnapshots(refs,candidates,home,m.config,m.synthetic);
  await save(join(home,'overlap.json'),origins);
  return refs;
}
