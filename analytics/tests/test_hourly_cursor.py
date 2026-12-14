from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from analytics.hourly_cursor import advance


class CursorTests(unittest.TestCase):
    def test_two_hours_with_interrupted_retry(self):
        start = datetime.fromisoformat('2026-12-14T01:00:00Z')
        second = start + timedelta(hours=1)
        now = second + timedelta(hours=1)
        tried = []
        indexed = set()

        def process(hour, end):
            tried.append(hour)
            indexed.add(hour)
            if tried == [start, second]:
                raise TimeoutError('Interrupted after durable indexing')
            return {'receiptsVerified': 1, 'receiptsPending': int(hour == start)}

        with TemporaryDirectory() as directory:
            path = Path(directory)/'cursor.sqlite'
            self.assertEqual(advance(path, start, now, process)['receiptsPending'], 1)
            with self.assertRaises(TimeoutError):
                advance(path, start, now, process)
            self.assertEqual(advance(path, start, now, process)['receiptsPending'], 0)
            self.assertIsNone(advance(path, start, now, process))
            self.assertEqual(tried, [start, second, second])
            self.assertEqual(indexed, {start, second})
            with closing(sqlite3.connect(path)) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM completed_hours').fetchone(), (2,))
