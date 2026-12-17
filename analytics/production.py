"""Private Usage warehouse. Replay discovery before SQLMesh, never fetch RPC here."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import subprocess
import tempfile

from analytics.backend import connect, table_count
from analytics.catalog import load_catalog, canonical, sha
from analytics.client_registry import resolve_client
from analytics.reviewed import production_registry, service
from analytics.schema import create_raw
from analytics.tokens import approved_tokens, DEFAULT_REGISTRY
from analytics.workflow import locked, mesh

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(Path(path).read_bytes())


def inventory(config):
    inputs = {}
    for group in config['groups']:
        store = Path(group['store'])
        index = read(store/'index.json')
        sources = []
        for root in group['roots']:
            for directory in sorted(Path(root).glob('????-??-??T??-campaign')):
                if group.get('only') and directory.name!=group['only']:
                    continue
                state = read(directory/'checkpoint.json')
                if not state['servingValid'] or not state['latestManifest']:
                    raise ValueError('Unfinished discovery hour')
                sources.append(dict(dir=str(directory), sha256=state['latestManifest']['sha256']))
        if (store/'retained.json').exists():
            sources.extend(read(store/'retained.json'))
        for source in sources:
            key = source['sha256']
            if key in inputs:
                raise ValueError('Duplicate input manifest')
            refs = index.get(key, {}).get('refs', [])
            reuse = source.get('reuse')
            inputs[key] = dict(dir=source['dir'], key=key, store=str(store), refs=refs, reuse=reuse,
                               revision=sha(canonical([key,refs,reuse and reuse['sha256']])))
        if set(index)-inputs.keys():
            raise ValueError('Missing indexed source')
    for plan in ([config['history']] if config.get('history') else []) + config.get('completedRanges',[]):
        history=Path(plan['root'])
        for directory in sorted(history.glob('????-??-??T??-campaign')):
            # The pilot supplement predates per-hour stores and is pinned separately.
            if directory.name==plan.get('pilot'):
                continue
            checkpoint=directory/'checkpoint.json'
            if not checkpoint.exists():
                continue
            state=read(checkpoint)
            if not state.get('servingValid') or not state.get('latestManifest'):
                continue
            key=state['latestManifest']['sha256']
            store=directory.with_name(directory.name+'-supplement')
            lookup=store/'index.json'
            refs=read(lookup).get(key,{}).get('refs',[]) if lookup.exists() else []
            if key in inputs:
                raise ValueError('Duplicate historical shard')
            inputs[key]=dict(dir=str(directory),key=key,store=str(store),refs=refs,
                             revision=sha(canonical([key,refs,None])))
    if not inputs:
        raise ValueError('No source manifests')
    return inputs


# Never infer JSON amounts as binary floats. Extract exact strings from original JSON.
TABLES = {
    'windows': ('window', "j->>'lo',j->>'hi',j->>'start',j->>'end',j->>'scope',j->>'queried',j->>'at',j->'review'"),
    'candidates': ('candidate', "j->>'tx',j->>'lo',j->'evidence'"),
    'receipts': ('receipt', "j->>'tx',j->>'origin',j->>'digest',j->>'at',j->'record'"),
    'blocks': ('block', "j->>'height',j->'record'"),
    'movements': ('movement', "j->>'id',j->>'tx',j->'record'"),
}


def ingest(home, db, config):
    inputs = inventory(config)
    synthetic = config['synthetic']
    if type(synthetic) is not bool:
        raise ValueError('Source mode required')
    if not table_count(db):
        create_raw(db)
        db.execute('INSERT INTO raw.usage_mode VALUES (?)', [synthetic])
    if not table_count(db,table='usage_mode') or db.execute('SELECT * FROM raw.usage_mode').fetchall()!=[(synthetic,)]:
        raise ValueError('Use a dedicated matching production warehouse')
    prior = dict(db.execute('SELECT manifest_id,revision FROM raw.usage_sources').fetchall())
    if prior.keys()-inputs.keys():
        raise ValueError('Pinned source removed or replaced')
    delta = [v for k,v in inputs.items() if v['revision']!=prior.get(k)]
    if not delta:
        return 0
    with tempfile.TemporaryDirectory(dir=home) as temp:
        plan, data = Path(temp)/'plan.json', Path(temp)/'records.ndjson'
        plan.write_text(json.dumps(dict(inputs=delta,synthetic=synthetic)))
        subprocess.run(['node',str(ROOT/'scripts/warehouse-source.mjs'),str(plan),str(data)],
                       check=True, timeout=900, cwd=ROOT)
        db.execute("CREATE TEMP TABLE incoming AS SELECT json AS j FROM read_json_objects(?,format='newline_delimited')",[str(data)])
        db.execute('BEGIN')
        try:
            db.execute("CREATE TEMP TABLE changed AS SELECT DISTINCT j->>'key' AS manifest_id FROM incoming")
            if db.execute('SELECT count(*) FROM changed').fetchone()[0]!=len(delta):
                raise ValueError('Missing source rows')
            # An older copy of the verifier cannot remove previously verified evidence.
            if db.execute("""SELECT count(*) FROM raw.usage_receipts r JOIN changed USING(manifest_id)
                ANTI JOIN (SELECT j->>'key' AS manifest_id,j->>'tx' AS tx,j->>'digest' AS snapshot_id
                           FROM incoming WHERE (j->>'kind')='receipt') i USING(manifest_id,tx,snapshot_id)""").fetchone()[0]:
                raise ValueError('Verified evidence regressed')
            for table,(kind,cols) in TABLES.items():
                db.execute(f'DELETE FROM raw.usage_{table} WHERE manifest_id IN (SELECT manifest_id FROM changed)')
                db.execute(f"""INSERT INTO raw.usage_{table} SELECT DISTINCT j->>'key',{cols}
                    FROM incoming WHERE (j->>'kind')=?""",[kind])
            db.executemany('INSERT OR REPLACE INTO raw.usage_sources VALUES (?,?,?)',
                           [(v['key'],v['revision'],synthetic) for v in delta])
            if db.execute("""SELECT count(*) FROM (SELECT c.tx FROM raw.usage_candidates c
                  JOIN raw.usage_windows w USING(manifest_id,from_block) WHERE w.scope='broad'
                  GROUP BY c.tx HAVING count(*)>1)""").fetchone()[0]:
                raise ValueError('Broad candidate overlap')
            db.execute('INSERT OR IGNORE INTO raw.calendar SELECT DISTINCT start_utc::DATE FROM raw.usage_windows')
            db.execute('COMMIT')
        except Exception:
            db.execute('ROLLBACK')
            raise
    return len(delta)


def mappings(db, catalog):
    clients,registry = production_registry(catalog),read(DEFAULT_REGISTRY)
    tokens = approved_tokens(registry)
    db.execute('BEGIN')
    try:
        db.execute('DELETE FROM raw.public_service_map')
        db.execute('DELETE FROM raw.public_client_map')
        db.execute('DELETE FROM raw.public_valuations')
        db.execute('INSERT OR REPLACE INTO raw.public_catalog_state VALUES (1,?,?,?)',
                   [json.dumps(catalog),sha(canonical(registry)),json.dumps(registry)])
        db.execute('INSERT OR REPLACE INTO raw.public_client_state VALUES (1,?,?)',
                   [json.dumps(clients),sha(canonical(clients))])
        for (chain,address), token in tokens.items():
            if token.get('usdPeg')=='1':
                if token['decimals']>6:
                    raise ValueError('Unsupported nominal scale')
                db.execute('INSERT INTO raw.public_valuations VALUES (?,?,?)',
                           [chain+':'+address,token['decimals'],token['usdBasis']])
        for field in ('client','server'):
            values = db.execute(f"""SELECT DISTINCT json_extract_string(record,'$.attribution.{field}Fingerprint')
                FROM raw.usage_movements WHERE json_extract_string(record,'$.attribution.status')='mpp-v1'""").fetchall()
            for (fp,) in values:
                if fp is None:
                    continue
                if field=='client':
                    r=resolve_client(fp,clients)
                    if fp in clients['reviewed']['client']:
                        r['label']=clients['reviewed']['client'][fp]['label']
                    db.execute('INSERT INTO raw.public_client_map VALUES (?,?,?,?,?,?)',
                               [fp,r['key'],r['label'],r['status'],r['source'],r['digest']])
                else:
                    r=service(catalog,fp,clients)
                    if fp in clients['reviewed']['service']:
                        r['label']=clients['reviewed']['service'][fp]['label']
                    db.execute('INSERT INTO raw.public_service_map VALUES (?,?,?,?,?)',
                               ['tempo-4217-'+fp,r['key'],r['label'],r['status'],catalog['snapshotSha256']])
        db.execute('COMMIT')
    except Exception:
        db.execute('ROLLBACK')
        raise


def build(home, config, release=False):
    with locked(home) as home:
        with connect(home) as db:
            changed = ingest(home,db,config)
            print('Raw manifests ingested',changed,flush=True)
            catalog=load_catalog(Path(config['catalog']))
            mappings(db,catalog)
            start,end=db.execute('SELECT min(event_date),max(event_date) FROM raw.calendar').fetchone()
        execution=(end+timedelta(days=1)).isoformat()
        with mesh(home) as ctx:
            ctx.plan('prod',execution_time=execution,no_prompts=True,auto_apply=True)
            ctx.plan('prod',start=start.isoformat(),end=end.isoformat(),execution_time=execution,
                     restate_models=['tempo.usage_movements','tempo.usage_coverage'],
                     no_prompts=True,auto_apply=True)
        with connect(home) as db:
            print(db.execute('SELECT scope,sum(discovered),sum(verified),sum(pending) FROM tempo.usage_coverage GROUP BY scope').fetchall())
            print(db.execute('SELECT count(*),count(DISTINCT transaction_id),count(usd_micro) FROM tempo.public_payment_facts').fetchall())
            from analytics.usage_report import report
            report(home,db)
            from analytics.cohort_adapter import refresh
            try:
                refresh(home, db, config["synthetic"])
            except Exception:
                # Private analysis must not interrupt the independent gross release.
                print("Private cohort refresh failed. Disregard prior results.", flush=True)
            if release:
                from analytics.broad_release import projection, stage
                if config['synthetic']:
                    raise ValueError('Cannot promote synthetic data')
                through=db.execute("SELECT max(end_utc) FROM tempo.usage_coverage WHERE scope='broad'").fetchone()[0]
                first=max(datetime.fromisoformat(config['cutover']),through-timedelta(days=7))
                while True:
                    try:
                        data=projection(db,first,through)
                        break
                    except ValueError as exc:
                        if str(exc) not in ('Public export byte budget exceeded','Public series row budget exceeded') or through-first<=timedelta(days=1):
                            raise
                        first=min(first+timedelta(days=1),through-timedelta(days=1))
                directory=stage(home,data)
                with (directory.parent/(directory.name+'.bundle')).open('xb') as out:
                    subprocess.run(['node',str(ROOT/'deploy/make-bundle.mjs'),str(directory)],stdout=out,check=True)
                verified=subprocess.check_output(['node',str(ROOT/'deploy/check-production.mjs'),out.name])
                if json.loads(verified)['digest']!=directory.name:
                    raise ValueError('Stage digest changed')
                pointer=home/'candidate.tmp'
                pointer.write_bytes(verified)
                pointer.replace(home/'candidate.json')
                print(verified.decode().strip())


if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    parser.add_argument('config',type=Path)
    parser.add_argument('--stage',action='store_true',help='Build and independently check a private release candidate')
    args=parser.parse_args()
    config=read(args.config)
    home=Path(config['home']).resolve()
    if not home.is_relative_to((ROOT/'.local').resolve()):
        parser.error('Warehouse must be private')
    build(home,config,args.stage)
