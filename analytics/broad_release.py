"""Private SQLMesh facts to a provisional broad aggregate. No network access."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import json
from pathlib import Path
import shutil

from analytics.catalog import canonical, sha, validate_catalog
from analytics.client_registry import resolve_client
from analytics.reviewed import service
from analytics.public_site import public_aggregates, ASSETS, ROOT
from analytics.tokens import approved_tokens, DEFAULT_REGISTRY

UTC = timezone.utc
SELECTION = 'All native Tempo MPP v1 tokens and all fingerprints'
HOUR = timedelta(hours=1)


def stamp(t):
    return t.astimezone(UTC).isoformat().replace('+00:00','Z')


def projection(db, first, through, *, now=None):
    """Require a contiguous half-open range of closed, fully replayed UTC hours."""
    now = now or datetime.now(UTC)
    if (first >= through or through > now or through-first > timedelta(days=30) or
        any(t.utcoffset()!=timedelta(0) or t.minute or t.second or t.microsecond for t in [first,through])):
        raise ValueError('Invalid closed-hour range')
    coverage = db.execute("""SELECT c.start_utc,c.end_utc,c.manifest_id,c.from_block,c.to_block,
           c.queried,c.discovered,c.verified,c.pending,c.observed_at,c.last_verified,s.revision
        FROM tempo.usage_coverage c JOIN raw.usage_sources s USING(manifest_id)
        WHERE c.scope='broad' AND c.start_utc>=? AND c.start_utc<? ORDER BY c.start_utc,c.from_block""",
        [first,through]).fetchall()
    days, by_hour, versions, times = defaultdict(list), defaultdict(list), {}, []
    for row in coverage:
        start,end,key,lo,hi,queried,n,v,p,observed,last,revision=row
        if not queried or n!=v or p or end!=start+HOUR:
            raise ValueError('Unqueried windows or pending receipts')
        by_hour[start].append((key,lo,hi))
        versions[key]=revision
        days[start.date().isoformat()].append(n)
        times.extend([observed,last or observed])
    current, previous = first, None
    while current<through:
        group=by_hour[current]
        if len({r[0] for r in group})!=1:
            raise ValueError('Missing or duplicate hour')
        for _,lo,hi in group:
            if previous is not None and lo!=previous+1:
                raise ValueError('Block gap or overlap')
            previous=hi
        current+=HOUR
    if max(times)>now:
        raise ValueError('Future evidence')
    requested=[]
    for date, counts in sorted(days.items()):
        midnight=datetime.fromisoformat(date).replace(tzinfo=UTC)
        begin=max(first,midnight)
        stop=min(through,midnight+timedelta(days=1))
        requested.append(dict(date=date,fromUtc=stamp(begin),untilUtc=stamp(stop),
            status='complete' if stop-begin==timedelta(days=1) else 'provisional',
            windowsRequested=len(counts),windowsQueried=len(counts),windowsComplete=len(counts),
            candidatesDiscovered=sum(counts),receiptsVerified=sum(counts),receiptsPending=0))
    totals={k:sum(day[k] for day in requested) for k in ('windowsRequested','windowsQueried',
            'windowsComplete','candidatesDiscovered','receiptsVerified','receiptsPending')}
    catalog_json,token_digest,token_json=db.execute('SELECT catalog_json,registry_digest,registry_json FROM raw.public_catalog_state').fetchone()
    catalog=validate_catalog(json.loads(catalog_json),as_of=now.isoformat())
    registry=json.loads(token_json)
    if registry!=json.loads(DEFAULT_REGISTRY.read_text()) or sha(canonical(registry))!=token_digest:
        raise ValueError('Token policy changed without restatement')
    metadata={c+':'+a:t for (c,a),t in approved_tokens(registry).items()}
    clients_json,client_digest=db.execute('SELECT registry_json,registry_digest FROM raw.public_client_state').fetchone()
    clients=json.loads(clients_json)
    if sha(canonical(clients))!=client_digest:
        raise ValueError('Client registry changed')
    client=lru_cache(None)(lambda fp:resolve_client(fp,clients))
    server=lru_cache(None)(lambda fp:service(catalog,fp,clients))
    facts = db.execute("""SELECT f.transfer_id,f.transaction_id,f.event_timestamp,f.payer,f.recipient,
        f.token,f.amount_atomic,f.client_fingerprint,f.client_key,f.service_key,f.usd_micro,
        f.catalog_digest,f.client_registry_digest
        FROM tempo.public_payment_facts f WHERE f.event_timestamp>=? AND f.event_timestamp<?""",
        [int(first.timestamp()),int(through.timestamp())]).fetchall()
    lookup={f[0]:f for f in facts}
    if len(lookup)!=len(facts):
        raise ValueError('Duplicate SQLMesh movement')
    # Independently reconstruct eligibility from replayed raw movements, not from the model's flags.
    rows=db.execute("""SELECT m.record FROM raw.usage_movements m
        JOIN raw.usage_candidates c USING(manifest_id,tx)
        JOIN raw.usage_windows w USING(manifest_id,from_block)
        WHERE w.scope='broad' AND w.start_utc>=? AND w.start_utc<? ORDER BY m.transfer_id""",[first,through]).fetchall()
    payments=[]
    for (record,) in rows:
        t=json.loads(record)
        a=t['attribution']
        if t['movement']!='transfer' or a['status']!='mpp-v1' or int(t['amountAtomic'])<=0 or t['payer']==t['recipient']:
            continue
        f=lookup.pop(t['id'],None)
        chain=t['chainId']+':'
        token=chain+t['token']
        meta=metadata.get(token,{})
        usd=int(t['amountAtomic'])*10**(6-meta['decimals']) if meta.get('usdPeg')=='1' else None
        fp=a.get('clientFingerprint')
        if f!=(t['id'],chain+t['transactionHash'],int(t['timestamp']),chain+t['payer'],chain+t['recipient'],
               token,int(t['amountAtomic']),fp,client(fp)['key'],server(a['serverFingerprint'])['key'],
               usd,catalog['snapshotSha256'],client_digest):
            raise ValueError('SQLMesh and independent evidence disagree')
        observed=datetime.fromtimestamp(f[2],UTC)
        payments.append(dict(id=f[0],transaction=f[1],payer=f[3],recipient=f[4],token=f[5],
            date=observed.date().isoformat(),timestamp=stamp(observed),amount=str(f[6]),
            clientFingerprint=f[7],serverFingerprint=a['serverFingerprint']))
    if lookup or not payments:
        raise ValueError('Unexpected or empty SQLMesh population')
    source = dict(schemaVersion=3,method='broad-hourly-v1',scope='native-mpp-v1-all-fingerprints',
        selection=SELECTION,manifestSha256=sha(canonical(versions)),updatedAt=stamp(max(times)),
        sourceKind='anonymous-public-rpc',tokenCount=len({p['token'] for p in payments}),fingerprintCount=0,
        completeForDays=False,chainCompletenessVerified=False,candidateCountIsLowerBound=True,
        requestedDays=requested,totals=totals)
    synthetic,=db.execute('SELECT synthetic FROM raw.usage_mode').fetchone()
    data=dict(schemaVersion=1,omitMinute=through-first>timedelta(days=1),synthetic=synthetic,clientRegistry=clients,payments=payments,
              coverage=dict(acquiredFrom=stamp(min(times)),acquiredThrough=stamp(max(times))))
    result=public_aggregates(data,catalog,now.isoformat(),True,True)
    result['coverage']['acquisition']=source
    result.update(schemaVersion=6,release='public-broad-usage-v6')
    all_cell=result['windows'][0]['cells'][0]
    if (all_cell['movements']!=len(facts) or all_cell['transactions']!=len({f[1] for f in facts}) or
        int(all_cell['amountAtomic'])*10**(6-result['tokens'][0]['decimals'])!=sum(int(f[10] or 0) for f in facts)):
        raise ValueError('Aggregate conservation failed')
    return result


def stage(home, data):
    content=canonical(data)
    key=sha(content)
    directory=Path(home)/'releases'/key
    directory.mkdir(parents=True,exist_ok=False)
    for name in ASSETS:
        shutil.copyfile(ROOT/'public-site'/name,directory/name)
    shutil.copyfile(ROOT/'overview.css',directory/'style.css')
    (directory/'public-data.json').write_bytes(content)
    return directory
