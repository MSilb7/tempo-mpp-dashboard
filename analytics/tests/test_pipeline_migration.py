"""Synthetic legacy migration; no source network calls."""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from analytics.pipeline import ROOT,migrate,owner,capture,restore,read
from analytics.acquisition import import_campaign
from analytics.tests.test_pipeline import FIXTURE,RUN

class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name).resolve();self.c=self.root/'campaign';self.w=self.root/'warehouse';self.co=self.root/'coordinator'
        code="import {campaignFixture} from './test/memo-campaign-fixtures.mjs';import {runMemoCampaign} from './lib/memo-campaign.mjs';const f=campaignFixture({batchSize:1,runCaps:{rpc:100,logs:3,receipts:1}});await runMemoCampaign(f.config,process.argv[1],f.rpc,{newBatch:true,synthetic:true});"
        subprocess.run(['node','--input-type=module','-e',code,str(self.c)],cwd=ROOT,check=True,capture_output=True)
        state=read(self.c/'checkpoint.json');import_campaign(self.w,self.c/state['latestManifest']['file'])
        self.shas=[hashlib.sha256((self.c/n).read_bytes()).hexdigest() for n in ['checkpoint.json','requests.jsonl']]
    def migrate(self):return migrate(self.co,self.c,self.w,*self.shas)
    def test_migration_recovery_and_overlap_keep_budget_and_payments(self):
        before=read(self.c/'checkpoint.json');published=(self.w/'latest.json').read_bytes();ledger=(self.c/'requests.jsonl').read_bytes()
        result=self.migrate();self.assertEqual(result['counters'],before['counters'])
        self.assertEqual(read(self.co/'budget/authority.json')['caps'],before['config']['campaignCaps'])
        self.assertEqual(ledger,(self.c/'requests.jsonl').read_bytes())
        with owner(self.co) as session:
            self.assertIsNone(session.import_latest());self.assertEqual(published,(self.w/'latest.json').read_bytes())
            sha=capture(session,self.root/'bundle')
        with owner(self.co,operation='restore') as session:restore(session,self.root/'bundle',self.root/'restored',sha)
        with owner(self.co) as session:
            self.assertIsNone(session.import_latest())
            session.node(RUN,session.spec['stores']['campaign'],self.co/'budget');session.import_latest()
            self.assertIsNone(session.import_latest())
            data=read(Path(session.spec['stores']['warehouse'])/'latest.json')
            self.assertEqual(data['acquisition']['totals']['receiptsVerified'],2)
            self.assertEqual(sum(r['payment_count'] for r in data['daily']),2)
        with self.assertRaises(ValueError):self.migrate()
    def test_changed_inputs_fail_before_binding(self):
        (self.c/'requests.jsonl').write_text((self.c/'requests.jsonl').read_text()+'\n')
        with self.assertRaisesRegex(ValueError,'changed'):self.migrate()
        self.assertFalse(self.co.exists());self.assertNotIn('authorityId',read(self.c/'checkpoint.json'))
    def test_active_legacy_writer_blocks_migration(self):
        (self.c/'.writer-lock').mkdir()
        with self.assertRaises(FileExistsError):self.migrate()
        self.assertFalse(self.co.exists())
    def test_partial_migration_cannot_resume_or_reset(self):
        from analytics import pipeline
        original=pipeline.write
        def fail(path,data):
            if Path(path).name=='pipeline.json':raise OSError('injected interruption')
            original(path,data)
        with patch('analytics.pipeline.write',side_effect=fail):
            with self.assertRaises(OSError):self.migrate()
        self.assertTrue((self.c/'.writer-lock').exists())
        self.assertIn('authorityId',read(self.c/'checkpoint.json'))
        with self.assertRaises((ValueError,FileNotFoundError)):
            with owner(self.co):pass
        with self.assertRaises(ValueError):self.migrate()
    def test_wrong_warehouse_manifest_refuses_before_binding(self):
        from analytics.backend import connect
        with connect(self.w) as db:db.execute("UPDATE raw.acquisition_current SET manifest_id='unrelated'")
        with self.assertRaisesRegex(ValueError,'Warehouse must match'):self.migrate()
        self.assertFalse(self.co.exists());self.assertNotIn('authorityId',read(self.c/'checkpoint.json'))
    def test_ledger_ahead_of_checkpoint_never_refunds(self):
        ledger=self.c/'requests.jsonl';lines=ledger.read_text().splitlines();last=json.loads(lines[-1])
        with ledger.open('a') as f:f.write(json.dumps(dict(seq=last['seq']+1,runId=last['runId'],method='eth_chainId'))+'\n')
        self.shas[1]=hashlib.sha256(ledger.read_bytes()).hexdigest()
        with self.assertRaises(subprocess.CalledProcessError):self.migrate()
        self.assertFalse((self.co/'budget').exists());self.assertNotIn('authorityId',read(self.c/'checkpoint.json'))
        self.assertTrue((self.c/'.writer-lock').exists())
