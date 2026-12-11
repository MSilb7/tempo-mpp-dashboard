"""Test the history index using verified, invented campaign evidence."""
from contextlib import closing
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from analytics.tests.test_composition import fixture
from analytics.usage_history import append_campaign


class UsageHistoryTests(unittest.TestCase):
    def test_overlapping_campaigns_preserve_facts_and_source_coverage(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            database = root/'history.sqlite'
            first = fixture(root/'first', 2)
            second = fixture(root/'second', 3)
            self.assertEqual(append_campaign(database, first)['newFacts'], {'receipt': 4, 'movement': 4})
            self.assertEqual(append_campaign(database, second)['newFacts'], {'receipt': 2, 'movement': 2})
            self.assertTrue(append_campaign(database, first)['replay'])
            with closing(sqlite3.connect(database)) as connection:
                self.assertEqual(connection.execute('SELECT count(*) FROM facts').fetchone(), (12,))
                self.assertEqual(connection.execute('SELECT count(*) FROM fact_sources').fetchone(), (20,))
                coverage = [json.loads(row[0]) for row in connection.execute('SELECT coverage FROM manifests')]
                self.assertEqual(sorted(len(row['requestedDays']) for row in coverage), [2, 3])

    def test_history_spans_more_than_31_requested_days(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            database = root/'history.sqlite'
            for offset in range(0, 35, 7):
                append_campaign(database, fixture(root/str(offset), 7, offset))
            with closing(sqlite3.connect(database)) as connection:
                self.assertEqual(connection.execute("SELECT count(*) FROM facts WHERE kind='movement'").fetchone(), (70,))
                days = {
                    day['date']
                    for row in connection.execute('SELECT coverage FROM manifests')
                    for day in json.loads(row[0])['requestedDays']
                }
                self.assertEqual(len(days), 35)
