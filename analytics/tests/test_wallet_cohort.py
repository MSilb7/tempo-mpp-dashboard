import json
import subprocess
import unittest

from analytics.tokens import DEFAULT_REGISTRY
from analytics.wallet_cohort import derive_cohort
from analytics.tests.test_tokens import registry, TOKEN
from analytics.snapshots import ROOT


class CohortTests(unittest.TestCase):
    def sample(self, **options):
        return json.loads(subprocess.check_output(['node', str(ROOT/'analytics/tests/make_cohort.mjs')], input=json.dumps(options), text=True))

    def registry(self):
        r = registry()
        r['tokens'].append(dict(r['tokens'][0], address='0x20c0'+'0'*35+'2', symbol='CREDIT', assetType='credit'))
        return r

    def test_redemption_address_is_separate_from_customer(self):
        s = self.sample()
        r = derive_cohort([s, s], self.registry(), '0x'+'ab'*10)
        self.assertEqual(r['candidates'][0]['address'], '0x'+'1'*40)
        self.assertEqual(r['settlementParticipants'][0]['address'], '0x'+'3'*40)
        self.assertFalse(r['candidates'][0]['membershipConfirmed'])
        self.assertEqual(len(r['candidates'][0]['transferIds']), 3)

    def test_ambiguous_legs_not_promoted_and_direct_is_candidate_only(self):
        registry = self.registry(); registry['tokens'][1]['scopes'] = ['wallet-funding']
        r = derive_cohort([self.sample(ambiguous=True)], registry, '0x'+'ab'*10)
        self.assertEqual(r['candidates'], [])
        self.assertEqual(len(r['unresolved']), 1)
        r = derive_cohort([self.sample(direct=True)], registry, '0x'+'ab'*10)
        self.assertEqual(r['candidates'][0]['relationship'], 'direct_payer_candidate')
        registry['tokens'][0]['status'] = 'excluded'
        self.assertEqual(derive_cohort([self.sample()], registry, '0x'+'ab'*10)['candidates'], [])
