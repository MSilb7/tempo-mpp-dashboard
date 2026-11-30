import copy
import unittest

from analytics.funding import build_report
from analytics.tests.test_snapshots import snapshot


ADDRESS = '0x' + '2' * 40


def config(address=ADDRESS):
    return {'schemaVersion': 1, 'wallets': [{'id': 'wallet-1', 'chainId': '4217',
        'address': address, 'validFrom': '2026-01-01', 'validTo': None,
        'recordedAt': '2026-02-01T00:00:00Z', 'evidenceLevel': 'operator-reported',
        'source': 'synthetic wallet register'}], 'labels': []}


def label(s, field, value, suffix=''):
    return {'id': field + suffix, 'transferId': s['transfers'][0]['id'], 'field': field,
            'value': value, 'evidenceLevel': 'operator-reported',
            'recordedAt': '2026-02-01T00:00:00Z', 'source': 'synthetic receipt assertion'}


class FundingTests(unittest.TestCase):
    def test_mint_unknown_paid_free_and_refund_reclassification(self):
        s = snapshot(ids=[1], universe=[{'id': 1, 'day': 1, 'movement': 'mint', 'memo': 'other', 'amount': '9007199254740993'}])
        c = config()
        unknown = build_report([s, s], c)
        self.assertEqual(unknown['daily'][0]['amountAtomic'], '9007199254740993')
        self.assertEqual(unknown['daily'][0]['movementCount'], 1)
        self.assertEqual(unknown['daily'][0]['purpose'], 'unknown')
        self.assertEqual(len(unknown['observations']), 1)
        for purpose in ('paid_top_up', 'free_credit', 'refund'):
            c['labels'] = [label(s, 'purpose', purpose)]
            result = build_report([s], c)
            self.assertEqual(result['daily'][0]['purpose'], purpose)
            self.assertEqual(result['daily'][0]['amountAtomic'], '9007199254740993')
            self.assertNotEqual(result['assertionDigest'], unknown['assertionDigest'])
        c['labels'] = [label(s, 'purpose', 'paid_top_up'), label(s, 'paymentMethod', 'Apple Pay'), label(s, 'counterparty', 'synthetic provider')]
        self.assertEqual(build_report([s], c)['daily'][0]['paymentMethod'], 'Apple Pay')

    def test_internal_outbound_and_exclusive_membership(self):
        s = snapshot(ids=[1], universe=[{'id': 1, 'day': 1, 'memo': 'absent'}])
        c = config('0x' + '1' * 40)
        self.assertEqual(build_report([s], c)['daily'][0]['direction'], 'outbound')
        self.assertEqual(build_report([s], c)['daily'][0]['purpose'], 'unknown')
        c['labels'] = [label(s, 'purpose', 'withdrawal')]
        self.assertEqual(build_report([s], c)['daily'][0]['purpose'], 'withdrawal')
        c['labels'] = []
        c['wallets'] += [dict(config()['wallets'][0], id='wallet-2')]
        result = build_report([s], c)
        self.assertEqual(result['daily'][0]['direction'], 'internal')
        self.assertEqual(result['daily'][0]['movementCount'], 1)
        self.assertEqual(result['daily'][0]['walletCount'], 2)
        c = config()
        c['wallets'][0]['validFrom'] = '2025-01-01'
        c['wallets'][0]['validTo'] = '2026-01-01'
        self.assertEqual(build_report([s], c)['rows'], [])

    def test_conflicts_tampering_and_evidence_constraints(self):
        s = snapshot(ids=[1])
        bad = copy.deepcopy(s)
        bad['transfers'][0]['amountAtomic'] = '999'
        with self.assertRaises(ValueError):
            build_report([bad], config())
        for labels in ([label(s, 'purpose', 'withdrawal')],
                       [label(s, 'paymentMethod', 'Apple Pay')],
                       [label(s, 'purpose', 'paid_top_up'), label(s, 'purpose', 'free_credit', '2')],
                       [dict(label(s, 'purpose', 'paid_top_up'), evidenceLevel='chain-verified')]):
            c = config(); c['labels'] = labels
            with self.assertRaises(ValueError):
                build_report([s], c)
        c = config(); c['wallets'] += [dict(c['wallets'][0], id='overlap')]
        with self.assertRaises(ValueError):
            build_report([s], c)
        with self.assertRaises(ValueError):
            build_report([s, snapshot(ids=[1], synthetic=False)], config())
        with self.assertRaises(ValueError):
            build_report([s, snapshot(ids=[1], reorg=True)], config())

    def test_overlap_and_evidence_segmentation(self):
        a = snapshot(ids=[1, 2]); b = snapshot(ids=[2, 3])
        c = config()
        result = build_report([a, b], c)
        self.assertEqual(sum(int(g['amountAtomic']) for g in result['daily']), 600)
        self.assertEqual(len(result['rows']), 3)
        self.assertFalse(result['coverage']['walletPopulationComplete'])
        c['labels'] = [dict(label(a, 'purpose', 'paid_top_up'), evidenceLevel='model-inferred')]
        result = build_report([a], c)
        self.assertEqual(result['daily'][0]['labelEvidenceLevels'][0], 'model-inferred')

    def test_user_report_is_distinct_from_operator_report(self):
        s = snapshot(ids=[1], universe=[{'id':1,'day':1,'movement':'mint'}])
        cfg = config()
        a = label(s, 'purpose', 'paid_top_up'); a['evidenceLevel'] = 'user-reported'
        cfg['labels'] = [a]
        report = build_report([s], cfg)
        self.assertEqual(report['daily'][0]['labelEvidenceLevels'][0], 'user-reported')
        self.assertEqual(report['daily'][0]['purposeConfidence'], 'reported')

        cfg['labels'][0].update(evidenceLevel='model-inferred', confidence='reported')
        with self.assertRaises(ValueError):
            build_report([s], cfg)
