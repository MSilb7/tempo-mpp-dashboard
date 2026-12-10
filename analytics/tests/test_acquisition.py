"""Invented campaign sources through real receipt replay, SQLMesh and publication."""
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from analytics.acquisition import (COUNTS, SELECTION, canonical, import_campaign,
                                   validate_public_acquisition)
from analytics.snapshots import ROOT, load_snapshot
from analytics.workflow import connect, publish, resume


def summary():
    counts = dict(windowsRequested=2, windowsQueried=1, windowsComplete=0,
        candidatesDiscovered=3, receiptsVerified=1, receiptsPending=2)
    return dict(schemaVersion=1, method='bounded-memo-campaign-v1', manifestSha256='a'*64,
        updatedAt='2026-02-01T00:00:00Z', sourceKind='anonymous-public-rpc', tokenCount=1, fingerprintCount=1,
        requestedDays=[dict(date='2026-01-01',status='partial',**counts)], totals=counts,
        scope='memo-selected-receipts',selection=SELECTION,completeForDays=False,
        chainCompletenessVerified=False,candidateCountIsLowerBound=True)


class PublicAcquisitionTests(unittest.TestCase):
    def test_explicit_pending_and_incomplete_summary(self):
        original = summary()
        self.assertEqual(validate_public_acquisition(original), original)
        pending = summary()
        for target in [pending['totals'],pending['requestedDays'][0]]:
            for key in COUNTS:
                if key != 'windowsRequested': target[key]=0
        pending['requestedDays'][0]['status']='pending'
        self.assertEqual(validate_public_acquisition(pending), pending)
        empty = summary()
        for target in [empty['totals'],empty['requestedDays'][0]]:
            for key in COUNTS: target[key]=2 if key.startswith('windows') else 0
        empty['requestedDays'][0]['status']='complete'
        self.assertFalse(validate_public_acquisition(empty)['completeForDays'])

    def test_summary_rejects_privacy_completeness_and_impossible_counts(self):
        mutations = [lambda s:s.update(endpoint='https://private.example/secret'),
            lambda s:s.update(completeForDays=True),lambda s:s.update(chainCompletenessVerified=True),
            lambda s:s.update(candidateCountIsLowerBound=False),lambda s:s.update(tokenCount=True),
            lambda s:s.update(updatedAt='no'),lambda s:s['requestedDays'][0].update(receiptsPending=0),
            lambda s:s['requestedDays'][0].update(windowsComplete=1),
            lambda s:s['requestedDays'][0].update(windowsQueried=2,candidatesDiscovered=1,receiptsVerified=0,receiptsPending=1),
            lambda s:s['requestedDays'][0].update(windowsComplete=2),lambda s:s['requestedDays'][0].update(status='complete'),
            lambda s:s['totals'].update(receiptsVerified=0),lambda s:s['requestedDays'].append(copy.deepcopy(s['requestedDays'][0]))]
        for mutate in mutations:
            candidate=copy.deepcopy(summary());mutate(candidate)
            with self.subTest(mutate=mutate),self.assertRaises(ValueError):validate_public_acquisition(candidate)


def campaign(folder):
    result = subprocess.run(['node', str(ROOT/'test/memo-campaign-fixtures.mjs'), str(folder)],
        capture_output=True,text=True,check=True)
    path=Path(result.stdout.strip())
    return path,json.loads(path.read_text())


def revision(folder, manifest):
    raw=(json.dumps(manifest,indent=2)+'\n').encode()
    path=folder/'manifests'/(hashlib.sha256(raw).hexdigest()+'.json')
    path.write_bytes(raw)
    return path


def partial(full, queried=1):
    out=copy.deepcopy(full)
    first=out['snapshots'][0]
    selected=set(first['transactionHashes'])
    out['snapshots']=[first]
    out['status']='partial'
    for i,w in enumerate(out['windows']):
        w['verifiedHashes']=[h for h in w['candidateHashes'] if h in selected]
        if i>=queried:
            w.update(queryCompleted=False,discovery=None,candidateHashes=[],verifiedHashes=[])
    return out


class CampaignWarehouseTests(unittest.TestCase):
    def test_guarded_campaign_sqlmesh_publication_replay(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); source=root/'campaign'; home=root/'warehouse'
            authority=root/'independent-authority'
            result=subprocess.run(['node',str(ROOT/'test/memo-campaign-fixtures.mjs'),
                str(source),str(authority)],capture_output=True,text=True,check=True)
            manifest=Path(result.stdout.strip())
            import_campaign(home,manifest)
            before=(home/'latest.json').read_bytes(); out=json.loads(before)
            self.assertTrue(out['synthetic'])
            self.assertEqual(sum(d['payment_count'] for d in out['daily']),6)
            self.assertEqual(out['acquisition']['totals']['receiptsVerified'],6)
            self.assertFalse(out['acquisition']['completeForDays'])
            record=json.loads((authority/'authority.json').read_text())
            checkpoint=json.loads((source/'checkpoint.json').read_text())
            self.assertEqual(record['counters'],checkpoint['counters'])
            self.assertEqual(record['authorityId'],checkpoint['authorityId'])
            self.assertIsNone(import_campaign(home,manifest))
            self.assertEqual((home/'latest.json').read_bytes(),before)
            # Runtime authority identity/counters do not leak into publication.
            self.assertNotIn(record['authorityId'],before.decode())

    def test_overlap_replay_coverage_only_revision_and_historical_expansion(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); source=root/'campaign';home=root/'warehouse'
            _,full=campaign(source)
            first=partial(full)
            path=revision(source,first)
            # A prior observation of the same receipts may have different
            # acquisition metadata; it must not double-count or block import.
            prior=json.loads((source/first['snapshots'][0]['file']).read_text())
            prior['acquiredAt']='2026-02-01T00:00:00Z'
            old=root/'prior.json';old.write_text(json.dumps(prior))
            load_snapshot(home,old)
            before_future=(home/'latest.json').read_bytes()
            future=copy.deepcopy(prior);future['acquiredAt']='2099-01-01T00:00:00Z'
            future_path=root/'future.json';future_path.write_text(json.dumps(future))
            with self.assertRaisesRegex(ValueError,'future-dated'):load_snapshot(home,future_path)
            self.assertEqual((home/'latest.json').read_bytes(),before_future)
            import_campaign(home,path)
            before=(home/'latest.json').read_bytes();out=json.loads(before)
            self.assertTrue(out['synthetic'])
            self.assertEqual(sum(d['payment_count'] for d in out['daily']),2)
            self.assertEqual([d['status'] for d in out['acquisition']['requestedDays']],['complete','pending','pending'])
            self.assertIsNone(import_campaign(home,path))
            self.assertEqual((home/'latest.json').read_bytes(),before)
            # Discovery advances on an additional day without adding receipts.
            more=partial(full,queried=2);more['runId']=2
            revised=revision(source,more)
            self.assertIsNotNone(import_campaign(home,revised))
            revised_out=json.loads((home/'latest.json').read_text())
            self.assertEqual(revised_out['daily'],out['daily'])
            self.assertEqual(revised_out['acquisition']['totals']['receiptsPending'],2)
            self.assertNotEqual(revised_out['acquisition']['manifestSha256'],out['acquisition']['manifestSha256'])
            full['runId']=3
            import_campaign(home,revision(source,full))
            final=json.loads((home/'latest.json').read_text())
            self.assertEqual(sum(d['payment_count'] for d in final['daily']),6)
            self.assertEqual(final['acquisition']['totals']['receiptsVerified'],6)
            self.assertFalse(final['acquisition']['completeForDays'])
            self.assertTrue(final['acquisition']['candidateCountIsLowerBound'])
            self.assertEqual([d['status'] for d in final['acquisition']['requestedDays']],['complete']*3)
            encoded=json.dumps(final['acquisition'])
            for forbidden in ['transactionHashes','synthetic.example','fingerprints','0x']:
                self.assertNotIn(forbidden,encoded)
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM raw.receipt_evidence').fetchone()[0],6)
                self.assertEqual(db.execute('SELECT count(*) FROM raw.acquisition_manifests').fetchone()[0],3)
                self.assertEqual(db.execute("SELECT count(*) FROM raw.acquisition_manifests WHERE status='pending'").fetchone()[0],0)

    def test_interrupted_stage_cannot_publish_partial_batch_and_retry_recovers(self):
        from analytics import snapshots
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); source=root/'campaign';home=root/'warehouse'
            _,full=campaign(source);first=partial(full)
            import_campaign(home,revision(source,first));before=(home/'latest.json').read_bytes()
            full['runId']=2;path=revision(source,full)
            original=snapshots._stage_snapshot;calls=[]
            def interrupted(*args,**kwargs):
                calls.append(1)
                if len(calls)==2:raise RuntimeError('synthetic interruption')
                return original(*args,**kwargs)
            with patch('analytics.snapshots._stage_snapshot',side_effect=interrupted):
                with self.assertRaisesRegex(RuntimeError,'interruption'):import_campaign(home,path)
            self.assertEqual((home/'latest.json').read_bytes(),before)
            with self.assertRaisesRegex(ValueError,'missing campaign snapshots'):resume(home)
            self.assertEqual((home/'latest.json').read_bytes(),before)
            import_campaign(home,path)
            self.assertEqual(json.loads((home/'latest.json').read_text())['acquisition']['totals']['receiptsVerified'],6)

    def test_manifest_artifact_metadata_and_extra_facts_fail_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);source=root/'campaign';home=root/'warehouse'
            path,full=campaign(source)
            import_campaign(home,path);before=(home/'latest.json').read_bytes()
            identifier=hashlib.sha256(path.read_bytes()).hexdigest()
            artifact=home/'acquisitions'/identifier/'manifests'/(identifier+'.json')
            original=artifact.read_bytes();artifact.write_bytes(original+b' ')
            with self.assertRaises(ValueError):publish(home)
            self.assertEqual((home/'latest.json').read_bytes(),before);artifact.write_bytes(original)
            ref=full['snapshots'][0]
            stored=artifact.parent.parent/ref['file'];raw=stored.read_bytes();stored.write_bytes(raw+b' ')
            with self.assertRaises(ValueError):publish(home)
            self.assertEqual((home/'latest.json').read_bytes(),before);stored.write_bytes(raw)
            with connect(home) as db:
                key,record=db.execute('SELECT snapshot_id,manifest FROM raw.snapshots LIMIT 1').fetchone()
                altered=json.loads(record);altered['acquiredAt']='2026-01-01T00:00:00Z'
                db.execute('UPDATE raw.snapshots SET manifest=? WHERE snapshot_id=?',[canonical(altered),key])
            with self.assertRaisesRegex(ValueError,'metadata altered'):publish(home)
            with self.assertRaisesRegex(ValueError,'metadata altered'):import_campaign(home,path)
            self.assertEqual((home/'latest.json').read_bytes(),before)
            with connect(home) as db:
                db.execute('UPDATE raw.snapshots SET manifest=? WHERE snapshot_id=?',[record,key])
                db.execute("INSERT INTO raw.receipt_evidence VALUES ('4217:unrelated','{}')")
            with self.assertRaisesRegex(ValueError,'receipt set'):publish(home)
            with self.assertRaisesRegex(ValueError,'outside campaign'):import_campaign(home,path)
            self.assertEqual((home/'latest.json').read_bytes(),before)
            with connect(home) as db:
                db.execute("DELETE FROM raw.receipt_evidence WHERE transaction_id='4217:unrelated'")
                # Exact evidence comparison also protects excluded movements,
                # which model conservation alone would not notice.
                key,record=db.execute('SELECT transfer_id,record FROM raw.movements LIMIT 1').fetchone()
                altered=json.loads(record);altered['decimals']=8
                db.execute('UPDATE raw.movements SET record=? WHERE transfer_id=?',[canonical(altered),key])
            with self.assertRaisesRegex(ValueError,'movement set'):publish(home)
            self.assertEqual((home/'latest.json').read_bytes(),before)
            with connect(home) as db:db.execute('UPDATE raw.movements SET record=? WHERE transfer_id=?',[record,key])
            self.assertIsNone(import_campaign(home,path))
            self.assertEqual((home/'latest.json').read_bytes(),before)

    def test_invalid_source_manifest_does_not_create_warehouse(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);source=root/'campaign';home=root/'warehouse'
            _,full=campaign(source)
            full['chainCompletenessVerified']=True
            with self.assertRaisesRegex(ValueError,'offline evidence'):import_campaign(home,revision(source,full))
            self.assertFalse(home.exists())
