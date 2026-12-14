"""Unlisted native token and unknown protocol versions across the campaign boundary."""
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from analytics.discovery_review import daily_metadata, record_review

from analytics.acquisition import ALL_NATIVE, ROOT, import_campaign, _manifest
from analytics.usage_history import append_campaign
from analytics.workflow import connect
from analytics.composition import summary_for


def broad_fixture(home):
    script = """
import { campaignFixture } from './test/memo-campaign-fixtures.mjs';
import { runMemoCampaign } from './lib/memo-campaign.mjs';
const f = campaignFixture({days:1,receiptsPerDay:4});
const rows = [...f.receipts.values()];
rows[1].logs[1].topics[3] = '0xef1ed71201'+'44'.repeat(27);
for (const log of rows[2].logs) log.address = '0x20c000000000000000000000ffffffffffffffff';
rows[2].logs[1].topics[3] = '0xef1ed71201'+'77'.repeat(27);
rows[3].logs[1].topics[3] = '0xef1ed71202'+'33'.repeat(27);
const state = await runMemoCampaign({...f.config,tokens:'all-native',fingerprints:'any'},process.argv[1],f.rpc,{newBatch:true,synthetic:true});
console.log(state.latestManifest.file);
"""
    return home / subprocess.check_output(['node','--input-type=module','-e',script,str(home)],cwd=ROOT,text=True).strip()


class BroadTests(unittest.TestCase):
    def test_all_fingerprints_unlisted_token_replay_and_reversible_filter(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            manifest = broad_fixture(root/'campaign')
            _, data, summary = _manifest(manifest)
            self.assertEqual((summary['scope'],summary['tokenCount'],summary['fingerprintCount']), (ALL_NATIVE,2,0))
            self.assertEqual(summary['totals']['receiptsVerified'],3)
            from analytics.public_site import public_aggregates
            sample = json.loads((ROOT/'data/dashboard-demo.json').read_text())
            sample['coverage']['acquisition'] = summary
            with self.assertRaisesRegex(ValueError, 'reviewed public coverage'):
                public_aggregates(sample, catalog={})
            with self.assertRaisesRegex(ValueError, 'separate projection'):
                summary_for([(summary['manifestSha256'],data)],'a'*64)
            with patch('analytics.discovery_review.refresh_sources') as fetch:
                result = record_review(root,data,summary['manifestSha256'])
                self.assertEqual(result['versionLogCounts'], {'2':1})
                self.assertEqual(result['tokensForReview'],2)
                self.assertEqual(result, record_review(root,data,summary['manifestSha256']))
                fetch.assert_not_called()
            db = root/'history.sqlite'
            self.assertEqual(append_campaign(db,manifest)['newFacts'], {'receipt':3,'movement':3})
            self.assertTrue(append_campaign(db,manifest)['replay'])
            home = root/'warehouse'
            import_campaign(home,manifest)
            with connect(home) as warehouse:
                q = 'SELECT count(*), count(usd_micro) FROM tempo.public_payment_facts'
                self.assertEqual(warehouse.execute(q).fetchone(), (3,0))
                self.assertEqual(warehouse.execute('SELECT count(*), sum(amount_atomic), count(usd_micro) FROM tempo.public_payment_facts WHERE token=?', ['4217:0x20c000000000000000000000ffffffffffffffff']).fetchone(), (1,1000002,0))
                self.assertEqual(warehouse.execute(q).fetchone(), (3,0))

    def test_anonymous_metadata_observations_and_failed_attempt_are_cached(self):
        from unittest.mock import MagicMock
        from analytics.tokens import DEFAULT_REGISTRY
        before = DEFAULT_REGISTRY.read_bytes()
        for body, success in [(b'invalid', False), (json.dumps({'tokens':[{
                'chainId':4217, 'address':'0x20c000000000000000000000ffffffffffffffff',
                'symbol':'USDC.e', 'decimals':18}]}).encode(), True)]:
            with TemporaryDirectory() as folder, patch('analytics.tokens.urllib.request.build_opener') as opener:
                response = MagicMock()
                response.__enter__.return_value.read.return_value = body
                opener.return_value.open.return_value = response
                first = daily_metadata(Path(folder))
                self.assertEqual(first['available'],success)
                self.assertEqual(first,daily_metadata(Path(folder)))
                opener.return_value.open.assert_called_once()
                if success:
                    self.assertFalse(first['reviewQueue'][0]['automaticallyApproved'])
                self.assertEqual(before,DEFAULT_REGISTRY.read_bytes())
