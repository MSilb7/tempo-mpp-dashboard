"""Versioned provisional purchase inference. Non-matches are unknown, never free."""
from datetime import datetime
import argparse
import json
import os
import hashlib
from pathlib import Path
import re

from analytics.snapshots import canonical

DEFAULT_RULE = Path(__file__).resolve().parents[1] / 'data/mach-purchase-rule.json'


def epoch(value):
    at = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if at.utcoffset() is None:
        raise ValueError('Rule validity needs a timezone')
    return int(at.timestamp())


def validate_rule(rule):
    if rule.get('schemaVersion') != 1 or rule.get('status') not in ('provisional', 'disabled'):
        raise ValueError('Unsupported rule/status')
    if not rule.get('id') or type(rule.get('version')) is not int or rule['version'] < 1:
        raise ValueError('Rule identity/version required')
    if rule.get('chainId') not in ('4217', '42431') or rule.get('confidence') != 'low':
        raise ValueError('This uncalibrated classifier supports low confidence only')
    for key in ('token', 'transactionSender'):
        if not re.fullmatch(r'0x[0-9a-f]{40}', rule[key]):
            raise ValueError('Expected lowercase rule address')
    epoch(rule['recordedAt'])
    if epoch(rule['validFrom']) >= epoch(rule['validTo']):
        raise ValueError('Invalid rule interval')
    if type(rule['maxTimestampLagSeconds']) is not int or not 0 <= rule['maxTimestampLagSeconds'] <= 300:
        raise ValueError('Invalid timestamp tolerance')
    if not rule.get('source') or not rule.get('limitations'):
        raise ValueError('Rule provenance and limitations required')
    return rule


def classify_mint(transfer, receipt, rule):
    validate_rule(rule)
    result = {'purpose': 'unknown', 'confidence': 'unknown', 'evidenceLevel': 'model-inferred',
              'ruleId': rule['id'], 'ruleVersion': rule['version'],
              'ruleDigest': hashlib.sha256(canonical(rule).encode()).hexdigest(),
              'status': rule['status'], 'confirmedPaid': False, 'reason': 'rule-not-matched'}
    if rule['status'] == 'disabled':
        return result | {'reason': 'rule-disabled'}
    if transfer['chainId'] != rule['chainId'] or transfer['token'] != rule['token'] or transfer['movement'] != 'mint' or int(transfer['amountAtomic']) <= 0:
        return result
    if not epoch(rule['validFrom']) <= int(transfer['timestamp']) < epoch(rule['validTo']):
        return result | {'reason': 'outside-rule-validity'}
    if receipt.get('transactionHash') != transfer['transactionHash'] or receipt.get('blockHash') != transfer['blockHash'] or receipt.get('status') != '0x1':
        return result | {'reason': 'receipt-mismatch'}
    # Conservative direct legacy transaction only; do not equate AA/batched origins with mint callers.
    if (receipt.get('type') != '0x2' or (receipt.get('from') or '').lower() != rule['transactionSender']
        or (receipt.get('to') or '').lower() != rule['token']):
        return result
    memo = transfer.get('memo')
    if not isinstance(memo, str) or not re.fullmatch(r'0x0{40}[0-9a-fA-F]{24}', memo):
        return result
    candidate = int(memo[42:50], 16)
    delta = int(transfer['timestamp']) - candidate
    if not 0 <= delta <= rule['maxTimestampLagSeconds']:
        return result | {'reason': 'memo-timestamp-outside-tolerance'}
    return result | {'purpose': 'paid_top_up', 'confidence': rule['confidence'],
                     'reason': 'reviewed-sender-and-padded-timestamp-pattern', 'memoTimestampLagSeconds': delta}


def evaluate_rule(snapshots, anchors, rule):
    # profile performs full receipt replay and validates unique canonical anchor identities.
    from analytics.mint_patterns import profile
    report = profile(snapshots, anchors)
    receipts = {(s['chainId'], r['transactionHash']): r for s in snapshots for r in s['rawEvidence']['receipts']}
    transfers = {t['id']: t for s in snapshots for t in s['transfers'] if t['movement'] == 'mint'}
    predictions = {key: classify_mint(t, receipts[(t['chainId'], t['transactionHash'])], rule) for key, t in transfers.items()}
    counts = {'truePositive': 0, 'falseNegative': 0, 'falsePositive': 0, 'trueNegative': 0}
    labels = {a['transferId']: a for a in anchors}
    counterexamples = []
    for key, a in labels.items():
        positive = a['purpose'] == 'paid_top_up'
        predicted = predictions[key]['purpose'] == 'paid_top_up'
        counts[('truePositive' if predicted else 'falseNegative') if positive else ('falsePositive' if predicted else 'trueNegative')] += 1
        if predicted and not positive:
            counterexamples.append(key)
    matching = [key for key, p in predictions.items() if p['purpose'] == 'paid_top_up']
    return {'schemaVersion': 1, 'rule': rule, 'coverage': report['coverage'], 'observations': report['observations'],
            'anchorCount': len(labels), 'labeledWalletCount': len({transfers[k]['recipient'] for k in labels}),
            'labeledCounts': counts, 'counterexampleTransferIds': sorted(counterexamples),
            'patternMatchCount': len(matching), 'patternMatchWalletCount': len({transfers[k]['recipient'] for k in matching}),
            'unlabeledPatternMatchCount': sum(k not in labels for k in matching),
            'predictions': predictions, 'safeForProvisionalUse': not counterexamples and counts['truePositive'] > 0 and counts['trueNegative'] > 0,
            'limitations': ['Descriptive anchor counts, not calibrated accuracy. Unlabeled observations are not negative examples.',
                           'Labels from one wallet do not validate cross-wallet generalization.']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshots', nargs='+', type=Path)
    parser.add_argument('--rule', type=Path, default=DEFAULT_RULE)
    parser.add_argument('--anchors', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = evaluate_rule([json.loads(p.read_text()) for p in args.snapshots], json.loads(args.anchors.read_text()), json.loads(args.rule.read_text()))
    content = json.dumps(result, indent=2) + '\n'
    args.output.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(args.output, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, 'w') as f:
        f.write(content)


if __name__ == '__main__':
    main()
