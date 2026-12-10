import copy
import json
from pathlib import Path
import tempfile
import subprocess
import unittest
from unittest.mock import patch

from analytics.public_site import ASSETS, build_site, public_aggregates

ROOT = Path(__file__).resolve().parents[2]


class PublicSiteTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((ROOT / 'data/dashboard-demo.json').read_text())

    def test_exact_nonadditive_counts_and_private_label_independence(self):
        data = self.data
        other = copy.deepcopy(data['payments'][0])
        other.update(id='another-payment', date='2026-01-09', amount='9007199254740993')
        data['payments'].append(other)  # Same transaction/payer in a second selected day.
        result = public_aggregates(data)
        cell = result['windows'][0]['cells'][1]
        self.assertEqual(cell['amountAtomic'], '9007199268740993')
        self.assertEqual((cell['movements'], cell['transactions'], cell['payerAddresses']), (5, 4, 2))
        self.assertGreater(sum(r['payerAddresses'] for r in cell['series']['day']), cell['payerAddresses'])
        encoded = json.dumps(result)
        for p in data['payments']:
            for key in ('id', 'transaction', 'payer', 'recipient', 'tool', 'token'):
                self.assertNotIn(p[key], encoded)
        for key in ('allocations', 'credits', 'fundingPolicy', 'payments', 'sourceRef', 'assertionRef'):
            self.assertNotIn('"' + key + '"', encoded)
        altered = copy.deepcopy(data)
        for p in altered['payments']:
            p['role'] = p['tool'] = 'PRIVATE USER ASSOCIATION'
            p['roleEvidence'] = {'basis': 'user-reported', 'sourceRef': 'SECRET SOURCE'}
        altered['credits'] = altered['allocations'] = [{'private': 'SECRET'}]
        second = public_aggregates(altered)
        result.pop('generatedAt'); second.pop('generatedAt')
        self.assertEqual(result, second)

    def test_token_isolation_empty_windows_and_duplicate_rejection(self):
        other = copy.deepcopy(self.data['payments'][0])
        other.update(id='other', token='different-token', amount='77')
        self.data['payments'].append(other)
        result = public_aggregates(self.data)
        cells = result['windows'][0]['cells']
        self.assertEqual([c['amountAtomic'] for c in cells], ['0', '14000000', '77'])
        window = next(w for w in result['windows'] if w['id'] == 'day:2026-01-08')
        self.assertEqual(window['cells'][2]['movements'], 0)
        self.assertEqual(window['cells'][2]['series']['day'], [])
        self.data['payments'].append(other)
        with self.assertRaisesRegex(ValueError, 'Duplicate'):
            public_aggregates(self.data)

    def test_release_allowlist_and_explicit_live_flag(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / 'release'
            with patch('analytics.public_site.load_public_projection', return_value=self.data) as loader:
                build_site('synthetic-home', target)
                loader.assert_called_once_with('synthetic-home', allow_live=False)
                self.assertEqual({p.name for p in target.iterdir()}, set(ASSETS) | {'style.css', 'public-data.json'})
                self.assertEqual((target / 'style.css').read_bytes(), (ROOT / 'overview.css').read_bytes())
                with self.assertRaises(FileExistsError):
                    build_site('synthetic-home', target)
            with patch('analytics.public_site.load_public_projection', return_value=self.data) as loader:
                build_site('authorized-home', Path(directory) / 'live', allow_live=True)
                loader.assert_called_once_with('authorized-home', allow_live=True)


    def test_export_matches_independent_deployment_contract(self):
        # Exercise the actual Python -> JavaScript release boundary with only
        # invented input; the mock stops before any network operation.
        script = """
import {deployStatic} from './deploy/cloudflare-static.mjs';
import {readFileSync} from 'node:fs';
const data = JSON.parse(readFileSync(0, 'utf8'));
const paths = ['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'];
const files = Object.fromEntries(paths.map(path => [path, {base64: Buffer.from(
  path === '/public-data.json' ? JSON.stringify(data) : 'synthetic').toString('base64')} ]));
let validated = false;
try {
  await deployStatic(async () => { validated = true; throw new Error('stop-before-network'); },
    async () => { throw new Error('unexpected-fetch'); }, 'ACCOUNT', 'synthetic-site', {files});
} catch (error) {
  if (!validated || error.message !== 'stop-before-network') throw error;
}
if (!validated) throw new Error('contract was not checked');
"""
        subprocess.run(['node', '--input-type=module', '-e', script], cwd=ROOT,
                       input=json.dumps(public_aggregates(self.data)), text=True,
                       capture_output=True, check=True)
