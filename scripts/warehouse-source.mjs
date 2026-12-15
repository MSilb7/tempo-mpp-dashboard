// Offline, hash-pinned replay. Only private staging directories receive raw evidence.
import { readFile, open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { campaignSearch, validateCampaignManifest, validateSnapshots } from '../lib/memo-campaign.mjs';

const [planPath, out] = process.argv.slice(2);
const plan = JSON.parse(await readFile(planPath));
async function pinned(root, file, digest) {
  if (!/^[0-9a-f]{64}$/.test(digest)) throw Error('Bad artifact key');
  const data = await readFile(join(root,file));
  if (createHash('sha256').update(data).digest('hex') !== digest) throw Error('Evidence changed');
  return JSON.parse(data);
}
const output = await open(out,'wx',0o600);
try {
  for (const {dir,key,refs,store,reuse} of plan.inputs) {
    const m = await validateCampaignManifest(await pinned(dir,'manifests/'+key+'.json',key),dir);
    const { searchScope,segmentUnit } = campaignSearch(m.config);
    if (m.synthetic !== plan.synthetic || m.config.chainId !== '4217' ||
        (!plan.synthetic && m.config.endpoint !== 'https://rpc.tempo.xyz/') ||
        (searchScope === 'broad' && segmentUnit !== 'hour')) throw Error('Unexpected campaign scope');
    const pending = new Map();
    const emit = (kind, row) => JSON.stringify({kind,key,...row})+'\n';
    for (const w of m.windows) {
      const seg = m.config.segments.find(s=>s.id===w.segmentId);
      const done = new Set(w.verifiedHashes);
      let lines = emit('window',{start:seg.startUtc,end:seg.endUtc,scope:searchScope,
        lo:w.fromBlock,hi:w.toBlock,queried:w.queryCompleted,at:m.observedAt,review:w.discovery?.review??[]});
      for(const c of w.discovery?.candidates??[]) {
        lines += emit('candidate',{tx:c.transactionHash,lo:w.fromBlock,evidence:c.evidence});
        if (!done.has(c.transactionHash)) pending.set(c.transactionHash,{...c,segmentId:w.segmentId});
      }
      await output.writeFile(lines);
    }
    const groups = [[dir,m.snapshots,'campaign'],[store,refs,'supplement']];
    if (reuse) {
      const other=await validateCampaignManifest(await pinned(reuse.dir,'manifests/'+reuse.sha256+'.json',reuse.sha256),reuse.dir);
      if (other.synthetic!==plan.synthetic || other.config.endpoint!==m.config.endpoint) throw Error('Overlap mismatch');
      groups.push([reuse.dir,other.snapshots,'pilot']);
    }
    for (const [source,items,origin] of groups) {
      if (origin !== 'campaign') {
        const checked = await validateSnapshots(items,pending,source,m.config,m.synthetic);
        for (const h of checked) pending.delete(h);
      }
      for (const ref of items) {
        const s = await pinned(source,ref.file,ref.sha256);
        let lines = '';
        for (const r of s.rawEvidence.receipts)
          lines += emit('receipt',{tx:r.transactionHash,origin,digest:ref.sha256,at:s.acquiredAt,record:r});
        for (const b of s.rawEvidence.blocks)
          lines += emit('block',{height:b.number,record:b});
        for (const t of s.transfers)
          lines += emit('movement',{tx:t.transactionHash,id:t.id,record:t});
        await output.writeFile(lines);
      }
    }
  }
} finally { await output.close(); }
