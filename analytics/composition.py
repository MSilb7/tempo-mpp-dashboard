"""Offline immutable projection of pinned campaign manifests; never acquires data."""
import argparse
import json
from datetime import datetime
from pathlib import Path
from analytics.acquisition import (COUNTS, ROOT, _manifest, _snapshot_records, _artifact,
    canonical, digest, public_summary, validate_public_acquisition)
from analytics.backend import table_count


def summary_for(sources, identifier):
    children=[public_summary(m,sha) for sha,m in sources]
    if any(c['scope'] != 'memo-selected-receipts' for c in children):
        raise ValueError('Broad campaigns require a separate projection; preserve the coverage break')
    days={}
    for _,m in sources:
        for w in m['windows']:
            d=days.setdefault(w['segmentId'],dict(windowsRequested=0,windowsQueried=0,windowsComplete=0,candidates=set(),verified=set()))
            d['windowsRequested']+=1;d['windowsQueried']+=int(w['queryCompleted'])
            d['windowsComplete']+=int(w['queryCompleted'] and set(w['candidateHashes'])==set(w['verifiedHashes']))
            d['candidates'].update(w['candidateHashes']);d['verified'].update(w['verifiedHashes'])
    rows=[]
    for day,d in sorted(days.items()):
        c=d.pop('candidates');v=d.pop('verified')
        rows.append(dict(date=day,**d,candidatesDiscovered=len(c),receiptsVerified=len(v),receiptsPending=len(c-v),
            status='complete' if d['windowsComplete']==d['windowsRequested'] else 'partial' if d['windowsQueried'] else 'pending'))
    out=dict(children[0],schemaVersion=2,method='bounded-memo-composition-v1',manifestSha256=identifier,
        updatedAt=max(children,key=lambda c:datetime.fromisoformat(c['updatedAt'].replace('Z','+00:00')))['updatedAt'],campaigns=children,requestedDays=rows,
        totals={k:sum(r[k] for r in rows) for k in COUNTS},
        tokenCount=len({t for _,m in sources for t in m['config']['tokens']}),
        fingerprintCount=len({f for _,m in sources for f in m['config']['fingerprints']}))
    return validate_public_acquisition(out)


def validate_summary(summary):
    from datetime import datetime
    campaigns=summary.get('campaigns')
    if not isinstance(campaigns,list) or not 1<=len(campaigns)<=8:raise ValueError('Invalid campaign composition')
    children=[validate_public_acquisition(c) for c in campaigns if isinstance(c,dict) and c.get('schemaVersion')==1]
    if len(children)!=len(campaigns) or len({c['manifestSha256'] for c in children})!=len(children):raise ValueError('Duplicate/nested campaign summaries')
    if any(c.get('scope') != 'memo-selected-receipts' for c in [summary, *children]):
        raise ValueError('Cannot combine broad and targeted coverage')
    base={k:v for k,v in summary.items() if k!='campaigns'}
    if base.get('schemaVersion')!=2 or base.get('method')!='bounded-memo-composition-v1':raise ValueError('Invalid composition semantics')
    base.update(schemaVersion=1,method='bounded-memo-campaign-v1')
    validate_public_acquisition(base,_union=True)
    times=lambda c:datetime.fromisoformat(c['updatedAt'].replace('Z','+00:00'))
    if times(summary)!=max(map(times,children)):raise ValueError('Composition must retain source observation time')
    for k in ['tokenCount','fingerprintCount']:
        if not max(c[k] for c in children)<=summary[k]<=sum(c[k] for c in children):raise ValueError('Invalid selection union')
    dates={d['date'] for c in children for d in c['requestedDays']}
    if dates!={d['date'] for d in summary['requestedDays']}:raise ValueError('Composition dates differ')
    for d in summary['requestedDays']:
        parts=[r for c in children for r in c['requestedDays'] if r['date']==d['date']]
        for k in COUNTS[:3]:
            if d[k]!=sum(r[k] for r in parts):raise ValueError('Campaign window work counts differ')
        for k in ['candidatesDiscovered','receiptsVerified']:
            if not max(r[k] for r in parts)<=d[k]<=sum(r[k] for r in parts):raise ValueError('Invalid deduplicated receipt bounds')
    return json.loads(canonical(summary))


def _load(home, descriptor):
    sources=[];records=[]
    for identifier in descriptor['manifests']:
        path=_artifact(home,identifier);raw,m,_=_manifest(path)
        if digest(raw)!=identifier:raise ValueError('Composition source changed')
        sources.append((identifier,m));records.extend(_snapshot_records(path,m))
    return sources,records


def audit_inputs(home,db):
    row=db.execute('SELECT record FROM raw.acquisition_composition WHERE singleton=1').fetchone()
    if row is None:raise ValueError('Missing composition descriptor')
    descriptor=json.loads(row[0])
    if set(descriptor)!={'schemaVersion','manifests'} or descriptor['schemaVersion']!=1 or not 1<=len(descriptor['manifests'])<=8:raise ValueError('Invalid composition descriptor')
    if descriptor['manifests']!=sorted(set(descriptor['manifests'])):raise ValueError('Composition manifests must be unique')
    from analytics.acquisition import SHA
    if any(not isinstance(s,str) or not SHA.fullmatch(s) for s in descriptor['manifests']):raise ValueError('Invalid source digest')
    sources,records=_load(home,descriptor)
    if len({m['synthetic'] for _,m in sources})!=1 or len({m['config']['chainId'] for _,m in sources})!=1:raise ValueError('Cannot mix source modes or chains')
    if len({m['campaignId'] for _,m in sources})!=len(sources):raise ValueError('Pin one revision per campaign')
    identifier=digest(canonical(descriptor).encode())
    if (Path(home)/'compositions'/(identifier+'.json')).read_text()!=canonical(descriptor):raise ValueError('Composition descriptor changed')
    return sources[0][1],summary_for(sources,identifier),records


def ensure_schema(db):
    db.execute('CREATE TABLE IF NOT EXISTS raw.acquisition_composition(singleton INTEGER PRIMARY KEY CHECK(singleton=1),record VARCHAR NOT NULL,status VARCHAR NOT NULL)')


def import_campaigns(home,paths):
    from analytics.catalog import _immutable
    from analytics.snapshots import _stage_snapshot,build_pending,validate,create_store
    from analytics.workflow import locked,connect,is_snapshot_store
    prepared={}
    for path in paths:
        raw,m,_=_manifest(path);prepared[digest(raw)]=(raw,m,_snapshot_records(path,m))
    if not 1<=len(prepared)<=8:raise ValueError('Select one to eight campaign manifests')
    if len({v[1]['campaignId'] for v in prepared.values()})!=len(prepared):raise ValueError('Pin only the latest selected revision of each campaign')
    if len({v[1]['synthetic'] for v in prepared.values()})!=1 or len({v[1]['config']['chainId'] for v in prepared.values()})!=1:raise ValueError('Cannot mix source modes or chains')
    receipts={};movements={}
    for _,m,records in prepared.values():
        for _,_,s,_ in records:
            if s['synthetic'] is not m['synthetic']:raise ValueError('Source mode mismatch')
            validate(s)
            for dest,items,field in [(receipts,s['rawEvidence']['receipts'],'transactionHash'),(movements,s['transfers'],'id')]:
                for item in items:
                    k=item[field];v=canonical(item)
                    if k in dest and dest[k]!=v:raise ValueError('Conflicting overlapping evidence')
                    dest[k]=v
    if not receipts:raise ValueError('No verified receipts; do not publish zero activity')
    descriptor=dict(schemaVersion=1,manifests=sorted(prepared));record=canonical(descriptor);identifier=digest(record.encode())
    summary_for([(k,v[1]) for k,v in sorted(prepared.items())],identifier)
    with locked(home) as home:
        with connect(home) as db:
            exists=table_count(db)
            if exists and (not is_snapshot_store(db) or not table_count(db,table='acquisition_composition')):raise ValueError('Composition requires a fresh or identical projection warehouse')
            if exists and db.execute('SELECT record FROM raw.acquisition_composition WHERE singleton=1').fetchone()!=(record,):raise ValueError('Composition membership is immutable; use a fresh projection for new revisions')
        for sha,(raw,_,records) in prepared.items():
            artifact=_artifact(home,sha);_immutable(artifact,raw)
            for relative,content,_,_ in records:_immutable(artifact.parent.parent/relative,content)
        _immutable(Path(home)/'compositions'/(identifier+'.json'),record.encode())
        with connect(home) as db:
            if not exists:create_store(db,next(iter(prepared.values()))[1]['synthetic'])
            ensure_schema(db)
            db.execute("INSERT INTO raw.acquisition_composition SELECT 1,?,'pending' WHERE NOT EXISTS(SELECT 1 FROM raw.acquisition_composition)",[record])
        for sha,(_,_,records) in prepared.items():
            for relative,_,_,_ in records:_stage_snapshot(home,_artifact(home,sha).parent.parent/relative)
        from analytics.acquisition import audit_publication
        with connect(home) as db:audit_publication(home,db)
        return build_pending(home)


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--home',type=Path,required=True);p.add_argument('--manifest',type=Path,action='append',required=True);a=p.parse_args()
    if not a.home.resolve().is_relative_to((ROOT/'.local').resolve()):p.error('Keep projection warehouses in ignored .local/')
    result=import_campaigns(a.home,a.manifest);print(json.dumps(dict(status='published' if result else 'unchanged',publication=result)))

if __name__=='__main__':main()
