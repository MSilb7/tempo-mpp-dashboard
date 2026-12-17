"""Offline contract test from an unverified candidate to a guarded public aggregate."""
from datetime import datetime, timezone, timedelta
from pathlib import Path
import json
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from analytics.production import build, ROOT, connect
from analytics.broad_release import projection
from analytics.catalog import normalize_catalog, canonical, sha


class ProductionTest(unittest.TestCase):
    def test_receipts_pending_replay_and_public_boundary(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            home = root/'production'
            subprocess.run(['node','--input-type=module','-',str(root)],cwd=ROOT,check=True,input="""
import {campaignFixture} from './test/memo-campaign-fixtures.mjs';
import {initializeCampaignAuthority,runGuardedCampaign} from './lib/campaign-authority.mjs';
import {createHash} from 'node:crypto';
import {ingest} from './lib/ingest.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
const root=process.argv[2],f=campaignFixture({days:1,runCaps:{rpc:100,logs:2,receipts:1}});
const config={...f.config,tokens:'all-native',fingerprints:'any'};
config.segments[0].endUtc='2026-01-01T01:00:00Z';
await initializeCampaignAuthority(config,root+'/authority',{synthetic:true});
const state=await runGuardedCampaign(config,root+'/2026-01-01T00-campaign',root+'/authority',f.rpc,
 {synthetic:true,newBatch:true,expectedScope:'broad',reserveHourly:async()=>{}});
const transactionHashes=[...f.receipts.keys()].filter(h=>!state.snapshots[0].transactionHashes.includes(h));
const bytes=JSON.stringify(await ingest({chainId:'4217',tokens:'all-native',transactionHashes},f.rpc,
 {synthetic:true,source:new URL(config.endpoint).origin}));
const sha256=createHash('sha256').update(bytes).digest('hex');
const file='snapshots/'+sha256+'.json';
await mkdir(root+'/snapshots');
await writeFile(root+'/'+file,bytes);
await writeFile(root+'/verified.json',JSON.stringify({[state.latestManifest.sha256]:{refs:[{file,sha256,transactionHashes}]}}));
""",text=True)
            config = dict(synthetic=True,groups=[dict(roots=[tmp],store=tmp)],catalog=tmp)
            first = datetime(2026,1,1,tzinfo=timezone.utc)
            end = first+timedelta(hours=1)
            catalog = normalize_catalog(dict(version=1,services=[
                dict(id='example',name='Example',realm='example.com',status='active')]),
                datetime.now(timezone.utc).isoformat())
            catalog.update(snapshotSha256=sha(canonical(catalog)),maxAgeDays=7)
            with patch('analytics.production.load_catalog',return_value=catalog):
                (root/'index.json').write_text('{}')
                build(home,config)
                with connect(home) as db:
                    self.assertEqual(db.execute('select discovered,verified,pending from tempo.usage_coverage').fetchone(),(2,1,1))
                    with self.assertRaisesRegex(ValueError,'pending'):
                        projection(db,first,end)
                (root/'index.json').write_bytes((root/'verified.json').read_bytes())
                from analytics.cohort_adapter import REVIEW, RESULT
                (home/REVIEW).write_text(json.dumps(dict(schema='reviewed-charges-v1',
                    synthetic=True, start='2026-01-01', role_policy='v1', identity='v1',
                    revision='r1', bindings={})))
                build(home,config)
                with connect(home) as db:
                    status = json.loads((home/RESULT).read_bytes())
                    self.assertEqual(status['counts'], {'unknown_role': 2})
                    self.assertEqual(status['blockers'], ['unknown_role', 'coverage'])
                    self.assertIsNone(status['metrics'])
                    data = projection(db,first,end)
                    self.assertEqual(data['windows'][0]['cells'][0]['movements'],2)
                    summary=json.loads((home/'review.json').read_bytes())
                    self.assertEqual(summary['movements'],2)
                    self.assertFalse(summary['samePopulation'])
                    self.assertTrue((home/'reports'/(summary['previous']+'.json')).exists())
                    self.assertEqual(data['coverage']['acquisition']['requestedDays'][0]['status'],'provisional')
                    self.assertEqual(data['serviceAttribution']['services'][0]['status'],'unknown')
                    self.assertNotIn('transactionHash',json.dumps(data))
                    with self.assertRaisesRegex(ValueError,'Missing'):
                        projection(db,first,end+timedelta(hours=1))
                # Execute the same Worker projection against SQLMesh rows in CI.
                from analytics.edge_policy import policy
                from analytics.edge_compare import extract
                release=home/'releases'/'synthetic'
                release.mkdir(parents=True)
                (release/'public-data.json').write_bytes(canonical(data))
                (root/'policy.json').write_bytes(canonical(policy(catalog)))
                subprocess.run(['node','edge/compare.mjs',str(root/'policy.json')],
                               input=canonical(extract(home,'synthetic')),cwd=ROOT,check=True)
                (root/'index.json').write_text('{}')
                with self.assertRaisesRegex(ValueError,'regressed'):
                    build(home,config)
                with self.assertRaisesRegex(ValueError,'dedicated'):
                    build(home,dict(config,synthetic=False))
            subprocess.run(['node','--input-type=module','-e',"""
import {deployStatic} from './deploy/cloudflare-static.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const data=JSON.parse(readFileSync(0));
const check=async d=>{
 const files=Object.fromEntries(['/index.html','/style.css','/app.js','/public-data.json','/404.html','/robots.txt']
 .map(path=>[path,{base64:Buffer.from(path==='/public-data.json'?JSON.stringify(d):'x').toString('base64')}]));
 await deployStatic(async()=>{throw Error('boundary')},null,'offline','test',{files});
};
await assert.rejects(check(data),/boundary/);
const day=data.coverage.acquisition.requestedDays[0];
day.status='complete';
await assert.rejects(check(data),/aggregate contract/);
day.status='provisional';day.payer='forbidden';
await assert.rejects(check(data),/aggregate contract/);
"""],input=json.dumps(data),text=True,cwd=ROOT,check=True)
