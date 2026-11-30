"""Independent exact publication oracle for role/tool attribution."""
import json
from collections import defaultdict
from datetime import datetime, timezone

from analytics.attribution import validate_assertion


def audit_attribution(db, rows):
    failure = 'Payment attribution audit failed; previous publication retained'
    facts = rows(db, 'SELECT * FROM raw.transfers ORDER BY transfer_id')
    evidence = {key: json.loads(record) for key, record in db.execute(
        'SELECT transfer_id,record FROM raw.movements WHERE included').fetchall()}
    contexts = []
    for f in facts:
        t = evidence[f['transfer_id']]
        contexts.append(dict(transfer_id=f['transfer_id'],
            transaction_id=t['chainId']+':'+t['transactionHash'],
            recipient=t['chainId']+':'+t['recipient'], event_timestamp=int(t['timestamp']),
            block_number=int(t['blockNumber']), log_index=int(t['logIndex'])))
    if rows(db, 'SELECT * FROM raw.payment_context ORDER BY transfer_id') != contexts:
        raise ValueError(failure)
    assertions = rows(db, 'SELECT * FROM raw.payment_assertions ORDER BY assertion_id')
    by_id = {a['assertion_id']: a for a in assertions}
    mode = db.execute('SELECT synthetic FROM raw.store').fetchone()[0]
    superseded, active = set(), {}
    try:
        for a in assertions:
            payload = json.loads(a['payload'])
            validate_assertion(payload)
            for key, value in payload.items():
                if key == 'recorded_at':
                    value = datetime.fromisoformat(value.replace('Z','+00:00'))
                if value != a[key]:
                    raise ValueError(failure)
            if a['synthetic'] != mode or a['transfer_id'] not in evidence or a['status'] not in ('pending','applied'):
                raise ValueError(failure)
            parent = a['supersedes_id']
            if parent:
                old = by_id[parent]
                if parent in superseded or (old['transfer_id'],old['attribute']) != (a['transfer_id'],a['attribute']) or old['recorded_at'] > a['recorded_at']:
                    raise ValueError(failure)
                superseded.add(parent)
            # Detect cycles, even when recording timestamps tie.
            seen = {a['assertion_id']}
            while parent:
                if parent in seen:
                    raise ValueError(failure)
                seen.add(parent)
                parent = by_id[parent]['supersedes_id']
        for a in assertions:
            if a['assertion_id'] not in superseded:
                key = (a['transfer_id'],a['attribute'])
                if key in active:
                    raise ValueError(failure)
                active[key] = a
    except (KeyError, ValueError, TypeError, AttributeError):
        raise ValueError(failure) from None
    expected = []
    for f, c in zip(facts, contexts):
        out = {k:f[k] for k in ('transfer_id','event_date','payer','token','amount_atomic','synthetic')}
        out.update(c)
        for attr in ('role','tool'):
            a = active.get((f['transfer_id'],attr))
            out[attr] = a['value'] if a and a['value'] is not None else 'unknown'
            for suffix in ('assertion_id','evidence_level','confidence','source'):
                out[attr+'_'+suffix] = a[suffix] if a else None
        expected.append(out)
    if rows(db, 'SELECT * FROM tempo.payment_facts ORDER BY transfer_id') != expected:
        raise ValueError(failure)
    groups = defaultdict(list)
    dimensions = ('event_date','token','role','tool','role_evidence_level','role_confidence','tool_evidence_level','tool_confidence')
    for f in expected:
        groups[tuple(f[k] if f[k] is not None else 'unknown' for k in dimensions)].append(f)
    daily = []
    for keys, group in sorted(groups.items()):
        daily.append(dict(zip(dimensions,keys)) | dict(payment_count=len(group),
            amount_atomic=sum(int(f['amount_atomic']) for f in group),
            transaction_count=len({f['transaction_id'] for f in group}),
            payer_count=len({f['payer'] for f in group}), recipient_count=len({f['recipient'] for f in group})))
    actual = rows(db, 'SELECT * FROM tempo.daily_spend ORDER BY '+','.join(dimensions))
    if actual != daily:
        raise ValueError(failure)


def attribution_publication(db, rows):
    return dict(schema_version=1, population='positive-mpp-v1-tagged-transfers',
        valuation=dict(available=False, basis='atomic units per token; no USD conversion'),
        limitations=[
            'Roles/tools are sourced assertions, not chain facts or authenticated identities.',
            'Funding, customer charges and provider settlement are separate economic views; do not sum them as customer spend.',
            'Reported and inferred evidence/confidence groups must remain distinct. User reports are not operator reports.',
            'Distinct transaction/address counts overlap across groups; do not sum them.',
            'Mint/free/paid funding reports and provisional rules are separate; no automatic promotion into this MPP population.',
            'This spend view establishes no account roster, tool-execution count, complete history or USD valuation; optional FIFO is reported separately in wallet_funding.'],
        assertion_history=rows(db, '''SELECT assertion_id,transfer_id,attribute,value,recorded_at,
          evidence_level,confidence,source,supersedes_id,synthetic FROM raw.payment_assertions ORDER BY assertion_id'''),
        payments=rows(db, 'SELECT * FROM tempo.payment_facts ORDER BY transfer_id'),
        daily=rows(db, '''SELECT * FROM tempo.daily_spend ORDER BY event_date,token,role,tool,
          role_evidence_level,role_confidence,tool_evidence_level,tool_confidence'''))
