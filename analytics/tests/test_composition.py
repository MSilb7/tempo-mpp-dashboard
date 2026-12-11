"""Synthetic overlapping campaigns through the real decoder, models and audit."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from analytics.acquisition import ROOT, audit_publication, validate_public_acquisition
from analytics.composition import import_campaigns
from analytics.workflow import connect, resume


def fixture(root,days,offset=0):
    code="import {writeCampaignFixture} from './test/memo-campaign-fixtures.mjs';const r=await writeCampaignFixture(process.argv[1],{days:Number(process.argv[2]),offsetDays:Number(process.argv[3])});console.log(r.manifestPath);"
    return Path(subprocess.check_output(['node','--input-type=module','-e',code,str(root),str(days),str(offset)],cwd=ROOT,text=True).strip())


class CompositionTests(unittest.TestCase):
    def test_overlap_rerun_interrupt_and_source_tamper(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);a=fixture(root/'a',2);b=fixture(root/'b',3);home=root/'warehouse'
            from analytics.snapshots import _stage_snapshot
            calls=[]
            def interrupted(*args):
                calls.append(1)
                if len(calls)==2:raise RuntimeError('synthetic interruption')
                return _stage_snapshot(*args)
            with patch('analytics.snapshots._stage_snapshot',side_effect=interrupted),self.assertRaises(RuntimeError):import_campaigns(home,[a,b])
            self.assertFalse((home/'latest.json').exists())
            with self.assertRaises(ValueError):resume(home)
            import_campaigns(home,[a,b,a])
            before=(home/'latest.json').read_bytes();payload=json.loads(before);coverage=payload['acquisition']
            self.assertEqual(coverage['schemaVersion'],2)
            self.assertEqual(coverage['totals']['receiptsVerified'],6)
            self.assertEqual(coverage['totals']['windowsRequested'],5)
            self.assertEqual(sum(d['payment_count'] for d in payload['daily']),6)
            self.assertEqual(len(coverage['campaigns']),2)
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM raw.movements').fetchone()[0],6)
                self.assertEqual(db.execute('SELECT count(*) FROM raw.receipt_evidence').fetchone()[0],6)
                self.assertEqual(audit_publication(home,db),coverage)
            self.assertIsNone(import_campaigns(home,[b,a]));self.assertEqual(before,(home/'latest.json').read_bytes())
            with self.assertRaises(ValueError):import_campaigns(home,[a])
            c=json.loads(json.dumps(coverage));c['campaigns'].append(c['campaigns'][0])
            with self.assertRaises(ValueError):validate_public_acquisition(c)
            stored=next((home/'acquisitions').glob('*/manifests/*.json'));stored.write_text('{}')
            with connect(home) as db,self.assertRaises(ValueError):audit_publication(home,db)
            self.assertEqual(before,(home/'latest.json').read_bytes())
