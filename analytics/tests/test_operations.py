import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from analytics.history_runner import allowed
from analytics.refresh import renew


class OperationsTest(unittest.TestCase):
    def test_history_headroom(self):
        now=datetime(2026,12,15,6,30,tzinfo=timezone.utc)
        hour=dict(endUtc='2026-12-15T06:00:00Z',searchScope='broad',pending=0,
                  quarantined=0,windowsComplete=True)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def put(name,value):
                (root/name).write_text(json.dumps(value))
            put('budget.json',[])
            put('status.json',dict(unavailable=[],hours=[hour],retained=[]))
            self.assertTrue(allowed(root,now))
            self.assertFalse(allowed(root,now.replace(minute=8)))
            self.assertFalse(allowed(root,now.replace(hour=7)))
            clock=int(now.timestamp()*1000)
            put('budget.json',[dict(time=clock,receipts=35000,rpc=0)])
            self.assertFalse(allowed(root,now))
            put('budget.json',[])
            put('pace.json',dict(resumeAt=clock+1))
            self.assertFalse(allowed(root,now))
            put('pace.json',dict(resumeAt=0))
            put('status.json',dict(unavailable=[],hours=[hour],retained=[dict(hour,pending=1)]))
            self.assertFalse(allowed(root,now))
            put('status.json',dict(unavailable=[],hours=[hour],retained=[]))
            put('paused.json',{})
            self.assertFalse(allowed(root,now))

    def test_renew_preserves_changed_mapping(self):
        now=datetime(2026,12,15,6,30,tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'snapshots').mkdir()
            (root/'approved.json').write_text('{"snapshotSha256":"original"}')
            (root/'snapshots/original.json').write_text('{"observedAt":"2026-12-10T00:00:00Z"}')
            with patch('analytics.refresh.approve') as approve, patch('analytics.refresh.refresh') as refresh:
                refresh.return_value=dict(candidateId='new',diff=dict(requiresReview=True))
                self.assertEqual(renew(root,now),'review')
                approve.assert_not_called()
                refresh.return_value['diff']['requiresReview']=False
                self.assertEqual(renew(root,now),'renewed')
                approve.assert_called_once_with(root,'new',expected_current='original')
