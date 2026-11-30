import copy
import unittest
from datetime import datetime, timezone

from analytics.funding import build_report
from analytics.mint_classification import classify_mint, evaluate_rule
from analytics.tests.test_funding import config, label
from analytics.tests.test_snapshots import snapshot
from analytics.tests.test_tokens import TOKEN, registry

SENDER = '0x' + '3' * 40
STAMP = int(datetime(2026, 1, 1, tzinfo=timezone.utc).timestamp())
MEMO = '0x' + '0' * 40 + format(STAMP - 1, '08x') + '12' * 8


def rule():
    return {'schemaVersion': 1, 'id': 'synthetic-rule', 'version': 1, 'status': 'provisional',
            'chainId': '4217', 'token': TOKEN, 'transactionSender': SENDER, 'confidence': 'low',
            'validFrom': '2026-01-01T00:00:00Z', 'validTo': '2026-01-02T00:00:00Z',
            'recordedAt': '2026-01-03T00:00:00Z', 'maxTimestampLagSeconds': 60, 'source': 'synthetic source', 'limitations': ['uncalibrated']}


def sample(**kwargs):
    return snapshot(ids=[1], universe=[{'id': 1, 'day': 1, 'movement': 'mint', 'rawMemo': MEMO, 'txSender': SENDER, **kwargs}])


class ClassificationTests(unittest.TestCase):
    def test_match_is_low_confidence_inference_not_confirmation(self):
        s = sample(); p = classify_mint(s['transfers'][0], s['rawEvidence']['receipts'][0], rule())
        self.assertEqual(p['purpose'], 'paid_top_up')
        self.assertEqual(p['confidence'], 'low')
        self.assertFalse(p['confirmedPaid'])
        self.assertEqual(p['memoTimestampLagSeconds'], 1)

    def test_negative_controls_and_expired_or_disabled_rule_abstain(self):
        for kwargs in [{'movement': 'transfer'}, {'txSender': '0x'+'4'*40}, {'txType': '0x76'},
                       {'rawMemo': '0x'+'ab'*32}, {'rawMemo': '0x'+'0'*40+format(STAMP+1,'08x')+'12'*8},
                       {'rawMemo': '0x'+'0'*40+format(STAMP-61,'08x')+'12'*8}, {'amount': 0}, {'day': 2}]:
            s=sample(**kwargs)
            self.assertEqual(classify_mint(s['transfers'][0], s['rawEvidence']['receipts'][0], rule())['purpose'], 'unknown')
        s=sample(); r=rule(); r['status']='disabled'
        self.assertEqual(classify_mint(s['transfers'][0], s['rawEvidence']['receipts'][0], r)['purpose'],'unknown')
        r['confidence']='high'
        with self.assertRaises(ValueError): classify_mint(s['transfers'][0],s['rawEvidence']['receipts'][0],r)

    def test_known_counterexample_blocks_validation_gate(self):
        s=sample(); anchors=[{'transferId':s['transfers'][0]['id'],'purpose':'refund','basis':'operator-reported','source':'synthetic independent refund'}]
        result=evaluate_rule([s],anchors,rule())
        self.assertEqual(result['labeledCounts']['falsePositive'],1)
        self.assertFalse(result['safeForProvisionalUse'])
        self.assertFalse(evaluate_rule([s],[],rule())['safeForProvisionalUse'])

    def test_explicit_label_wins_and_inference_has_separate_confidence_group(self):
        s=sample(); cfg=config();r=rule()
        out=build_report([s],cfg,registry(),r)
        self.assertEqual(out['daily'][0]['purpose'],'paid_top_up')
        self.assertEqual(out['daily'][0]['purposeConfidence'],'low')
        self.assertEqual(out['daily'][0]['labelEvidenceLevels'][0],'model-inferred')
        self.assertEqual(out['rows'][0]['classification']['paymentMethod'],'unknown')
        self.assertFalse(out['rows'][0]['mintInference']['confirmedPaid'])
        # Generated labels satisfy the reusable assertion schema when persisted.
        from analytics.funding import assertions
        persisted = config(); persisted['labels'] = [out['rows'][0]['labelAssertions']['purpose']]
        assertions(persisted)
        cfg['labels']=[label(s,'purpose','refund')]
        out=build_report([s],cfg,registry(),r)
        self.assertEqual(out['daily'][0]['purpose'],'refund')
        self.assertTrue(out['rows'][0]['mintInference']['conflictsWithExplicitPurpose'])
        self.assertEqual(out['daily'][0]['purposeConfidence'],'reported')
        excluded=registry();excluded['tokens'][0]['status']='excluded'
        self.assertEqual(build_report([s],config(),excluded,r)['daily'],[])
