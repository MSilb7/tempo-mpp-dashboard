"""Bounded wallet-flow research reports; separate from primary MPP publications."""
import argparse
import hashlib
import json
import os
import re
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path

from analytics.snapshots import validate, canonical
from analytics.tokens import DEFAULT_REGISTRY, approved_tokens
from analytics.mint_classification import classify_mint, validate_rule

PURPOSES = {
    'inbound': {'paid_top_up', 'free_credit', 'refund', 'unknown'},
    'outbound': {'withdrawal', 'service_payment', 'fee', 'unknown'},
    'internal': {'unknown'},
}


def assertions(config):
    if config.get('schemaVersion') != 1:
        raise ValueError('Unsupported funding assertion schema')
    ids = set()
    for kind in ('wallets', 'labels'):
        for a in config[kind]:
            if not isinstance(a.get('id'), str) or not a['id'] or a['id'] in ids:
                raise ValueError('Assertion IDs must be unique')
            ids.add(a['id'])
            if a.get('evidenceLevel') not in ('user-reported', 'operator-reported', 'model-inferred'):
                raise ValueError('Attribution must remain an assertion')
            if not isinstance(a.get('source'), str) or not a['source'].strip():
                raise ValueError('Assertion source required')
            recorded = datetime.fromisoformat(a['recordedAt'].replace('Z', '+00:00'))
            if recorded.utcoffset() is None:
                raise ValueError('Timezone required')
            if kind == 'wallets':
                if not re.fullmatch(r'0x[0-9a-f]{40}', a['address']) or int(a['address'], 16) == 0:
                    raise ValueError('Expected lowercase nonzero wallet address')
                if a['chainId'] not in ('4217', '42431'):
                    raise ValueError('Expected Tempo chain')
                if date.fromisoformat(a['validFrom']).isoformat() != a['validFrom']:
                    raise ValueError('Use YYYY-MM-DD validity dates')
                if a.get('validTo') and date.fromisoformat(a['validTo']).isoformat() != a['validTo']:
                    raise ValueError('Use YYYY-MM-DD validity dates')
                if a.get('validTo') and date.fromisoformat(a['validTo']) <= date.fromisoformat(a['validFrom']):
                    raise ValueError('Invalid validity interval')
            else:
                if 'confidence' in a and a['confidence'] not in ('low', 'medium', 'high', 'reported', 'unspecified', 'unknown'):
                    raise ValueError('Invalid assertion confidence')
                if a['evidenceLevel'] == 'model-inferred' and a.get('confidence') == 'reported':
                    raise ValueError('Inferred classifications cannot claim reported confidence')
                if a['field'] not in ('purpose', 'counterparty', 'paymentMethod'):
                    raise ValueError('Unknown label dimension')
                if not isinstance(a['value'], str) or not a['value'].strip():
                    raise ValueError('Label value required')
                if not re.fullmatch(r'(4217|42431):0x[0-9a-f]{64}:(0|[1-9][0-9]*)', a['transferId']):
                    raise ValueError('Labels require canonical movement identity')
    wallets = config['wallets']
    for i, a in enumerate(wallets):
        for b in wallets[i+1:]:
            if (a['chainId'], a['address']) == (b['chainId'], b['address']) and max(a['validFrom'], b['validFrom']) < min(a.get('validTo') or '9999-12-31', b.get('validTo') or '9999-12-31'):
                raise ValueError('Overlapping wallet assertions')
    keys = [(a['transferId'], a['field']) for a in config['labels']]
    if len(set(keys)) != len(keys):
        raise ValueError('Conflicting/duplicate movement labels')


def build_report(snapshots, config, registry=None, mint_rule=None):
    assertions(config)
    if mint_rule is not None:
        validate_rule(mint_rule)
    token_map = approved_tokens(registry) if registry is not None else None
    if not snapshots or len({s['synthetic'] for s in snapshots}) != 1:
        raise ValueError('Require snapshots of one source mode')
    movements, observations, receipts = {}, {}, {}
    for s in snapshots:
        content, _, _ = validate(s)
        digest = hashlib.sha256(content.encode()).hexdigest()
        observations[digest] = {'acquiredAt': s['acquiredAt'], 'source': s['source'], 'coverage': s['coverage']}
        for receipt in s['rawEvidence']['receipts']:
            key = (s['chainId'], receipt['transactionHash'])
            if key in receipts and receipts[key] != receipt:
                raise ValueError('Conflicting receipt evidence')
            receipts[key] = receipt
        for t in s['transfers']:
            if t['id'] in movements and movements[t['id']] != t:
                raise ValueError('Conflicting canonical movement')
            movements[t['id']] = t
    labels = {(a['transferId'], a['field']): a for a in config['labels']}
    rows, totals = [], defaultdict(lambda: {'amount': 0, 'count': 0, 'wallets': set()})
    used = set()
    excluded_tokens = defaultdict(int)
    for t in sorted(movements.values(), key=lambda t: t['id']):
        day = datetime.fromtimestamp(int(t['timestamp']), timezone.utc).date().isoformat()
        def membership(address):
            return next((a for a in config['wallets'] if a['chainId'] == t['chainId'] and a['address'] == address and a['validFrom'] <= day and (not a.get('validTo') or day < a['validTo'])), None)
        sender, receiver = membership(t['payer']), membership(t['recipient'])
        if not (sender or receiver) or int(t['amountAtomic']) == 0:
            continue
        if token_map is not None and (t['chainId'], t['token']) not in token_map:
            excluded_tokens[(t['chainId'], t['token'])] += 1
            continue
        direction = 'internal' if sender and receiver else 'inbound' if receiver else 'outbound'
        attrs = {field: labels.get((t['id'], field)) for field in ('purpose', 'counterparty', 'paymentMethod')}
        inference = classify_mint(t, receipts[(t['chainId'], t['transactionHash'])], mint_rule) if mint_rule is not None else None
        if inference and inference['purpose'] == 'paid_top_up' and attrs['purpose'] is None and direction == 'inbound':
            attrs['purpose'] = {'id': f"{inference['ruleId']}:{inference['ruleVersion']}:{t['id']}",
                                'transferId': t['id'], 'field': 'purpose', 'value': 'paid_top_up',
                                'evidenceLevel': 'model-inferred', 'source': mint_rule['source'],
                                'recordedAt': mint_rule['recordedAt'],
                                'confidence': inference['confidence'], 'ruleDigest': inference['ruleDigest']}
        values = {field: a['value'] if a else 'unknown' for field, a in attrs.items()}
        purpose_confidence = (attrs['purpose'].get('confidence', 'reported' if attrs['purpose']['evidenceLevel'] in ('user-reported', 'operator-reported') else 'unspecified') if attrs['purpose'] else 'unknown')
        if inference:
            inference['conflictsWithExplicitPurpose'] = bool(inference['purpose'] == 'paid_top_up' and attrs['purpose'] and attrs['purpose']['value'] not in ('paid_top_up', 'unknown'))
        if values['purpose'] not in PURPOSES[direction]:
            raise ValueError('Purpose incompatible with flow direction')
        if values['paymentMethod'] != 'unknown' and values['purpose'] != 'paid_top_up':
            raise ValueError('Payment method requires an explicit paid top-up assertion')
        used.update(a['id'] for a in attrs.values() if a)
        members = [a for a in (sender, receiver) if a]
        row = {'transfer': t, 'date': day, 'direction': direction,
               'walletAssertions': members, 'classification': values, 'labelAssertions': attrs,
               'purposeConfidence': purpose_confidence, 'mintInference': inference,
               'tokenMetadata': token_map.get((t['chainId'], t['token'])) if token_map is not None else None}
        rows.append(row)
        # Evidence dimensions prevent inferred and reported classifications merging.
        evidence = tuple(a['evidenceLevel'] if a else 'unknown' for a in attrs.values())
        membership_evidence = tuple(sorted({a['evidenceLevel'] for a in members}))
        key = (day, t['chainId'], t['token'], direction, *values.values(), evidence, membership_evidence, purpose_confidence)
        group = totals[key]
        group['amount'] += int(t['amountAtomic'])
        group['count'] += 1
        group['wallets'].update(a['address'] for a in members)
    legs = defaultdict(lambda: {'inbound': set(), 'outbound': set()})
    for row in rows:
        t = row['transfer']
        for a in row['walletAssertions']:
            key = (t['chainId'], t['transactionHash'], a['address'])
            if t['recipient'] == a['address']:
                legs[key]['inbound'].add(t['token'])
            if t['payer'] == a['address']:
                legs[key]['outbound'].add(t['token'])
    for row in rows:
        t = row['transfer']
        row['crossTokenFlowCandidate'] = any(any(i != o for i in legs[(t['chainId'], t['transactionHash'], a['address'])]['inbound'] for o in legs[(t['chainId'], t['transactionHash'], a['address'])]['outbound']) for a in row['walletAssertions'])
    aggregates = []
    for k, v in sorted(totals.items()):
        aggregates.append(dict(zip(('date', 'chainId', 'token', 'direction', 'purpose', 'counterparty', 'paymentMethod', 'labelEvidenceLevels', 'walletEvidenceLevels', 'purposeConfidence'), k)) | {'amountAtomic': str(v['amount']), 'movementCount': v['count'], 'walletCount': len(v['wallets'])})
    for g in aggregates:
        g['tokenMetadata'] = token_map.get((g['chainId'], g['token'])) if token_map is not None else None
    token_coverage = []
    for (chain, address), meta in sorted((token_map or {}).items()):
        observed = [t for t in movements.values() if t['chainId'] == chain and t['token'] == address]
        token_coverage.append({'chainId': chain, 'token': address, 'symbol': meta['symbol'],
                               'observedMovements': len(observed), 'selectedWalletMovements': sum(r['transfer']['chainId'] == chain and r['transfer']['token'] == address for r in rows), 'historyComplete': False,
                               'includedInSnapshotSelections': any(s['chainId'] == chain and address in s['coverage']['tokenAllowlist'] for s in snapshots)})
    return {'schemaVersion': 1, 'synthetic': snapshots[0]['synthetic'], 'assertions': config,
            'assertionDigest': hashlib.sha256(canonical(config).encode()).hexdigest(),
            'observations': observations, 'rows': rows, 'daily': aggregates,
            'mintRule': mint_rule,
            'mintRuleDigest': hashlib.sha256(canonical(mint_rule).encode()).hexdigest() if mint_rule is not None else None,
            'tokenRegistry': registry, 'tokenRegistryDigest': hashlib.sha256(canonical(registry).encode()).hexdigest() if registry is not None else None,
            'tokenCoverage': token_coverage,
            'excludedWalletTokenMovements': [{'chainId': k[0], 'token': k[1], 'movementCount': v, 'reason': 'not-approved'} for k, v in sorted(excluded_tokens.items())],
            'unusedLabelIds': sorted(a['id'] for a in config['labels'] if a['id'] not in used),
            'coverage': {'completeForBlockRange': False, 'walletPopulationComplete': False,
                         'observedMovements': len(movements), 'selectedWalletMovements': len(rows)},
            'limitations': ['Selected receipts and asserted wallets only; missing activity is unobserved.',
                           'Addresses are not people. Inflows do not prove purchases or demand.',
                           'Outflows are not automatically withdrawals. No cross-token valuation.',
                           'Same-transaction cross-token flow candidates may be conversions; do not sum gross inflows as fresh funding.',
                           'Counterparty labels describe the immediate leg, not original funding provenance.',
                           'Minting alone does not distinguish purchases, grants or refunds; provisional pattern matches are not confirmed paid funding.']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assertions', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--registry', type=Path, default=DEFAULT_REGISTRY)
    parser.add_argument('--mint-rule', type=Path, help='Opt-in reviewed provisional rule; never merges with confirmed paid funding')
    parser.add_argument('snapshots', nargs='+', type=Path)
    args = parser.parse_args()
    report = build_report([json.loads(p.read_text()) for p in args.snapshots], json.loads(args.assertions.read_text()), json.loads(args.registry.read_text()), json.loads(args.mint_rule.read_text()) if args.mint_rule else None)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    # Fully validate/serialize before exclusive output creation; never replace a publication.
    content = json.dumps(report, indent=2) + '\n'
    fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(content)


if __name__ == '__main__':
    main()
