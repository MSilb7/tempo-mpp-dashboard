from datetime import datetime
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from analytics.daily_plan import plan, register_local

class DailyPlanTests(unittest.TestCase):
    def setUp(self):
        self.caps={lane:dict(rpc=30,logs=2,receipts=4) for lane in ('fresh','reconcile','backlog')}
    def make(self,when='2026-01-01T01:00:00+00:00',pending=(),**kw):
        return plan(datetime.fromisoformat(when),'a'*64,self.caps,pending,**kw)
    def test_utc_year_boundary_and_oldest_backlog(self):
        p=self.make(pending=['2025-12-29','2025-12-20','2025-12-21','2025-12-20'])
        self.assertEqual(p['targetDay'],'2025-12-31')
        self.assertEqual(p['lanes']['reconcile']['days'],['2025-12-30','2025-12-29'])
        self.assertEqual(p['lanes']['backlog']['days'],['2025-12-20'])
        self.assertEqual(p['deferredBacklogDays'],1)
        self.assertEqual(p['totalCaps'],dict(rpc=90,logs=6,receipts=12))
        self.assertFalse(p['executionAllowed'])
    def test_timezone_and_retry_identity(self):
        p=self.make();q=self.make('2025-12-31T20:00:00-05:00')
        self.assertEqual(p,q)
        self.assertEqual(p,self.make('2026-01-01T23:59:59+00:00'))
        self.caps['fresh']['rpc']=31
        q=self.make();self.assertEqual(p['runId'],q['runId']);self.assertNotEqual(p['planSha256'],q['planSha256'])
    def test_future_and_unbounded_inputs_rejected(self):
        for options in [dict(pending=['2026-01-01']),dict(reconciliation_days=8),dict(backlog_days=-1),dict(when='2026-01-01T00:00:00')]:
            with self.assertRaises(ValueError):self.make(**options)
        self.caps['fresh']['rpc']=True
        with self.assertRaises(ValueError):self.make()
    def test_leap_day_and_no_duplicate_lanes(self):
        p=self.make('2024-03-01T04:17:00Z',['2024-02-29','2024-02-28','2024-02-27'])
        self.assertEqual(p['targetDay'],'2024-02-29')
        self.assertEqual(p['lanes']['backlog']['days'],[])
        self.assertEqual(p['pendingBacklogDays'],0)

    def test_registered_plan_survives_reopen_and_rejects_changed_retry(self):
        with TemporaryDirectory() as directory:
            database = Path(directory) / 'daily.sqlite'
            original = self.make()
            register_local(database, original)
            register_local(database, self.make('2026-01-01T23:59:59Z'))
            self.caps['fresh']['rpc'] += 1
            with self.assertRaisesRegex(ValueError, 'already registered'):
                register_local(database, self.make())
            register_local(database, original)
            register_local(database, self.make('2026-01-02T04:17:00Z'))
