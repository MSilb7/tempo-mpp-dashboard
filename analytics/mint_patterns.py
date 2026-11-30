"""Compare mint sender/memo patterns without promoting clusters into funding labels."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import os
from pathlib import Path
import re

from analytics.snapshots import canonical, validate

ADDRESS = re.compile(r'0x[0-9a-fA-F]{40}')


def memo_features(memo, block_timestamp):
    if memo is None:
        return {'shape': 'absent', 'timestampCandidate': None, 'timestampDeltaSeconds': None}
    if not re.fullmatch(r'0x[0-9a-fA-F]{64}', memo):
        raise ValueError('Expected bytes32 memo')
    raw = bytes.fromhex(memo[2:])
    shape = 'zero' if not any(raw) else 'left-padded-12-byte' if raw[:20] == bytes(20) else 'opaque-bytes32'
    # Layout observation only. A timestamp-shaped prefix is not an issuer schema.
    stamp = int.from_bytes(raw[20:24], 'big') if shape == 'left-padded-12-byte' else None
    return {'shape': shape, 'timestampCandidate': stamp,
            'timestampDeltaSeconds': int(block_timestamp) - stamp if stamp is not None else None}


def profile(snapshots, anchors=None, realm=None):
    anchors = anchors or []
    if not snapshots or len({s['synthetic'] for s in snapshots}) != 1:
        raise ValueError('Require one source mode')
    if realm is not None and (not re.fullmatch(r'0x[0-9a-f]{20}', realm.get('fingerprint', '')) or not realm.get('source')):
        raise ValueError('Realm mapping requires a fingerprint and source')
    movements, receipts, observations = {}, {}, {}
    for s in snapshots:
        content, _, _ = validate(s)
        observations[hashlib.sha256(content.encode()).hexdigest()] = {
            'source': s['source'], 'acquiredAt': s['acquiredAt'], 'coverage': s['coverage']}
        for r in s['rawEvidence']['receipts']:
            key = s['chainId'] + ':' + r['transactionHash']
            if key in receipts and receipts[key] != r:
                raise ValueError('Conflicting receipt observations')
            receipts[key] = r
        for t in s['transfers']:
            if t['id'] in movements and movements[t['id']] != t:
                raise ValueError('Conflicting movement observations')
            movements[t['id']] = t
    known = {}
    for a in anchors:
        if a['transferId'] in known or a['transferId'] not in movements or movements[a['transferId']]['movement'] != 'mint':
            raise ValueError('Anchor must uniquely reference an observed mint')
        if a['purpose'] not in ('paid_top_up', 'free_credit', 'refund') or a['basis'] not in ('user-reported', 'operator-reported') or not a.get('source'):
            raise ValueError('Anchor requires independent reported purpose and provenance')
        known[a['transferId']] = a
    groups = defaultdict(list)
    rows, candidates = [], defaultdict(lambda: defaultdict(list))
    for t in sorted(movements.values(), key=lambda t: t['id']):
        if int(t['amountAtomic']) <= 0:
            continue
        if (realm and t['movement'] == 'transfer' and t['attribution'].get('serverFingerprint') == realm['fingerprint']):
            candidates[(t['chainId'], t['payer'])]['mpp_payer_candidate'].append(t['id'])
        if t['movement'] != 'mint':
            continue
        receipt = receipts[t['chainId'] + ':' + t['transactionHash']]
        def addr(field):
            value = receipt.get(field)
            if value is not None and (not isinstance(value, str) or not ADDRESS.fullmatch(value)):
                raise ValueError('Invalid receipt transaction address')
            return value.lower() if value else None
        features = memo_features(t['memo'], t['timestamp'])
        row = {'transferId': t['id'], 'chainId': t['chainId'], 'token': t['token'],
               'recipient': t['recipient'], 'amountAtomic': t['amountAtomic'],
               'timestamp': t['timestamp'], 'transactionSender': addr('from'),
               'transactionDestination': addr('to'), 'memo': t['memo'], **features,
               'reportedAnchor': known.get(t['id']), 'inferredPurpose': 'unknown'}
        rows.append(row)
        groups[(t['chainId'], t['token'], row['transactionSender'], row['transactionDestination'], features['shape'])].append(row)
        candidates[(t['chainId'], t['recipient'])]['mint_recipient_only'].append(t['id'])
    summary = []
    for key, members in sorted(groups.items(), key=lambda item: str(item[0])):
        purpose_counts = Counter(r['reportedAnchor']['purpose'] for r in members if r['reportedAnchor'])
        deltas = [r['timestampDeltaSeconds'] for r in members if r['timestampDeltaSeconds'] is not None]
        summary.append(dict(zip(('chainId', 'token', 'transactionSender', 'transactionDestination', 'memoShape'), key)) | {
            'mintCount': len(members), 'recipientCount': len({r['recipient'] for r in members}),
            'amountAtomic': str(sum(int(r['amountAtomic']) for r in members)),
            'amountHistogram': dict(sorted(Counter(r['amountAtomic'] for r in members).items())),
            'memoCount': len({r['memo'] for r in members}),
            'timestampDeltaRangeSeconds': [min(deltas), max(deltas)] if deltas else None,
            'reportedPurposeCounts': dict(purpose_counts), 'unanchoredCount': sum(r['reportedAnchor'] is None for r in members),
            'purposeCollision': len(purpose_counts) > 1, 'approvedClassifier': False})
    return {'schemaVersion': 1, 'synthetic': snapshots[0]['synthetic'], 'observations': observations,
            'anchors': anchors, 'realmMapping': realm, 'mints': rows, 'groups': summary,
            'walletCandidates': [{'chainId': chain, 'address': address, 'relationships': dict(relations),
                                  'mercatorMembership': 'unconfirmed'} for (chain, address), relations in sorted(candidates.items())],
            'coverage': {'completeForBlockRange': False, 'walletPopulationComplete': False,
                         'observedMovements': len(movements), 'mintCount': len(rows)},
            'limitations': ['Transaction sender is not necessarily the internal mint caller; traces/call evidence are separate.',
                           'Memo shape, amount and timestamp are observations, not purchase/claim/refund labels.',
                           'Mint recipients are token users, not proven Mercator wallets. MPP realms are unauthenticated attribution.',
                           'Reported anchors are separate evidence; a consistent small sample does not establish a classifier.']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshots', nargs='+', type=Path)
    parser.add_argument('--anchors', type=Path)
    parser.add_argument('--realm', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = profile([json.loads(p.read_text()) for p in args.snapshots],
                     json.loads(args.anchors.read_text()) if args.anchors else None,
                     json.loads(args.realm.read_text()) if args.realm else None)
    content = json.dumps(result, indent=2) + '\n'
    args.output.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(args.output, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, 'w') as f:
        f.write(content)


if __name__ == '__main__':
    main()
