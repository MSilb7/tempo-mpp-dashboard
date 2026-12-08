"""Minimal dashboard projection of immutable, audited snapshot publications.

Identifiers become opaque references. Free-text sources, wallet addresses,
receipts, policies and authenticated metadata never enter the browser payload.
This is data minimization, not anonymization or authorization for public release.
"""
import hashlib
import json
from pathlib import Path


def ref(value):
    return hashlib.sha256(str(value).encode()).hexdigest()[:24] if value is not None else None


def atomic(value):
    if isinstance(value, bool) or not str(value).isdigit():
        raise ValueError('Invalid exact atomic amount')
    return str(int(value))


def evidence(basis=None, confidence=None, assertion=None, source=None, recorded=None):
    return dict(basis=basis or 'unknown', confidence=confidence or 'unknown',
                assertionRef=ref(assertion), sourceRef=ref(source), recordedAt=recorded)


def membership(assertions):
    return [dict(evidence(a['evidenceLevel'],
                         a.get('confidence') if a.get('confidence') in ('low','medium','high','reported','unspecified','unknown')
                         and not (a['evidenceLevel']=='model-inferred' and a.get('confidence')=='reported') else None,
                         a['id'], a['source'], a['recordedAt']),
                 validFrom=a['validFrom'], validTo=a.get('validTo')) for a in assertions]


def project(publication, digest):
    if publication.get('schema_version') != 2 or type(publication.get('synthetic')) is not bool:
        raise ValueError('A snapshot publication with explicit source mode is required')
    spend = publication['spend']
    if spend['population'] != 'positive-mpp-v1-tagged-transfers':
        raise ValueError('Unsupported dashboard population')
    history = {a['assertion_id']: a for a in spend['assertion_history']}
    payments, by_id = [], {}
    self_count = 0
    for p in spend['payments']:
        if p['transfer_id'] in by_id:
            raise ValueError('Duplicate dashboard payment')
        by_id[p['transfer_id']] = p
        if p['synthetic'] != publication['synthetic']:
            raise ValueError('Mixed source mode')
        if p['payer'] == p['recipient']:
            self_count += 1
            continue
        row = dict(id=ref(p['transfer_id']), transaction=ref(p['transaction_id']),
                   payer=ref(p['payer']), recipient=ref(p['recipient']), date=p['event_date'],
                   token=p['token'], amount=atomic(p['amount_atomic']), role=p['role'], tool=p['tool'])
        for attr in ('role', 'tool'):
            a = history.get(p[attr + '_assertion_id'], {})
            row[attr + 'Evidence'] = evidence(p[attr + '_evidence_level'], p[attr + '_confidence'],
                p[attr + '_assertion_id'], p[attr + '_source'], a.get('recorded_at'))
        payments.append(row)
    funding = publication.get('wallet_funding')
    allocations, credits = [], []
    metadata = {}
    rule = None
    if funding:
        from analytics.tokens import approved_tokens
        metadata = {chain + ':' + address: t for (chain, address), t in
                    approved_tokens(funding['policy']['registry']).items()}
        lots = {l['lotId']: l for l in funding['fifo']['lots']}
        purpose_labels = {a['id']: a for r in funding['funding']['rows']
                          if (a := r['labelAssertions']['purpose'])}
        wallet_rows = {r['transfer']['id']: r['walletAssertions'] for r in funding['funding']['rows']}
        openings = {(o['chainId'],o['wallet'],o['token']): o for o in funding['fifo']['openings']}
        for a in funding['fifo']['allocations']:
            p = by_id.get(a['transferId'])
            if not p or p['payer'] == p['recipient']:
                continue  # Wallet flows outside the MPP population are a separate view.
            if a['chainId'] + ':' + a['wallet'] != p['payer'] or a['chainId'] + ':' + a['token'] != p['token']:
                raise ValueError('Allocation identity mismatch')
            lot = lots.get(a['lotId'], {})
            label = purpose_labels.get(a['sourceAssertionId'], {})
            opening = openings.get((a['chainId'],a['wallet'],a['token']), {})
            allocations.append(dict(payment=ref(a['transferId']), amount=atomic(a['amountAtomic']),
                origin=a['origin'], historyComplete=a['historyCompleteAssumption'],
                historyEvidence=evidence(opening.get('evidenceLevel'), None, None,
                                         opening.get('source')),
                membershipEvidence=membership([w for w in wallet_rows[a['transferId']] if w['address']==a['wallet']]),
                method='fifo-v1', allocationBasis='model-inferred',
                evidence=evidence(a['evidenceLevel'], a['confidence'], a['sourceAssertionId'],
                                  lot.get('source') if a['historyCompleteAssumption'] else None,
                                  label.get('recordedAt'))))
        for r in funding['funding']['rows']:
            if r['direction'] != 'inbound':
                continue
            t = r['transfer']; a = r['labelAssertions']['purpose'] or {}
            inference = r.get('mintInference') or {}
            credits.append(dict(id=ref(t['id']), date=r['date'], token=t['chainId'] + ':' + t['token'],
                transaction=ref(t['chainId'] + ':' + t['transactionHash']),
                recipient=ref(t['chainId'] + ':' + t['recipient']), amount=atomic(t['amountAtomic']),
                purpose=r['classification']['purpose'],
                membershipEvidence=membership(r['walletAssertions']),
                evidence=evidence(a.get('evidenceLevel'), r['purposeConfidence'], a.get('id'), a.get('source'), a.get('recordedAt')),
                inferenceConflict=bool(inference.get('conflictsWithExplicitPurpose')),
                ruleReason=inference.get('reason'), ruleVersion=inference.get('ruleVersion')))
        source_rule = funding['policy'].get('mint_rule')
        if source_rule:
            rule = {k: source_rule[k] for k in ('id', 'version', 'status', 'confidence', 'validFrom', 'validTo')}
    # Untracked funding must remain visible; never drop unallocated payments.
    sums = {}
    for a in allocations:
        sums[a['payment']] = sums.get(a['payment'], 0) + int(a['amount'])
    for p in payments:
        total = sums.get(p['id'], 0)
        if total > int(p['amount']):
            raise ValueError('Dashboard allocation exceeds payment')
        if total < int(p['amount']):
            allocations.append(dict(payment=p['id'], amount=str(int(p['amount']) - total), origin='unknown',
                historyComplete=False, historyEvidence=evidence(), membershipEvidence=[],
                method='unavailable', allocationBasis='unknown', evidence=evidence()))
    tokens = []
    for token in sorted({p['token'] for p in payments + credits}):
        t = metadata.get(token, {})
        tokens.append(dict(id=token, symbol=t.get('symbol'), decimals=t.get('decimals'),
                           metadataReviewedAt=t.get('reviewedAt')))
    c = publication['coverage']; provenance = publication['provenance']
    return dict(schemaVersion=1, synthetic=publication['synthetic'], publication=digest,
        coverage=dict(start=c['from'], end=c['through'], completeForDays=False,
            scope='Selected positive MPP transfers, excluding self-transfers; not chain-wide activity.',
            selfTransfersExcluded=self_count, acquiredFrom=provenance['acquired_from'],
            acquiredThrough=provenance['acquired_through']),
        tokens=tokens, payments=payments, allocations=allocations, credits=credits, rule=rule,
        fundingPolicy=(dict(reference=ref(funding['policy']['policy_id']), recordedAt=funding['policy']['recorded_at'],
                           registryRef=ref(json.dumps(funding['policy']['registry'], sort_keys=True))) if funding else None),
        availability=dict(usd=False, accounts=False, retention=False, fundingPolicy=bool(funding)))


def load_dashboard(home, private=False):
    """Read only the last audited artifact; never query partially rebuilt tables."""
    home = Path(home)
    content = (home / 'latest.json').read_bytes()
    digest = hashlib.sha256(content).hexdigest()
    if (home / 'publications' / (digest + '.json')).read_bytes() != content:
        raise ValueError('Publication does not match its immutable artifact')
    payload = json.loads(content)
    if payload.get('synthetic') is not True and not private:
        raise ValueError('Live publications require explicit --private mode')
    return project(payload, digest)
