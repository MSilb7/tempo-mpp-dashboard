"""Offline daily replay. Build private Parquet facts and an aggregate-only hourly index."""
from datetime import datetime, timezone
from pathlib import Path
import gzip
import hashlib
import json
import os
import duckdb

from analytics.archive_runner import HOME, ROOT, H, CUT, FIRST, write
from analytics.schema import create_raw
from analytics.production import mappings, TABLES
from analytics.catalog import load_catalog
from analytics.edge_policy import policy

def digest(b):
    return hashlib.sha256(b).hexdigest()


def encode(value):
    return json.dumps(value, separators=(',', ':'), ensure_ascii=False).encode()


def utc(at):
    return datetime.fromtimestamp(at/1000, timezone.utc)


def replay(directory):
    at = int(directory.name)
    def raw(name):
        return gzip.decompress((directory/(str(name)+'.gz')).read_bytes())
    marker = json.loads((directory/'complete.json').read_bytes())
    discovery = raw('discovery')
    d = json.loads(discovery)
    h = json.loads(raw('facts'))
    if at != d['at'] or at != h['at'] or at != marker['at'] or not FIRST <= at < CUT or at % H:
        raise ValueError('Hour mismatch')
    key = marker['manifest']
    candidates = []
    lo = d['lo']
    for w in d['windows']:
        if lo != w['fromBlock'] or w['toBlock'] < lo or 'review' not in w:
            raise ValueError('Incomplete broad discovery')
        yield dict(kind='window',key=key,lo=lo,hi=w['toBlock'],start=utc(at).isoformat(),
                   end=utc(at+H).isoformat(),scope='broad',queried=True,at=d['observed'],review=w['review'])
        for c in w['candidates']:
            candidates.append(c['transactionHash'])
            yield dict(kind='candidate',key=key,lo=lo,tx=c['transactionHash'],evidence=c['evidence'])
        lo = w['toBlock']+1
    if (lo != d['hi']+1 or not d['windows'] or len(candidates) != h['count']
            or len(set(candidates)) != len(candidates) or (h['lo'],h['hi']) != (d['lo'],d['hi'])):
        raise ValueError('Bad discovery coverage')
    refs = []
    for i in range(0,len(candidates),100):
        body = raw(i)
        refs.append(digest(body))
        s = json.loads(body)
        receipts = s['rawEvidence']['receipts']
        txs = candidates[i:i+100]
        if (s['synthetic'] is not False or s['chainId']!='4217'
                or [r['transactionHash'].lower() for r in receipts] != txs):
            raise ValueError('Receipt coverage')
        for tx,r in zip(txs,receipts):
            yield dict(kind='receipt',key=key,tx=tx,origin='archive',at=s['acquiredAt'],digest=refs[-1],record=r)
        for b in s['rawEvidence']['blocks']:
            yield dict(kind='block',key=key,height=b['number'],record=b)
        for m in s['transfers']:
            if m['transactionHash'] not in txs or int(m['timestamp'])//3600*H != at:
                raise ValueError('Out-of-range movement')
            yield dict(kind='movement',key=key,id=m['id'],tx=m['transactionHash'],record=m)
    if digest(encode([digest(discovery),refs])) != key or key != h['manifest']:
        raise ValueError('Evidence digest mismatch')


def models(db):
    # Use the actual SQLMesh SELECT bodies. Refuse a change in the supported model layout.
    db.execute('CREATE SCHEMA tempo')
    for name in ('usage_movements','usage_coverage','public_payment_facts'):
        source = (ROOT/'analytics/models'/f'{name}.sql').read_text()
        header,sql = source.split(';',1)
        if 'name tempo.'+name+',' not in header or 'kind FULL' not in header:
            raise ValueError('Unsupported SQLMesh model')
        db.execute(f'CREATE TABLE tempo.{name} AS '+sql)


def check_hours(rows):
    prior = None
    for at,lo,hi,windows,count,moves,txs,unknown,usd in rows:
        if (not FIRST <= at < CUT or at % H or hi < lo or lo < 1 or windows < 1 or count < 0
            or not 0 <= txs <= min(count,moves) or not 0 <= unknown <= moves
            or not usd.isdecimal() or prior and (at <= prior[0] or lo <= prior[2]
            or at == prior[0]+H and lo != prior[2]+1)):
            raise ValueError('Invalid hour, duplicate or discontinuous block range')
        prior = (at,lo,hi)


def summarize(db):
    rows=db.execute("""
      WITH hours AS (SELECT epoch_ms(start_utc) AS at_ms,min(from_block) lo,max(to_block) hi,
        count(*) AS n,sum(discovered) AS receipts, sum(pending) AS pending
        FROM tempo.usage_coverage WHERE scope='broad' GROUP BY 1),
      payments AS (SELECT (event_timestamp//3600)*3600000 AS at_ms,count(*) moves,
        count(distinct transaction_id) txs,count(*)-count(usd_micro) unvalued,sum(usd_micro) usd
        FROM tempo.public_payment_facts GROUP BY 1)
      SELECT at_ms,lo,hi,n,receipts,coalesce(moves,0),coalesce(txs,0),coalesce(unvalued,0),
             CAST(coalesce(usd,0) AS VARCHAR),pending
      FROM hours FULL JOIN payments USING(at_ms) ORDER BY 1""").fetchall()
    if not rows or any(r[-1]!=0 for r in rows):
        raise ValueError('Pending receipts')
    result=[list(r[:-1]) for r in rows]
    check_hours(result)
    return result


def compact(paths, catalog, dest):
    """One UTC day at a time. Pin raw evidence, mapping version and SQL for restatements."""
    from tempfile import TemporaryDirectory
    dates = {utc(int(p.name)).date().isoformat() for p in paths}
    if len(dates)!=1:
        raise ValueError('Expected a single day')
    day = dest/('date='+dates.pop())
    day.mkdir(parents=True, exist_ok=True)
    identity = digest(encode([policy(catalog),[json.loads((p/'complete.json').read_bytes())['manifest'] for p in paths],
        [(ROOT/'analytics/models'/f'{n}.sql').read_text() for n in ('usage_coverage','usage_movements','public_payment_facts')]]))
    parquet = day/(identity+'.parquet')
    meta = day/(identity+'.json')
    if meta.exists():
        previous = json.loads(meta.read_bytes())
        if digest(parquet.read_bytes()) != previous['sha256']:
            raise ValueError('Damaged Parquet file')
        return previous['hours']
    with TemporaryDirectory(dir=day) as tmp, duckdb.connect(config={'threads':1,'memory_limit':'384MB'}) as db:
        db.execute("SET TimeZone='UTC'")
        db.execute("SET temp_directory=?",[tmp])
        create_raw(db)
        file = Path(tmp)/'source.ndjson'
        with file.open('wb') as out:
            for directory in paths:
                for row in replay(directory):
                    out.write(encode(row)+b'\n')
        db.execute("CREATE TEMP VIEW incoming AS SELECT json AS j FROM read_json_objects('"+
                   str(file).replace("'","''")+"',format='newline_delimited')")
        for table,(kind,cols) in TABLES.items():
            db.execute(f"""INSERT INTO raw.usage_{table} SELECT DISTINCT j->>'key',{cols}
                FROM incoming WHERE (j->>'kind')=?""",[kind])
        db.execute("INSERT INTO raw.usage_sources SELECT DISTINCT manifest_id,manifest_id,false FROM raw.usage_windows")
        mappings(db,catalog)
        models(db)
        hours = summarize(db)
        if [h[0] for h in hours]!=[int(p.name) for p in paths]:
            raise ValueError('Missing hours')
        if db.execute('SELECT count(*)-count(distinct transfer_id) FROM tempo.public_payment_facts').fetchone()[0]:
            raise ValueError('Duplicate payment')
        for directory, row in zip(paths,hours):
            h=json.loads(gzip.decompress((directory/'facts.gz').read_bytes()))
            actual=db.execute("""SELECT transfer_id,transaction_id,payer,recipient,token,amount_atomic::varchar,
                event_timestamp,client_fingerprint,service_id FROM tempo.usage_movements
                WHERE exclusion_reason IS NULL AND start_utc=? ORDER BY transfer_id""",[utc(row[0])]).fetchall()
            expected=sorted((p['id'],'4217:'+p['tx'],'4217:'+p['payer'],'4217:'+p['recipient'],
                 '4217:'+p['token'],p['amount'],int(p['timestamp']),p.get('fp'),
                 'tempo-4217-'+p['server'] if p.get('server') else None) for p in h['rows'])
            if actual!=expected or len(expected)!=row[5]:
                raise ValueError('Worker and SQLMesh eligibility disagree')
        output=Path(tmp)/'facts.parquet'
        db.execute("""COPY (SELECT * FROM tempo.public_payment_facts ORDER BY event_timestamp,transfer_id)
                      TO ? (FORMAT PARQUET, COMPRESSION ZSTD)""",[str(output)])
        if db.execute("""SELECT count(*) FROM ((SELECT * FROM tempo.public_payment_facts EXCEPT ALL SELECT * FROM read_parquet(?, hive_partitioning=false))
            UNION ALL (SELECT * FROM read_parquet(?, hive_partitioning=false) EXCEPT ALL SELECT * FROM tempo.public_payment_facts))""",
            [str(output),str(output)]).fetchone()[0]:
            raise ValueError('Parquet roundtrip mismatch')
        os.replace(output,parquet)
        write(meta,dict(hours=hours,sha256=digest(parquet.read_bytes())))
        return hours


def prior_hours(database, catalog):
    with duckdb.connect(str(database),read_only=True,config={'threads':1,'memory_limit':'384MB'}) as db:
        if db.execute("SELECT distinct synthetic FROM raw.usage_sources").fetchall()!=[(False,)]:
            raise ValueError('Live sources only')
        if db.execute("SELECT count(*) FROM raw.transfers").fetchone()[0]:
            raise ValueError('Separate other sources')
        if db.execute("SELECT count(*) FROM raw.usage_windows WHERE scope='broad' AND NOT queried").fetchone()[0]:
            raise ValueError('Unqueried prior window')
        # Require the same approved maps when restating previously acquired broad data.
        old = json.loads(db.execute('SELECT catalog_json FROM raw.public_catalog_state').fetchone()[0])
        if old['sourceSha256']!=catalog['sourceSha256']:
            raise ValueError('Restate prior SQLMesh warehouse with the reviewed catalog first')
        if db.execute('SELECT registry_digest FROM raw.public_client_state').fetchone()[0]!=policy(catalog)['registryDigest']:
            raise ValueError('Restate prior client registry')
        return summarize(db)


def build(root, catalog, prior=None):
    from itertools import groupby
    partitions = sorted(p.parent for p in (root/'hours').glob('*/complete.json'))
    hours = prior_hours(prior,catalog) if prior else []
    for _,group in groupby(partitions,key=lambda p:utc(int(p.name)).date()):
        hours.extend(compact(list(group),catalog,root/'facts'))
    hours.sort()
    check_hours(hours)
    if not hours:
        raise ValueError('Empty archive')
    manifest = dict(version=1,policy=policy_digest(catalog),hours=hours)
    key = digest(encode(manifest))
    dest=root/'indexes'
    dest.mkdir(exist_ok=True)
    write(dest/(key+'.json'),manifest)
    write(root/'history.json',manifest)
    print(len(hours),'audited hours',sum(row[5] for row in hours),'payments',key)
    return manifest


def policy_digest(catalog):
    p = policy(catalog)
    return digest(json.dumps([p['sourceHash'],p['historyRegistryDigest'],p['tokens']],sort_keys=True,separators=(',',':'),ensure_ascii=False).encode())


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog',type=Path,required=True)
    parser.add_argument('--prior',type=Path)
    args=parser.parse_args()
    os.umask(0o077)
    HOME.mkdir(exist_ok=True,parents=True)
    build(HOME,load_catalog(args.catalog),args.prior)
