import copy
import unittest

from analytics.mint_patterns import memo_features, profile
from analytics.tests.test_snapshots import snapshot


class MintPatternTests(unittest.TestCase):
    def test_layout_is_not_a_purchase_classifier(self):
        memo = '0x' + '00' * 20 + '00000064' + '12' * 8
        self.assertEqual(memo_features(memo, 103)['timestampDeltaSeconds'], 3)
        self.assertEqual(memo_features(memo, 103)['shape'], 'left-padded-12-byte')
        self.assertEqual(memo_features(None, 100)['shape'], 'absent')
        self.assertEqual(memo_features('0x' + '00' * 32, 100)['shape'], 'zero')
        self.assertEqual(memo_features('0x' + 'ab' * 32, 100)['shape'], 'opaque-bytes32')
        with self.assertRaises(ValueError):
            memo_features('0x12', 100)

    def test_shared_sender_and_memo_shape_can_have_conflicting_purposes(self):
        s = snapshot(ids=[1, 2], universe=[{'id': 1, 'day': 1, 'movement': 'mint', 'memo': 'other'},
                                         {'id': 2, 'day': 2, 'movement': 'mint', 'memo': 'other'}])
        # Receipt origin is metadata in the synthetic RPC evidence, independent of the zero mint sender.
        for r in s['rawEvidence']['receipts']:
            r['from'] = '0x' + '3' * 40
            r['to'] = s['transfers'][0]['token']
        anchors = [{'transferId': t['id'], 'purpose': purpose, 'basis': 'operator-reported', 'source': 'synthetic independent records'}
                   for t, purpose in zip(s['transfers'], ['free_credit', 'refund'])]
        out = profile([s, s], anchors)
        self.assertEqual(len(out['mints']), 2)
        self.assertEqual(out['groups'][0]['amountAtomic'], '300')
        self.assertTrue(out['groups'][0]['purposeCollision'])
        self.assertFalse(out['groups'][0]['approvedClassifier'])
        self.assertTrue(all(t['inferredPurpose'] == 'unknown' for t in out['mints']))
        self.assertEqual(out['walletCandidates'][0]['mercatorMembership'], 'unconfirmed')
        self.assertEqual(len(out['observations']), 1)

    def test_membership_needs_more_than_mints_and_missing_origin_is_unknown(self):
        s = snapshot(ids=[1, 2], universe=[{'id': 1, 'day': 1, 'movement': 'mint'}, {'id': 2, 'day': 2}])
        out = profile([s], realm={'fingerprint': '0x' + 'ab' * 10, 'source': 'synthetic realm mapping'})
        self.assertIsNone(out['mints'][0]['transactionSender'])
        relationships = [c['relationships'] for c in out['walletCandidates']]
        self.assertTrue(any('mint_recipient_only' in r for r in relationships))
        self.assertTrue(any('mpp_payer_candidate' in r for r in relationships))
        self.assertTrue(all(c['mercatorMembership'] == 'unconfirmed' for c in out['walletCandidates']))
        with self.assertRaises(ValueError):
            profile([s], realm={'fingerprint': '0x' + 'ab' * 10})
        with self.assertRaises(ValueError):
            profile([s], anchors=[{'transferId': s['transfers'][1]['id'], 'purpose': 'paid_top_up', 'basis': 'user-reported', 'source': 'synthetic'}])
        bad = copy.deepcopy(s); bad['transfers'][0]['memo'] = None
        with self.assertRaises(ValueError):
            profile([bad])
        with self.assertRaises(ValueError):
            profile([s, snapshot(ids=[1], synthetic=False)])
