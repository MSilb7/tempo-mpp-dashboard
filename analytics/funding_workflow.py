"""Persist the shared wallet policy and publish FIFO through SQLMesh.

Policies are explicit versioned submissions. No classifier/registry refresh runs
here. A whole-policy replacement supersedes the current policy and rebuilds.
"""
import hashlib
import json
from datetime import date, datetime
from pathlib import Path

from analytics.funding import build_report
from analytics.fifo import allocate
from analytics.snapshots import canonical


def ensure_schema(db):
    db.execute('''
      CREATE TABLE IF NOT EXISTS raw.funding_policies (
        policy_id VARCHAR PRIMARY KEY, payload VARCHAR NOT NULL, recorded_at TIMESTAMPTZ NOT NULL,
        supersedes_id VARCHAR UNIQUE, status VARCHAR NOT NULL, publication_id VARCHAR);
      CREATE TABLE IF NOT EXISTS raw.funding_result (payload VARCHAR NOT NULL);
      CREATE TABLE IF NOT EXISTS raw.funding_allocations (
        allocation_id VARCHAR PRIMARY KEY, transfer_id VARCHAR NOT NULL, event_date DATE NOT NULL,
        wallet VARCHAR NOT NULL, token VARCHAR NOT NULL, direction VARCHAR NOT NULL, purpose VARCHAR NOT NULL,
        funding_origin VARCHAR NOT NULL, funding_evidence_level VARCHAR NOT NULL, funding_confidence VARCHAR NOT NULL,
        amount_atomic DECIMAL(38,0) NOT NULL);
    ''')


def current_policy(db):
    records=db.execute('''SELECT p.payload FROM raw.funding_policies p WHERE NOT EXISTS
      (SELECT 1 FROM raw.funding_policies n WHERE n.supersedes_id=p.policy_id)''').fetchall()
    if len(records)>1:raise ValueError('Conflicting funding policies')
    return json.loads(records[0][0]) if records else None


def compute(home, db, policy):
    snapshots=[]
    for digest, in db.execute('SELECT snapshot_id FROM raw.snapshots ORDER BY snapshot_id').fetchall():
        content=json.loads((Path(home)/'snapshots'/f'{digest}.json').read_text())
        if hashlib.sha256(canonical(content).encode()).hexdigest()!=digest:
            raise ValueError('Funding snapshot digest mismatch')
        snapshots.append(content)
    report=build_report(snapshots,policy['assertions'],policy['registry'],policy['mint_rule'])
    if report['unusedLabelIds']:
        raise ValueError('Funding policy contains unmatched movement labels')
    fifo=allocate(report,policy['openings'])
    return dict(policy=policy,funding=report,fifo=fifo)


def rebuild(home, db):
    policy=current_policy(db)
    if policy is None:return
    result=compute(home,db,policy)
    db.execute('BEGIN')
    try:
        db.execute('DELETE FROM raw.funding_result');db.execute('DELETE FROM raw.funding_allocations')
        db.execute('INSERT INTO raw.funding_result VALUES (?)',[canonical(result)])
        for a in result['fifo']['allocations']:
            if int(a['amountAtomic'])>=10**38:raise ValueError('Funding allocation exceeds DECIMAL(38,0)')
            db.execute('INSERT INTO raw.funding_allocations VALUES (?,?,?,?,?,?,?,?,?,?,?)',[
                a['allocationId'],a['transferId'],a['date'],a['chainId']+':'+a['wallet'],a['chainId']+':'+a['token'],
                a['direction'],a['purpose'],a['origin'],a['evidenceLevel'],a['confidence'],a['amountAtomic']])
        db.execute('COMMIT')
    except Exception:
        db.execute('ROLLBACK');raise


def ingest_policy(home, policy):
    from analytics.workflow import locked,connect,is_snapshot_store
    from analytics.snapshots import build_pending
    from analytics.attribution import prepare_snapshot
    from analytics.funding import assertions
    from analytics.tokens import validate_registry
    required={'policy_id','recorded_at','supersedes_id','synthetic','assertions','registry','mint_rule','openings'}
    if not isinstance(policy,dict) or set(policy)!=required:
        raise ValueError('Funding policy requires exactly the documented fields')
    import re
    for field in ('policy_id','supersedes_id'):
        if field=='supersedes_id' and policy[field] is None:continue
        if not isinstance(policy[field],str) or not re.fullmatch(r'[a-z0-9_-]{1,100}',policy[field]):raise ValueError('Invalid policy identity')
    at=datetime.fromisoformat(policy['recorded_at'].replace('Z','+00:00'))
    if at.utcoffset() is None or type(policy['synthetic']) is not bool:raise ValueError('Explicit recording time/source mode required')
    assertions(policy['assertions']);validate_registry(policy['registry'])
    with locked(home) as home:
        with connect(home) as db:
            if not is_snapshot_store(db):raise ValueError('Funding requires a snapshot warehouse')
            prepare_snapshot(db)
            if db.execute('SELECT synthetic FROM raw.store').fetchone()[0]!=policy['synthetic']:raise ValueError('Funding source mode mismatch')
            known=db.execute('SELECT payload FROM raw.funding_policies WHERE policy_id=?',[policy['policy_id']]).fetchone()
            if known:
                if known[0]!=canonical(policy):raise ValueError('Funding policy ID conflict')
            else:
                previous=current_policy(db)
                if (previous['policy_id'] if previous else None)!=policy['supersedes_id']:raise ValueError('Explicit funding policy supersession required')
                if previous and at<datetime.fromisoformat(previous['recorded_at'].replace('Z','+00:00')):raise ValueError('Policy recording time precedes predecessor')
                compute(home,db,policy)  # Validate all joins and balances before saving pending work.
                db.execute("INSERT INTO raw.funding_policies VALUES (?,?,?,?,'pending',NULL)",[
                    policy['policy_id'],canonical(policy),policy['recorded_at'],policy['supersedes_id']])
        return build_pending(home)


def audit_and_publish(home, db, rows):
    result_rows=db.execute('SELECT payload FROM raw.funding_result').fetchall()
    policy=current_policy(db)
    if policy is None:
        if result_rows or db.execute('SELECT count(*) FROM raw.funding_allocations').fetchone()[0]:raise ValueError('Unexpected funding result')
        return None
    if len(result_rows)!=1:raise ValueError('Missing funding result')
    result=json.loads(result_rows[0][0])
    if result['policy']!=policy:raise ValueError('Stale funding policy result')
    if canonical(result) != canonical(compute(home, db, policy)):raise ValueError('Funding source/policy replay audit failed')
    # Independent conservation, positivity, lineage and typed-row checks.
    from collections import defaultdict
    allocations=result['fifo']['allocations'];expected=[];debits=defaultdict(int);used=defaultdict(int)
    for a in allocations:
        n=int(a['amountAtomic'])
        if n<=0:raise ValueError('Nonpositive FIFO allocation')
        debits[(a['transferId'],a['wallet'])]+=n
        if a['lotId']:used[a['lotId']]+=n
        expected.append(dict(allocation_id=a['allocationId'],transfer_id=a['transferId'],event_date=date.fromisoformat(a['date']),
          wallet=a['chainId']+':'+a['wallet'],token=a['chainId']+':'+a['token'],direction=a['direction'],purpose=a['purpose'],
          funding_origin=a['origin'],funding_evidence_level=a['evidenceLevel'],funding_confidence=a['confidence'],amount_atomic=n))
    observed={}
    for r in result['funding']['rows']:
        t=r['transfer']
        if t['payer'] != t['recipient'] and t['payer'] in {a['address'] for a in r['walletAssertions']}:observed[(t['id'],t['payer'])]=int(t['amountAtomic'])
    if dict(debits)!=observed:raise ValueError('FIFO debit conservation failed')
    for lot in result['fifo']['lots']:
        if int(lot['remainingAtomic'])<0 or used[lot['lotId']]+int(lot['remainingAtomic'])!=int(lot['amountAtomic']):raise ValueError('FIFO lot conservation failed')
    expected.sort(key=lambda a:a['allocation_id'])
    if rows(db,'SELECT * FROM raw.funding_allocations ORDER BY allocation_id')!=expected:raise ValueError('Funding typed allocation audit failed')
    # SQLMesh model adds economic roles/tools without overwriting wallet-purpose semantics.
    facts={r['transfer_id']:r for r in rows(db,'SELECT * FROM tempo.payment_facts')}
    for a in expected:
        f=facts.get(a['transfer_id'],{})
        for field in ('role','tool','role_evidence_level','role_confidence','tool_evidence_level','tool_confidence'):
            a[field]=f.get(field) or 'unknown'
    if rows(db,'SELECT * FROM tempo.allocated_spend ORDER BY allocation_id')!=expected:raise ValueError('Funding attribution join audit failed')
    return dict(result,allocated_spend=rows(db,'SELECT * FROM tempo.allocated_spend ORDER BY allocation_id'))
