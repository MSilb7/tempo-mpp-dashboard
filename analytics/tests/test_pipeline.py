"""Offline fixtures only: single writer, killed owner and generation-safe recovery."""
from datetime import datetime
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from analytics.pipeline import initialize,owner,capture,restore,read,write,ROOT
from analytics.pipeline_owner import check_owner
from analytics.workflow import init_demo,resume

FIXTURE="import {campaignFixture} from './test/memo-campaign-fixtures.mjs';console.log(JSON.stringify(campaignFixture({batchSize:1,runCaps:{rpc:100,logs:3,receipts:1}}).config));"
RUN="import {campaignFixture} from './test/memo-campaign-fixtures.mjs';import {runGuardedCampaign} from './lib/campaign-authority.mjs';const f=campaignFixture({batchSize:1,runCaps:{rpc:100,logs:3,receipts:1}});await runGuardedCampaign(f.config,process.argv[1],process.argv[2],f.rpc,{newBatch:true,synthetic:true});"


class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name).resolve();self.co=self.root/'authority';self.c=self.root/'campaign';self.w=self.root/'warehouse'
        config=json.loads(subprocess.run(['node','--input-type=module','-e',FIXTURE],cwd=ROOT,capture_output=True,text=True,check=True).stdout)
        from analytics import catalog
        from analytics.tests.test_catalog import NOW, body, source, service
        self.cat=self.root/'catalog'
        staged=catalog.refresh(self.cat,fetcher=lambda:body(source(service())),observed_at=NOW)
        catalog.approve(self.cat,staged['candidateId'],as_of=NOW)
        initialize(self.co,config,self.c,self.w,self.cat,synthetic=True)

    def batch(self,s):s.node(RUN,s.spec['stores']['campaign'],self.co/'budget')

    def test_remote_execution_is_blocked(self):
        before=(self.co/'pipeline.json').read_bytes()
        with patch.dict(os.environ,TEMPO_BACKEND='motherduck'):
            with self.assertRaisesRegex(ValueError,'remote'):
                with owner(self.co):pass
        self.assertEqual(before,(self.co/'pipeline.json').read_bytes())

    def test_bound_writers_require_owner_and_concurrent_trigger_fails(self):
        with self.assertRaises(ValueError):init_demo(self.w)
        with owner(self.co) as s:
            with self.assertRaises(ValueError):
                with owner(self.co):pass
            self.batch(s)
            s.import_latest()
            before=(self.w/'latest.json').read_bytes()
            self.assertIsNone(s.import_latest())
            self.assertEqual(before,(self.w/'latest.json').read_bytes())
            data=json.loads(before);self.assertFalse(data['acquisition']['completeForDays'])
            self.assertGreater(data['acquisition']['totals']['receiptsPending'],0)
        with self.assertRaises(ValueError):resume(self.w)
        proc=subprocess.run(['node','--input-type=module','-e',RUN,str(self.c),str(self.co/'budget')],cwd=ROOT,capture_output=True)
        self.assertNotEqual(proc.returncode,0)

    def test_capture_restore_replay_preserves_publication_and_budget(self):
        bundle=self.root/'bundle'
        with owner(self.co) as s:
            self.batch(s);s.import_latest();sha=capture(s,bundle)
        before=(self.w/'latest.json').read_bytes();budget=read(self.co/'budget/authority.json')
        catalog_pointer=(self.cat/'approved.json').read_bytes()
        with owner(self.co,operation='restore') as s:
            result=restore(s,bundle,self.root/'restored',sha)
            self.assertFalse(result['cloudReady'])
            self.assertEqual((Path(s.spec['stores']['catalog'])/'approved.json').read_bytes(),catalog_pointer)
            self.assertEqual((Path(s.spec['stores']['warehouse'])/'latest.json').read_bytes(),before)
            self.assertEqual(read(self.co/'budget/authority.json'),budget)
            # Old paths remain fenced after relocation.
            with self.assertRaises(ValueError):check_owner(self.w)
        with owner(self.co) as s:
            self.assertIsNone(s.import_latest())
            self.batch(s);s.import_latest()
            after=read(Path(s.spec['stores']['warehouse'])/'latest.json')
            self.assertEqual(after['acquisition']['totals']['receiptsVerified'],2)
            self.assertEqual(sum(r['payment_count'] for r in after['daily']),2)
        with owner(self.co,operation='restore') as s:
            with self.assertRaises(ValueError):restore(s,bundle,self.root/'repeat',sha)

    def test_daily_registration_uses_current_lifetime_headroom(self):
        as_of = datetime.fromisoformat('2026-12-11T04:17:00Z')
        budgets = {lane: dict(rpc=0, logs=0, receipts=0)
                   for lane in ('fresh', 'reconcile', 'backlog')}
        budget_path = self.co/'budget/authority.json'
        with owner(self.co) as session:
            self.batch(session)
            before = budget_path.read_bytes()
            result = session.register_daily(as_of, budgets)
            self.assertFalse(result['executionAllowed'])
            authority = json.loads(before)
            self.assertEqual(result['scopeSha256'], authority['campaignId'])
            self.assertLess(result['remainingLifetimeCaps']['receipts'], authority['caps']['receipts'])
            self.assertEqual(budget_path.read_bytes(), before)
        with owner(self.co) as session:
            self.assertEqual(session.register_daily(as_of, budgets), result)
            budgets['fresh']['rpc'] = authority['caps']['rpc']
            with self.assertRaisesRegex(ValueError, 'lifetime headroom'):
                session.register_daily(as_of, budgets)

    def test_old_capture_cannot_regain_spent_requests(self):
        with owner(self.co) as s:
            self.batch(s);s.import_latest();sha=capture(s,self.root/'old')
        with owner(self.co) as s:self.batch(s)
        before=(self.co/'budget/authority.json').read_bytes()
        with owner(self.co,operation='restore') as s:
            with self.assertRaisesRegex(ValueError,'Stale'):restore(s,self.root/'old',self.root/'stale',sha)
        self.assertEqual(before,(self.co/'budget/authority.json').read_bytes())
        self.assertFalse((self.root/'stale').exists())

    def test_lost_owner_stops_model_and_publication(self):
        with self.assertRaises(ValueError):
            with owner(self.co) as s:
                init_demo(self.w);before=(self.w/'latest.json').read_bytes()
                write(self.co/'owner.json',dict(token='replacement'))
                with self.assertRaises(ValueError):resume(self.w)
                from analytics.workflow import publish
                with self.assertRaises(ValueError):publish(self.w)
                self.assertEqual(before,(self.w/'latest.json').read_bytes())

    def test_interrupted_lock_recovery_requires_os_exclusivity(self):
        with owner(self.co) as s:
            (self.c/'.writer-lock').mkdir()
            (self.co/'budget/.writer-lock').mkdir()
            with self.assertRaises(ValueError):
                with owner(self.co):pass
            self.assertTrue((self.c/'.writer-lock').exists())
        with owner(self.co) as s:
            self.assertFalse((self.c/'.writer-lock').exists())
            self.batch(s)

    def test_killed_supervisor_child_retains_exclusive_lock(self):
        import time
        ready=self.root/'child-ready';release=self.root/'release'
        code="""
import os,signal,subprocess,sys
from analytics.pipeline import owner
with owner(sys.argv[1]) as s:
 child="const fs=require('fs');fs.writeFileSync(process.argv[1],'ready');const timer=setInterval(()=>{if(fs.existsSync(process.argv[2]))process.exit(0);},20);setTimeout(()=>process.exit(1),10000);"
 subprocess.Popen(['node','-e',child,sys.argv[2],sys.argv[3]],pass_fds=(s.fd,),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 os.kill(os.getpid(),signal.SIGKILL)
"""
        proc=subprocess.Popen([sys.executable,'-c',code,str(self.co),str(ready),str(release)],cwd=ROOT)
        try:
            self.assertLess(proc.wait(timeout=10),0)
            deadline=time.monotonic()+5
            while not ready.exists() and time.monotonic()<deadline:time.sleep(.02)
            self.assertTrue(ready.exists())
            with self.assertRaisesRegex(ValueError,'active'):
                with owner(self.co):pass
        finally:release.write_text('stop')
        deadline=time.monotonic()+5
        while True:
            try:
                with owner(self.co):break
            except ValueError:
                if time.monotonic()>deadline:raise
                time.sleep(.02)

    def test_ownership_loss_during_audit_never_promotes(self):
        from analytics import workflow
        with self.assertRaises(ValueError):
            with owner(self.co):
                init_demo(self.w);before=(self.w/'latest.json').read_bytes()
                original=workflow.audit_models
                def lose(db,rows):
                    original(db,rows)
                    write(self.co/'owner.json',dict(token='lost-during-audit'))
                with patch('analytics.workflow.audit_models',side_effect=lose):
                    with self.assertRaises(ValueError):workflow.publish(self.w)
                self.assertEqual(before,(self.w/'latest.json').read_bytes())

    def test_copy_interruption_exposes_no_bundle(self):
        with owner(self.co) as s:
            self.batch(s);s.import_latest()
            before=(self.co/'budget/authority.json').read_bytes()
            with patch('analytics.recovery._copy_file',side_effect=OSError('synthetic interruption')):
                with self.assertRaises(OSError):capture(s,self.root/'interrupted')
            self.assertFalse((self.root/'interrupted').exists())
            self.assertEqual(before,(self.co/'budget/authority.json').read_bytes())

    def test_interrupted_restore_can_retry_without_work_or_budget_reset(self):
        with owner(self.co) as s:
            self.batch(s);s.import_latest();sha=capture(s,self.root/'bundle')
        generation=read(self.co/'pipeline.json')['generation']
        budget=(self.co/'budget/authority.json').read_bytes()
        import shutil
        for path in (self.c,self.w,self.cat):shutil.rmtree(path)
        with owner(self.co,operation='restore') as s:
            with self.assertRaises(ValueError):resume(self.w)
            with self.assertRaises(ValueError):self.batch(s)
            with patch('analytics.recovery.restore',side_effect=OSError('interrupted copy')):
                with self.assertRaises(OSError):restore(s,self.root/'bundle',self.root/'failed-copy',sha)
        self.assertEqual(read(self.co/'pipeline.json')['generation'],generation)
        with owner(self.co,operation='restore') as s:
            restore(s,self.root/'bundle',self.root/'retry',sha)
        self.assertEqual(read(self.co/'pipeline.json')['generation'],generation+1)
        self.assertEqual((self.co/'budget/authority.json').read_bytes(),budget)

    def test_corrupt_restore_does_not_switch_stores(self):
        with owner(self.co) as s:
            self.batch(s);s.import_latest();sha=capture(s,self.root/'bundle')
        (self.root/'bundle/campaign/requests.jsonl').write_text('corrupt')
        with owner(self.co,operation='restore') as s:
            with self.assertRaises(ValueError):restore(s,self.root/'bundle',self.root/'bad',sha)
            self.assertEqual(s.spec['stores']['campaign'],str(self.c))

if __name__=='__main__':unittest.main()
