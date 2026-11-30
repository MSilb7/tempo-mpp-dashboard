import copy
import unittest
import tempfile
import urllib.error
from pathlib import Path
from unittest.mock import patch, Mock

from analytics.funding import build_report
from analytics.tokens import approved_tokens, compare_tokenlist, refresh_sources
from analytics.tests.test_funding import config
from analytics.tests.test_snapshots import snapshot

TOKEN = '0x20c0' + '0' * 35 + '1'


def registry():
    return {'schemaVersion': 1, 'reviewedAt': '2026-11-30', 'tokens': [
        {'chainId': '4217', 'address': TOKEN, 'symbol': 'USDC.e', 'decimals': 6,
         'status': 'approved', 'assetType': 'stablecoin', 'scopes': ['wallet-funding', 'mercator-payment'],
         'reviewedAt': '2026-11-30', 'sources': ['synthetic official record']}]}


class TokenTests(unittest.TestCase):
    def test_symbol_spoof_is_not_admitted_and_new_metadata_requires_review(self):
        r = registry(); t = r['tokens'][0]
        fake = dict(t, address='0x20c0' + 'f' * 36)
        upstream = {'tokens': [dict(t, chainId=4217), dict(fake, chainId=4217)]}
        result = compare_tokenlist(r, upstream)
        self.assertEqual(len(result['reviewQueue']), 1)
        self.assertFalse(result['reviewQueue'][0]['automaticallyApproved'])
        self.assertNotIn(('4217', fake['address']), approved_tokens(r))
        upstream['tokens'][0]['decimals'] = 18
        self.assertEqual(compare_tokenlist(r, upstream)['reviewQueue'][0]['reason'], 'metadata_changed')
        self.assertEqual(compare_tokenlist(r, {'tokens': []})['missingUpstream'], [['4217', TOKEN]])

    def test_funding_excludes_unknown_and_exposes_missing_coverage(self):
        r = registry()
        other = '0x20c0' + 'f' * 36
        s = snapshot(ids=[1, 2], universe=[{'id': 1, 'day': 1}, {'id': 2, 'day': 2, 'token': other}])
        report = build_report([s], config(), r)
        self.assertEqual(sum(int(g['amountAtomic']) for g in report['daily']), 100)
        self.assertEqual(report['excludedWalletTokenMovements'][0]['movementCount'], 1)
        self.assertEqual(report['daily'][0]['tokenMetadata']['symbol'], 'USDC.e')
        self.assertFalse(report['tokenCoverage'][0]['historyComplete'])
        r['tokens'].append(dict(r['tokens'][0], address='0x20c0'+'e'*36, symbol='OTHER'))
        report = build_report([s], config(), r)
        self.assertFalse(next(t for t in report['tokenCoverage'] if t['symbol']=='OTHER')['includedInSnapshotSelections'])
        r['tokens'][0]['status'] = 'excluded'
        self.assertEqual(build_report([s], config(), r)['daily'], [])

    def test_identity_is_chain_scoped_and_duplicates_rejected(self):
        r = registry(); r['tokens'].append(copy.deepcopy(r['tokens'][0]))
        with self.assertRaises(ValueError):
            approved_tokens(r)
        r['tokens'][1]['chainId'] = '42431'
        self.assertEqual(len(approved_tokens(r)), 2)

    def test_unavailable_refresh_never_claims_no_changes(self):
        opener = Mock()
        opener.open.side_effect = urllib.error.HTTPError('https://synthetic.example', 403, 'Forbidden', {}, None)
        with tempfile.TemporaryDirectory() as folder, patch('analytics.tokens.urllib.request.build_opener', return_value=opener):
            r = refresh_sources(registry(), Path(folder))
        self.assertFalse(r['refreshComplete'])
        self.assertEqual(len(r['sourceErrors']), 2)
        self.assertTrue(r['supportDocument']['reviewRequired'])
        self.assertIsNone(r['missingUpstream'])

    def test_bundled_defaults_are_available_in_portable_runner(self):
        import json
        from analytics.tokens import DEFAULT_REGISTRY
        from analytics.mint_classification import DEFAULT_RULE, validate_rule
        self.assertTrue(approved_tokens(json.loads(DEFAULT_REGISTRY.read_text())))
        validate_rule(json.loads(DEFAULT_RULE.read_text()))
