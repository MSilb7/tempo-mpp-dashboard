"""Synthetic offline recovery assessment; never a cloud freshness proof."""
from datetime import timedelta
import json
import fcntl
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from analytics import acquisition_recovery as recovery, catalog
from analytics.tests.test_catalog import NOW, body, source, service


class AcquisitionRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.campaign = self.root/'campaign'
        self.catalog = self.root/'catalog'
        subprocess.run(['node', str(recovery.ROOT/'test/memo-campaign-fixtures.mjs'), str(self.campaign)],
                       check=True, capture_output=True, timeout=30)
        staged = catalog.refresh(self.catalog, fetcher=lambda: body(source(service())), observed_at=NOW)
        catalog.approve(self.catalog, staged['candidateId'], as_of=NOW)

    def assess(self, **kwargs):
        return recovery.assess(self.campaign, self.catalog, as_of=NOW, **kwargs)

    def test_valid_is_blocked_read_only_and_never_networks(self):
        before = [recovery._inventory(p, 100, 10**7) for p in (self.campaign, self.catalog)]
        with patch('analytics.catalog.fetch_public_catalog', side_effect=AssertionError('network forbidden')):
            result = self.assess()
        self.assertTrue(result['integrityVerified'])
        self.assertFalse(result['resumeAllowed'])
        self.assertEqual(result['status'], 'blocked')
        self.assertEqual(result['campaign']['chargedCounters']['receipts'], 6)
        self.assertEqual(before, [recovery._inventory(p, 100, 10**7) for p in (self.campaign, self.catalog)])
        self.assertNotIn('0x', json.dumps(result))
        proc = subprocess.run([str(Path(__import__('sys').executable)), '-m', 'analytics.acquisition_recovery',
                               '--campaign', str(self.campaign), '--catalog', str(self.catalog)],
                              capture_output=True, text=True, timeout=30, cwd=recovery.ROOT)
        self.assertEqual(proc.returncode, 2)
        self.assertFalse(json.loads(proc.stdout)['resumeAllowed'])

    def test_old_valid_capture_cannot_prove_remaining_budget(self):
        script = '''
import { campaignFixture } from './test/memo-campaign-fixtures.mjs';
import { runMemoCampaign } from './lib/memo-campaign.mjs';
import { cp } from 'node:fs/promises';
const [current,old] = process.argv.slice(1);
const f=campaignFixture({receiptsPerDay:3,batchSize:1,runCaps:{rpc:100,logs:1,receipts:1}});
const first=await runMemoCampaign(f.config,current,f.rpc,{newBatch:true,synthetic:true});
await cp(current,old,{recursive:true});
const next=await runMemoCampaign(f.config,current,f.rpc,{newBatch:true,synthetic:true});
console.log(JSON.stringify([first.counters.rpc,next.counters.rpc]));
'''
        current, old = self.root/'current', self.root/'old'
        proc = subprocess.run(['node', '--input-type=module', '-e', script, str(current), str(old)],
                              capture_output=True, text=True, check=True, cwd=recovery.ROOT, timeout=30)
        first, latest = json.loads(proc.stdout)
        self.assertGreater(latest, first)
        report = recovery.assess(old, self.catalog, as_of=NOW)
        self.assertTrue(report['integrityVerified'])
        self.assertFalse(report['resumeAllowed'])
        self.assertEqual(report['campaign']['chargedCounters']['rpc'], first)
        self.assertIn('independent_budget_continuity_unverified', report['blockers'])
        self.assertEqual(json.loads((current/'checkpoint.json').read_text())['counters']['rpc'], latest)

    def test_corrupt_ledger_and_missing_snapshot_are_invalid(self):
        path=self.campaign/'requests.jsonl'; original=path.read_bytes()
        path.write_bytes(original[:-1])
        result=self.assess()
        self.assertFalse(result['integrityVerified']);self.assertFalse(result['resumeAllowed'])
        self.assertIn('campaign_verification_failed',result['blockers'])
        path.write_bytes(original)
        next((self.campaign/'snapshots').iterdir()).unlink()
        self.assertFalse(self.assess()['integrityVerified'])

    def test_missing_catalog_dependency_and_stale_versions(self):
        approved=(self.catalog/'approved.json').read_bytes()
        result=recovery.assess(self.campaign,self.catalog,as_of=NOW+timedelta(days=8))
        self.assertTrue(result['integrityVerified'])
        self.assertFalse(result['catalog']['approvedFreshAtAssessment'])
        self.assertIn('approved_catalog_stale',result['blockers'])
        self.assertEqual(approved,(self.catalog/'approved.json').read_bytes())
        next((self.catalog/'raw').iterdir()).unlink()
        result=self.assess()
        self.assertFalse(result['integrityVerified'])
        self.assertIn('catalog_verification_failed',result['blockers'])

    def test_missing_store_busy_store_symlinks_and_limits_reject_without_creation(self):
        missing=self.root/'missing'
        self.assertFalse(recovery.assess(missing,self.catalog,as_of=NOW)['integrityVerified'])
        self.assertFalse(missing.exists())
        (self.campaign/'.writer-lock').mkdir()
        self.assertFalse(self.assess()['integrityVerified'])
        (self.campaign/'.writer-lock').rmdir()
        (self.campaign/'link').symlink_to(self.catalog)
        self.assertFalse(self.assess()['integrityVerified'])
        (self.campaign/'link').unlink()
        self.assertFalse(self.assess(max_bytes=1)['integrityVerified'])
        self.assertFalse(self.assess(max_files=1)['integrityVerified'])

    def test_changed_store_and_unapproved_catalog_rejected(self):
        real_inventory=recovery._inventory
        count=0
        def change(*args,**kwargs):
            nonlocal count
            count+=1
            if count==3:
                (self.campaign/'changed').write_text('synthetic change')
            return real_inventory(*args,**kwargs)
        with patch.object(recovery,'_inventory',side_effect=change):
            result=self.assess()
        self.assertFalse(result['integrityVerified'])
        self.assertIn('stability_verification_failed',result['blockers'])
        (self.catalog/'approved.json').unlink()
        self.assertFalse(self.assess()['integrityVerified'])

    def test_busy_catalog_blocks_without_mutation_or_campaign_inspection(self):
        before=recovery._inventory(self.catalog,100,10**7)
        with (self.catalog/'.lock').open('rb') as writer:
            fcntl.flock(writer,fcntl.LOCK_EX | fcntl.LOCK_NB)
            with patch.object(recovery.subprocess,'run',side_effect=AssertionError('must stop before inspection')):
                result=self.assess()
            self.assertFalse(result['integrityVerified'])
            self.assertFalse(result['resumeAllowed'])
            self.assertIn('inventory_verification_failed',result['blockers'])
        self.assertEqual(before,recovery._inventory(self.catalog,100,10**7))
        self.assertTrue(self.assess()['integrityVerified'])

    def test_parent_symlink_aliases_do_not_bypass_disjoint_stores(self):
        alias=self.root/'alias'
        alias.symlink_to(self.root,target_is_directory=True)
        with patch.object(recovery.subprocess,'run',side_effect=AssertionError('must reject aliases before inspection')):
            result=recovery.assess(alias/'catalog',self.catalog,as_of=NOW)
        self.assertFalse(result['integrityVerified'])
        self.assertIn('inventory_verification_failed',result['blockers'])
        # Distinct stores remain assessable through a parent alias after canonicalization.
        self.assertTrue(recovery.assess(alias/'campaign',self.catalog,as_of=NOW)['integrityVerified'])
