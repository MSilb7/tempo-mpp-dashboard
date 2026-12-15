import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seedHistory} from '../lib/history-replay.mjs';
import {writeCampaignFixture} from './memo-campaign-fixtures.mjs';

test('historical replay binds the retained parent and revalidates discovery evidence offline',async t=>{
  const root=await mkdtemp(join(tmpdir(),'history-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const dir=join(root,'parent');
  const {state,manifest:m,manifestPath}=await writeCampaignFixture(dir,{days:1});
  await writeFile(join(root,'index.json'),'{}');
  await writeFile(join(root,'retained.json'),JSON.stringify([{dir,sha256:state.latestManifest.sha256}]));
  await mkdir(join(root,'snapshots'));
  const candidates=new Map(m.windows.flatMap(w=>w.discovery.candidates.map(c=>[c.transactionHash,{...c,segmentId:w.segmentId}])));
  await assert.rejects(seedHistory(root,root,m,candidates),/broad/);
  m.config.tokens='all-native';
  m.config.fingerprints='any';
  const refs=await seedHistory(root,root,m,candidates);
  assert.equal(refs.flatMap(r=>r.transactionHashes).length,2);
  await writeFile(manifestPath,'{}');
  await assert.rejects(seedHistory(root,root,m,candidates),/Changed historical parent/);
});
