from datetime import datetime
import unittest

from analytics.daily_plan import LANES
from analytics.hourly_plan import plan_hour


class HourlyPlanTests(unittest.TestCase):
    def test_previous_hour_and_stable_retry_identity(self):
        limits = {lane: dict(rpc=5, logs=1, receipts=2) for lane in LANES}

        def make(stamp):
            return plan_hour(datetime.fromisoformat(stamp), 'a' * 64, limits)

        original = make('2026-12-11T00:01:00Z')
        self.assertEqual(original['startUtc'], '2026-12-10T23:00:00+00:00')
        self.assertEqual(original['endUtcExclusive'], '2026-12-11T00:00:00+00:00')
        self.assertEqual(original, make('2026-12-10T19:59:00-05:00'))
        self.assertFalse(original['executionAllowed'])
        self.assertTrue(original['requiresFinalityCheck'])
        self.assertNotEqual(original['runId'], make('2026-12-11T01:00:00Z')['runId'])
        limits['fresh']['rpc'] += 1
        changed = make('2026-12-11T00:01:00Z')
        self.assertEqual(changed['runId'], original['runId'])
        self.assertNotEqual(changed['planSha256'], original['planSha256'])

    def test_finalized_half_open_bounds_and_reservation_limit(self):
        from analytics.hourly_plan import finalized_blocks

        stamp = datetime.fromisoformat('2026-12-11T02:01:00Z')
        limits = {lane: dict(rpc=20, logs=0, receipts=0) for lane in LANES}
        planned = plan_hour(stamp, 'a' * 64, limits)
        base = int(datetime.fromisoformat('2026-12-11T00:00:00Z').timestamp())
        events = []

        def read(height):
            self.assertEqual(events[-1], 'reserve')
            events.append('read')
            if height == 'finalized':
                height = 30
            return dict(height=height, timestamp=base + height * 600, hash=f'block-{height}')

        def reserve():
            events.append('reserve')

        bounds = finalized_blocks(planned, read, reserve=reserve)
        self.assertEqual((bounds['fromBlock'], bounds['toBlock']), (6, 11))
        self.assertEqual(bounds['endBoundaryHash'], 'block-12')
        self.assertEqual(bounds['rpcAttempts'], events.count('read'))
        events.clear()
        planned['caps']['fresh']['rpc'] = 2
        with self.assertRaisesRegex(ValueError, 'exhausted'):
            finalized_blocks(planned, read, reserve=reserve)
        self.assertEqual(events, ['reserve', 'read'] * 2)

    def test_restart_keeps_ambiguous_request_charged(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory

        from analytics.hourly_plan import register_and_resolve
        from analytics.hourly_budget import reserve_request

        caps = {lane: dict(rpc=1, logs=0, receipts=0) for lane in LANES}
        plan = plan_hour(datetime.fromisoformat('2026-12-11T02:01:00Z'), 'a' * 64, caps)
        calls = []

        def interrupted(height):
            calls.append(height)
            raise TimeoutError('synthetic ambiguous dispatch')

        with TemporaryDirectory() as directory:
            path = Path(directory)/'authority.sqlite'
            with self.assertRaises(TimeoutError):
                register_and_resolve(path, plan, interrupted)
            with self.assertRaisesRegex(ValueError, 'cap exhausted'):
                register_and_resolve(path, plan, interrupted)
            self.assertEqual(calls, ['finalized'])
            with self.assertRaisesRegex(ValueError, 'cap exhausted'):
                reserve_request(path, plan['runId'], 'reconcile', 'eth_getLogs')
            self.assertEqual(
                reserve_request(path, plan['runId'], 'reconcile', 'eth_getBlockByNumber')['rpc'], 1,
            )
