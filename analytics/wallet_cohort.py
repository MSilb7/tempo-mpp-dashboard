"""Evidence-preserving payer candidates, separating settlement addresses from wallet candidates."""
from collections import defaultdict
import argparse
import hashlib
import json
import os
from pathlib import Path
import re

from analytics.snapshots import validate
from analytics.tokens import DEFAULT_REGISTRY, approved_tokens


def derive_cohort(snapshots, registry, realm):
    if not isinstance(realm, str) or not re.fullmatch(r'0x[0-9a-f]{20}', realm):
        raise ValueError('Expected a sourced ten-byte realm fingerprint')
    tokens = approved_tokens(registry)
    if not snapshots or len({s['synthetic'] for s in snapshots}) != 1:
        raise ValueError('Require one source mode')
    movements, source_digests = {}, set()
    for s in snapshots:
        content, _, _ = validate(s)
        source_digests.add(hashlib.sha256(content.encode()).hexdigest())
        for t in s['transfers']:
            if t['id'] in movements and movements[t['id']] != t:
                raise ValueError('Conflicting movement')
            movements[t['id']] = t
    by_tx = defaultdict(list)
    for t in movements.values():
        if (t['chainId'], t['token']) in tokens and int(t['amountAtomic']) > 0:
            by_tx[(t['chainId'], t['transactionHash'])].append(t)
    candidates, settlements, unresolved = [], [], []
    for (chain, _), ts in sorted(by_tx.items()):
        matches = [t for t in ts if t['movement'] == 'transfer' and t['attribution'].get('serverFingerprint') == realm
                   and 'mercator-payment' in tokens[(chain, t['token'])]['scopes']]
        for payment in matches:
            incoming = [t for t in ts if t['movement'] == 'transfer' and t['recipient'] == payment['payer']
                        and t['payer'] != payment['payer'] and tokens[(chain, t['token'])]['assetType'] == 'credit']
            burns = [t for t in ts if t['movement'] == 'burn' and t['payer'] == payment['payer']
                     and tokens[(chain, t['token'])]['assetType'] == 'credit']
            if incoming or burns:
                settlements.append({'chainId': chain, 'address': payment['payer'], 'paymentId': payment['id'], 'role': 'settlement_payer_candidate'})
                # Require one unambiguous credit transfer/burn/payment leg; never an amount-only cross-tx join.
                if (len(matches) == 1 and len(incoming) == 1 and len(burns) == 1
                    and incoming[0]['token'] == burns[0]['token']
                    and incoming[0]['amountAtomic'] == burns[0]['amountAtomic'] == payment['amountAtomic']
                    and tokens[(chain, incoming[0]['token'])]['decimals'] == tokens[(chain, payment['token'])]['decimals']):
                    candidates.append({'chainId': chain, 'address': incoming[0]['payer'], 'relationship': 'intermediated_payer_candidate',
                                       'evidenceLevel': 'model-inferred', 'transferIds': [incoming[0]['id'], burns[0]['id'], payment['id']],
                                       'membershipConfirmed': False})
                else:
                    unresolved.append({'paymentId': payment['id'], 'reason': 'ambiguous-credit-settlement'})
            else:
                candidates.append({'chainId': chain, 'address': payment['payer'], 'relationship': 'direct_payer_candidate',
                                   'evidenceLevel': 'model-inferred', 'transferIds': [payment['id']], 'membershipConfirmed': False})
    # A known settlement participant must never silently enter the customer cohort via another leg.
    settlement_keys = {(s['chainId'], s['address']) for s in settlements}
    candidates = [c for c in candidates if (c['chainId'], c['address']) not in settlement_keys]
    return {'schemaVersion': 1, 'realmFingerprint': realm, 'sourceSnapshotDigests': sorted(source_digests), 'candidates': candidates,
            'settlementParticipants': settlements, 'unresolved': unresolved,
            'walletPopulationComplete': False,
            'limitations': ['Realm attribution and co-occurrence do not prove account ownership, exclusive use or fulfillment.',
                           'Missing token evidence can hide intermediaries. Candidate relationships require review.']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshots', nargs='+', type=Path)
    parser.add_argument('--registry', type=Path, default=DEFAULT_REGISTRY)
    parser.add_argument('--realm', required=True)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    report = derive_cohort([json.loads(p.read_text()) for p in args.snapshots], json.loads(args.registry.read_text()), args.realm)
    content = json.dumps(report, indent=2) + '\n'
    args.output.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(args.output, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, 'w') as f:
        f.write(content)


if __name__ == '__main__':
    main()
