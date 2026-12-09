"""Recovery tests use invented, disposable data only; never network or live homes."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

from analytics.recovery import backup, restore, verify
from analytics.workflow import connect, enqueue, ingest_label, init_demo, publish, resume
from analytics.tests.test_labels import LABEL
from analytics.tests.test_acquisition import campaign
from analytics.acquisition import import_campaign


class RecoveryTest(unittest.TestCase):
    def test_pending_label_and_sqlmesh_state_restore_then_restate(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve(); home=root/'source'; bundle=root/'bundle'; target=root/'restored'
            init_demo(home)
            published=(home/'latest.json').read_bytes()
            enqueue(home,LABEL)
            with connect(home) as db:
                facts=db.execute('SELECT * FROM raw.transfers ORDER BY transfer_id').fetchall()
                intervals=db.execute('SELECT * FROM sqlmesh._intervals ORDER BY id').fetchall()
            # Explicitly excluded rebuildable cache and stale publication temp.
            (home/'cache').mkdir(exist_ok=True)
            (home/'cache'/'discard').write_text('rebuildable')
            (home/'latest.json.tmp').write_text('interrupted write')
            record=backup(home,bundle)
            restore(bundle,target,record['manifestSha256'])
            self.assertEqual((target/'latest.json').read_bytes(),published)
            self.assertFalse((target/'cache').exists())
            self.assertFalse((target/'latest.json.tmp').exists())
            self.assertEqual(json.loads((target/'backend.json').read_text())['database'],str(target/'warehouse.duckdb'))
            with connect(target) as db:
                self.assertEqual(db.execute('SELECT * FROM raw.transfers ORDER BY transfer_id').fetchall(),facts)
                self.assertEqual(db.execute('SELECT * FROM sqlmesh._intervals ORDER BY id').fetchall(),intervals)
                self.assertEqual(db.execute('SELECT status FROM raw.label_changes').fetchone()[0],'pending')
            resume(target)
            result=json.loads((target/'latest.json').read_text())
            self.assertEqual([r['amount_atomic'] for r in result['daily'] if r['category']=='web_search'],['200','300'])
            ingest_label(target,{**LABEL,'assertion_id':'synthetic-new-restored-label','category':'enrichment','valid_from':'2026-01-04','valid_to':None})
            result=json.loads((target/'latest.json').read_text())
            self.assertEqual([r['amount_atomic'] for r in result['daily'] if r['category']=='enrichment'],['500'])
            self.assertEqual((target/'publications'/(publish(target)+'.json')).read_bytes(),(target/'latest.json').read_bytes())
            self.assertIsNone(resume(target))
            self.assertEqual((home/'latest.json').read_bytes(),published)
            with connect(home) as db:self.assertEqual(db.execute('SELECT status FROM raw.label_changes').fetchone()[0],'pending')
            self.assertEqual(verify(bundle,record['manifestSha256'])['files'],record['files'])

    def test_campaign_dependencies_restore_and_exact_repeat(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve();source=root/'campaign';home=root/'home';target=root/'restored'
            manifest,_=campaign(source)
            import_campaign(home,manifest)
            previous=(home/'latest.json').read_bytes()
            saved=backup(home,root/'bundle')
            restore(root/'bundle',target,saved['manifestSha256'])
            publish(target)
            self.assertEqual((target/'latest.json').read_bytes(),previous)
            with connect(target) as db: identifier=db.execute('SELECT manifest_id FROM raw.acquisition_current').fetchone()[0]
            restored_manifest=target/'acquisitions'/identifier/'manifests'/(identifier+'.json')
            import_campaign(target,restored_manifest)
            self.assertEqual((target/'latest.json').read_bytes(),previous)
            self.assertEqual((home/'latest.json').read_bytes(),previous)
            required=next((home/'snapshots').glob('*.json'))
            required.rename(root/'removed-required.json')
            with self.assertRaisesRegex(ValueError,'required snapshot'):backup(home,root/'incomplete-dependencies')
            self.assertFalse((root/'incomplete-dependencies').exists())

    def test_allowlist_symlink_remote_and_size_guards(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve();home=root/'home';init_demo(home)
            with patch.dict('os.environ',{'TEMPO_BACKEND':'motherduck'}), patch('analytics.recovery.locked') as lock:
                with self.assertRaisesRegex(ValueError,'local DuckDB'):backup(home,root/'remote')
                lock.assert_not_called()
            with self.assertRaisesRegex(ValueError,'disjoint'):backup(home,home/'bundle')
            (home/'.env').write_text('synthetic secret sentinel')
            with self.assertRaisesRegex(ValueError,'allowlist'):backup(home,root/'secret')
            self.assertFalse((root/'secret').exists())
            (home/'.env').unlink()
            (home/'linked').symlink_to(home/'latest.json')
            with self.assertRaisesRegex(ValueError,'Symlink'):backup(home,root/'linked-bundle')
            (home/'linked').unlink()
            with self.assertRaisesRegex(ValueError,'budget'):backup(home,root/'small',max_bytes=10)
            self.assertFalse((root/'small').exists())
            self.assertFalse(list(root.glob('.recovery-stage-*')))

    def test_tamper_traversal_extra_files_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve();home=root/'home';init_demo(home)
            record=backup(home,root/'bundle')
            with self.assertRaisesRegex(ValueError,'already exists'):backup(home,root/'bundle')
            with self.assertRaisesRegex(ValueError,'already exists'):restore(root/'bundle',home,record['manifestSha256'])
            with self.assertRaisesRegex(ValueError,'digest mismatch'):restore(root/'bundle',root/'wrong','0'*64)
            altered=root/'altered';shutil.copytree(root/'bundle',altered)
            (altered/'data'/'latest.json').write_text('{}')
            with self.assertRaisesRegex(ValueError,'altered|digest'):restore(altered,root/'bad',record['manifestSha256'])
            self.assertFalse((root/'bad').exists())
            path=root/'bundle'/'manifest.json';original=path.read_bytes();manifest=json.loads(original)
            manifest['producer']['duckdb']='0.0.0'
            path.write_text(json.dumps(manifest))
            with patch('analytics.recovery.duckdb.connect') as opened:
                with self.assertRaisesRegex(ValueError,'producer versions'):verify(root/'bundle',hashlib.sha256(path.read_bytes()).hexdigest())
                opened.assert_not_called()
            manifest=json.loads(original)
            manifest['files'][0]['path']='../escape'
            path.write_text(json.dumps(manifest))
            with self.assertRaisesRegex(ValueError,'path'):verify(root/'bundle',hashlib.sha256(path.read_bytes()).hexdigest())
            path.write_bytes(original)
            (root/'bundle'/'unexpected').write_text('synthetic')
            with self.assertRaisesRegex(ValueError,'Unexpected'):verify(root/'bundle',record['manifestSha256'])
            (root/'bundle'/'unexpected').unlink()
            data=root/'bundle'/'data';data.rename(root/'moved-data');data.symlink_to(root/'moved-data',target_is_directory=True)
            with self.assertRaisesRegex(ValueError,'Symlink'):verify(root/'bundle',record['manifestSha256'])

    def test_directory_entries_sync_before_atomic_exposure(self):
        from analytics.recovery import _sync_directory
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve();home=root/'home';init_demo(home)
            events=[];rename=os.rename
            def sync(path):
                events.append(('sync',Path(path)))
                _sync_directory(path)
            def move(source,target):
                events.append(('rename',Path(source)))
                return rename(source,target)
            with patch('analytics.recovery._sync_directory',side_effect=sync), patch('analytics.recovery.os.rename',side_effect=move):
                backup(home,root/'bundle')
            boundary=next(i for i,event in enumerate(events) if event[0]=='rename')
            stage=events[boundary][1]
            before=[path for kind,path in events[:boundary] if kind=='sync']
            self.assertIn(stage/'data'/'publications',before)
            self.assertLess(before.index(stage/'data'/'publications'),before.index(stage/'data'))
            self.assertLess(before.index(stage/'data'),before.index(stage))
            self.assertEqual(events[boundary+1],('sync',root))
            with patch('analytics.recovery._sync_directory',side_effect=OSError('synthetic directory sync failure')):
                with self.assertRaisesRegex(OSError,'directory sync'):backup(home,root/'incomplete-sync')
            self.assertFalse((root/'incomplete-sync').exists())
            self.assertFalse(list(root.glob('.recovery-stage-*')))

    def test_interrupted_copy_never_exposes_partial_backup_or_restore(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve();home=root/'home';init_demo(home)
            previous=(home/'latest.json').read_bytes()
            with patch('analytics.recovery._copy_file',side_effect=OSError('synthetic copy failure')):
                with self.assertRaisesRegex(OSError,'synthetic'):backup(home,root/'incomplete')
            self.assertFalse((root/'incomplete').exists())
            self.assertEqual((home/'latest.json').read_bytes(),previous)
            saved=backup(home,root/'bundle')
            with patch('analytics.recovery._copy_file',side_effect=OSError('synthetic copy failure')):
                with self.assertRaisesRegex(OSError,'synthetic'):restore(root/'bundle',root/'target',saved['manifestSha256'])
            self.assertFalse((root/'target').exists())
            self.assertFalse(list(root.glob('.recovery-stage-*')))
            restore(root/'bundle',root/'target',saved['manifestSha256'])
            self.assertEqual((root/'target'/'latest.json').read_bytes(),previous)


if __name__=='__main__':unittest.main()
