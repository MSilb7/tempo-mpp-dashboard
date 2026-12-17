"""Public aggregate graph. Private identity sets are consumed, never exported."""
from collections import Counter, defaultdict
from datetime import date,timedelta
from analytics.client_registry import resolve_client,load_registry
from analytics.catalog import sha,canonical


def concentration(rows, field, weight):
    weights=defaultdict(int); omitted=0
    for p in rows:
        value=int(p[weight]); identity=p.get(field)
        if identity is None:
            omitted+=value
        else:
            weights[identity]+=value
    values=sorted(x for x in weights.values() if x>0); total=sum(values); n=len(values)
    if not total:
        return dict(counterparties=n,topOne=None,topFive=None,hhi=None,effective=None,gini=None,omitted=str(omitted))
    hhi=sum(x*x for x in values)/(total*total)
    return dict(counterparties=n,topOne=values[-1]/total,topFive=sum(values[-5:])/total,
        hhi=hhi,effective=1/hhi,gini=sum((2*i-n-1)*x for i,x in enumerate(values,1))/(n*total) if n>1 else None,omitted=str(omitted))


def metrics(rows):
    return dict(amountAtomic=str(sum(int(p['amount']) for p in rows)),usdAtomic=str(sum(int(p['_usdAmount']) for p in rows)),movements=len(rows),
        transactions=len({p['transaction'] for p in rows}),payers=len({p['payer'] for p in rows}),
        unvalued=sum(not p['_valued'] for p in rows),
        clientFingerprints=len({p.get('clientFingerprint') for p in rows if p.get('clientFingerprint')}),
        resolvedClients=len({p['_client'] for p in rows if p.get('_client','').startswith('client:')}),
        payerConcentration=concentration(rows,'payer','_usdAmount'),
        clientConcentration=concentration(rows,'clientFingerprint','_usdAmount'))


def aggregate(rows):
    result={}
    for kind,fields in [('clients',('_client',)),('servers',('_service',)),('edges',('_client','_service'))]:
        groups=defaultdict(list)
        for p in rows: groups[tuple(p[f] for f in fields)].append(p)
        result[kind]=[dict(key=list(key),**metrics(group)) for key,group in sorted(groups.items())]
    return result


def release_clients(rows, registry):
    """Classify once before any time, token, or app filters. Preserve the input rows."""
    resolved = {}
    for p in rows:
        fp = p.get('clientFingerprint')
        if fp not in resolved:
            resolved[fp] = resolve_client(fp, registry)
    rule = registry.get('randomizedRule')
    counts = Counter(p.get('clientFingerprint') for p in rows)

    def candidate(p):
        fp = p.get('clientFingerprint')
        return (rule and p.get('serverFingerprint') == rule['server'] and p.get('payer')
                and counts[fp] == 1 and resolved[fp]['status'] == 'unknown')

    payers = Counter(p['payer'] for p in rows if candidate(p))
    for p in rows:
        r = resolved[p.get('clientFingerprint')]
        if candidate(p) and payers[p['payer']] >= rule['minimum']:
            r = dict(key='randomized', label='Likely randomized ID', status='randomized', source=None)
        eligible = None if r['status'] in ('missing', 'randomized') else p.get('clientFingerprint')
        yield dict(p, clientFingerprint=eligible, _client=r['key']), r


def graph_export(rows,windows,token_map,usd_decimals,coverage,synthetic,registry=None):
    registry=load_registry() if registry is None else registry
    identities={}
    classified = []
    for p, r in release_clients(rows, registry):
        identities[r['key']] = r
        classified.append(p)
    rows = classified
    clients=[dict(id=k,label=v['label'],status=v['status'],source=v['source']) for k,v in sorted(identities.items())]
    # Comparison readiness is deliberately synthetic-only until real complete,
    # comparable-footprint coverage has its own independently audited contract.
    complete=synthetic and coverage.get('completeForDays') is True
    start=coverage.get('start',min(p['date'] for p in rows));end=coverage.get('end',max(p['date'] for p in rows))
    out=[]
    for w in windows:
        cells=[]
        for raw,token in [(None,'all'),*token_map.items()]:
            population=[dict(p,amount=p['_usdAmount']) if raw is None else p for p in rows if raw is None or p['token']==raw]
            selected=[p for p in population if w['start']<=p['date']<=w['end']]
            days=defaultdict(list)
            for p in selected: days[p['date']].append(p)
            comparisons={}
            for horizon in (7,28,90,365):
                through=date.fromisoformat(w['end']);current=(through-timedelta(days=horizon-1)).isoformat()
                previous=(through-timedelta(days=2*horizon-1)).isoformat();previous_end=(through-timedelta(days=horizon)).isoformat()
                ready=complete and start<=previous and w['end']<=end
                comparisons[str(horizon)]=dict(ready=ready,currentFrom=current,currentThrough=w['end'],previousFrom=previous,previousThrough=previous_end,
                    current=aggregate([p for p in population if current<=p['date']<=w['end']]) if ready else None,
                    previous=aggregate([p for p in population if previous<=p['date']<=previous_end]) if ready else None)
            cells.append(dict(token=token,**aggregate(selected),series=[dict(period=d,**aggregate(g)) for d,g in sorted(days.items())],comparisons=comparisons))
        out.append(dict(id=w['id'],cells=cells))
    return dict(version=1,method='public-client-hostname-v1',evidence='model-inferred',confidence='unverified-memo',historicalValidity='unverified',
        registryDigest=sha(canonical(registry)),usdDecimals=usd_decimals,clients=clients,windows=out)
