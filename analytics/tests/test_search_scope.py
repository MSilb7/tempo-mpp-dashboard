import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory

from analytics.pipeline import Owner, SearchScopeMismatch, check_search, write


class SearchScopeTests(unittest.TestCase):
    def test_broad_backfill_requires_both_selectors(self):
        broad = dict(tokens='all-native', fingerprints='any')
        self.assertEqual(check_search(broad,'broad'),'broad')
        for cfg in (dict(broad,tokens=[]),dict(broad,fingerprints=['example']),dict(tokens=[],fingerprints=[])):
            with self.assertRaises(SearchScopeMismatch):
                check_search(cfg,'broad')

    def test_default_rejects_targeted_before_import_or_dispatch(self):
        with TemporaryDirectory() as root:
            path = Path(root)
            write(path/'config.json',dict(tokens=['token'],fingerprints=['fp'],segments=[]))
            spec = dict(synthetic=False, stores={})
            write(path/'pipeline.json', spec)
            session = Owner(path, spec, None, 'work')
            with patch.object(session,'node') as dispatch, patch.object(session,'import_latest') as load:
                with self.assertRaisesRegex(SearchScopeMismatch,'found targeted'):
                    session.run()
                with self.assertRaisesRegex(SearchScopeMismatch,'found targeted'):
                    session.run_hour(None,{})
                dispatch.assert_not_called()
                load.assert_not_called()
