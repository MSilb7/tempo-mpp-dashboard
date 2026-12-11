"""Restate public memo attribution independently of private payment assertions."""
import argparse
import json
from pathlib import Path
from analytics.catalog import load_catalog, resolve, sha, canonical
from analytics.tokens import approved_tokens, DEFAULT_REGISTRY


def ensure_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS raw.public_service_map (
      service_id VARCHAR PRIMARY KEY, service_key VARCHAR NOT NULL, service_name VARCHAR NOT NULL,
      attribution_status VARCHAR NOT NULL, catalog_digest VARCHAR NOT NULL);
      CREATE TABLE IF NOT EXISTS raw.public_client_state (singleton INTEGER PRIMARY KEY, registry_json VARCHAR NOT NULL, registry_digest VARCHAR NOT NULL);
      CREATE TABLE IF NOT EXISTS raw.public_client_map (
      client_fingerprint VARCHAR PRIMARY KEY, client_key VARCHAR NOT NULL, client_name VARCHAR NOT NULL,
      client_status VARCHAR NOT NULL, client_source VARCHAR, client_registry_digest VARCHAR NOT NULL);
      CREATE TABLE IF NOT EXISTS raw.public_valuations (
      token VARCHAR PRIMARY KEY, decimals INTEGER NOT NULL, usd_basis VARCHAR NOT NULL);
      CREATE TABLE IF NOT EXISTS raw.public_catalog_state (
      singleton INTEGER PRIMARY KEY, catalog_json VARCHAR NOT NULL, registry_digest VARCHAR NOT NULL, registry_json VARCHAR NOT NULL);
    ''')
    from analytics.client_registry import load_registry
    registry = load_registry()
    db.execute('INSERT INTO raw.public_client_state SELECT 1,?,? WHERE NOT EXISTS (SELECT 1 FROM raw.public_client_state)',[json.dumps(registry),sha(canonical(registry))])


def refresh_mappings(db):
    """Resolve newly ingested fingerprints using the pinned, approved catalog."""
    from analytics.client_registry import refresh
    refresh(db)
    row = db.execute('SELECT catalog_json FROM raw.public_catalog_state WHERE singleton=1').fetchone()
    if row is None:
        return
    catalog = json.loads(row[0])
    db.execute('DELETE FROM raw.public_service_map')
    for (key,) in db.execute('SELECT DISTINCT service_id FROM raw.transfers').fetchall():
        result = resolve(catalog, key.rsplit('-', 1)[-1])
        db.execute('INSERT INTO raw.public_service_map VALUES (?,?,?,?,?)',
                   [key, result['key'], result['label'], result['status'], catalog['snapshotSha256']])


def apply_catalog(home, catalog_home):
    from analytics.workflow import locked, connect, is_snapshot_store
    from analytics.snapshots import build_pending
    from analytics.attribution import prepare_snapshot
    catalog = load_catalog(catalog_home)
    registry = json.loads(DEFAULT_REGISTRY.read_text())
    tokens = approved_tokens(registry)
    if any(t.get('usdPeg') == '1' and t['decimals'] > 6 for t in tokens.values()):
        raise ValueError('Public SQLMesh micro-USD valuation supports at most six token decimals; extend exact scale before applying this registry')
    with locked(home) as home:
        with connect(home) as db:
            if not is_snapshot_store(db):
                raise ValueError('Public attribution requires an isolated snapshot warehouse')
            prepare_snapshot(db)
            db.execute('BEGIN')
            try:
                db.execute('DELETE FROM raw.public_valuations')
                for (chain,address),token in tokens.items():
                    if token.get('usdPeg') == '1' and token['decimals'] <= 6:
                        db.execute('INSERT INTO raw.public_valuations VALUES (?,?,?)',
                                   [chain+':'+address,token['decimals'],token['usdBasis']])
                db.execute('INSERT OR REPLACE INTO raw.public_catalog_state VALUES (1,?,?,?)',
                           [json.dumps(catalog,sort_keys=True),sha(canonical(registry)),json.dumps(registry,sort_keys=True)])
                from analytics.client_registry import load_registry
                registry_clients = load_registry()
                db.execute('UPDATE raw.public_client_state SET registry_json=?,registry_digest=?',[json.dumps(registry_clients),sha(canonical(registry_clients))])
                refresh_mappings(db)
                db.execute('UPDATE raw.attribution_state SET built=false')
                db.execute('COMMIT')
            except Exception:
                db.execute('ROLLBACK'); raise
        return build_pending(home)


def publication(db, rows):
    state = db.execute('SELECT catalog_json,registry_digest,registry_json FROM raw.public_catalog_state WHERE singleton=1').fetchone()
    if state is None:
        return None
    client_state = db.execute('SELECT registry_json,registry_digest FROM raw.public_client_state WHERE singleton=1').fetchone()
    return dict(client_registry=json.loads(client_state[0]),client_registry_digest=client_state[1],catalog=json.loads(state[0]), registry_digest=state[1], registry=json.loads(state[2]),
                population='positive-mpp-v1-tagged-transfers-excluding-self-transfers',
                usd_unit='micro-USD; nominal reviewed peg or credit face value',
                facts=rows(db, 'SELECT * FROM tempo.public_payment_facts ORDER BY transfer_id'),
                daily=rows(db, 'SELECT * FROM tempo.public_daily_tool_metrics ORDER BY event_date,token,service_key'),
                edges=rows(db, 'SELECT * FROM tempo.public_daily_client_server_metrics ORDER BY event_date,token,client_key,service_key'),
                clients=rows(db, 'SELECT * FROM tempo.public_daily_client_metrics ORDER BY event_date,token,client_key'))


def audit(db):
    # Independent Python reconstruction catches swapped labels/amounts even when
    # additive totals and the downstream aggregate agree with each other.
    state = db.execute('SELECT catalog_json,registry_digest,registry_json FROM raw.public_catalog_state WHERE singleton=1').fetchone()
    catalog, tokens = None, {}
    if state:
        from analytics.catalog import validate_catalog
        catalog = validate_catalog(json.loads(state[0]), check_freshness=False)
        registry = json.loads(state[2])
        if sha(canonical(registry)) != state[1]:
            raise ValueError('Public valuation registry digest mismatch')
        tokens = {chain+':'+address: t for (chain,address),t in approved_tokens(registry).items()}
    expected = []
    for row in db.execute('SELECT t.transfer_id,t.event_date,t.token,t.amount_atomic,t.payer,c.recipient,c.transaction_id,c.event_timestamp,t.synthetic,t.client_fingerprint,t.service_id FROM raw.transfers t JOIN raw.payment_context c USING(transfer_id) WHERE t.payer<>c.recipient ORDER BY transfer_id').fetchall():
        result = resolve(catalog, row[-1].rsplit('-',1)[-1]) if catalog else dict(key='unknown',label='Unknown service',status='unknown')
        token = tokens.get(row[2], {})
        valued = token.get('usdPeg') == '1' and token.get('decimals', 255) <= 6
        expected.append(row[:-1] + (result['key'],result['label'],result['status'],
            catalog['snapshotSha256'] if catalog else None,'model-inferred','unverified-memo','unverified',
            token['usdBasis'] if valued else None,
            int(row[3]) * 10**(6-token['decimals']) if valued else None))
    actual = db.execute('SELECT transfer_id,event_date,token,amount_atomic,payer,recipient,transaction_id,event_timestamp,synthetic,client_fingerprint,service_key,service_name,attribution_status,catalog_digest,evidence_basis,confidence,historical_validity,usd_basis,usd_micro FROM tempo.public_payment_facts ORDER BY transfer_id').fetchall()
    if actual != expected:
        raise ValueError('Public payment identity/attribution/valuation audit failed')
    from analytics.client_registry import resolve_client
    registry_clients = json.loads(db.execute('SELECT registry_json FROM raw.public_client_state WHERE singleton=1').fetchone()[0])
    for fp,key,name,status,source,digest in db.execute('SELECT client_fingerprint,client_key,client_name,client_status,client_source,client_registry_digest FROM tempo.public_payment_facts').fetchall():
        r = resolve_client(fp,registry_clients)
        if (key,name,status,source,digest) != (r['key'],r['label'],r['status'],r['source'],r['digest']):
            raise ValueError('Public client identity/provenance audit failed')
    dims = 'event_date,token,client_key,service_key'
    expected_edges = db.execute(f"SELECT {dims},count(*),count(DISTINCT transaction_id),count(DISTINCT payer),sum(amount_atomic),coalesce(sum(usd_micro),0),count(*) FILTER(WHERE usd_micro IS NULL),count(DISTINCT client_fingerprint),'model-inferred','unverified-memo' FROM tempo.public_payment_facts GROUP BY {dims} ORDER BY {dims}").fetchall()
    actual_edges = db.execute(f'SELECT {dims},movements,transactions,payers,amount_atomic,usd_micro,unvalued,client_fingerprints,evidence_basis,confidence FROM tempo.public_daily_client_server_metrics ORDER BY {dims}').fetchall()
    if expected_edges != actual_edges:
        raise ValueError('Public client/server edge audit failed')
    client_dims = 'event_date,token,client_key,client_name,client_status,client_source,client_registry_digest'
    client_values = "count(*),count(DISTINCT transaction_id),count(DISTINCT payer),count(DISTINCT service_key) FILTER(WHERE attribution_status='resolved'),sum(amount_atomic),coalesce(sum(usd_micro),0),count(*) FILTER(WHERE usd_micro IS NULL),'model-inferred','unverified-memo','unverified'"
    expected_clients = db.execute(f'SELECT {client_dims},{client_values} FROM tempo.public_payment_facts GROUP BY {client_dims} ORDER BY event_date,token,client_key').fetchall()
    actual_clients = db.execute(f'SELECT {client_dims},movements,transactions,payers,resolved_services,amount_atomic,usd_micro,unvalued,evidence_basis,confidence,historical_validity FROM tempo.public_daily_client_metrics ORDER BY event_date,token,client_key').fetchall()
    if expected_clients != actual_clients:
        raise ValueError('Public client aggregate/provenance audit failed')
    # Amount/movement conservation is additive; distinct transactions are not.
    source = db.execute('''SELECT count(*),coalesce(sum(t.amount_atomic),0)
        FROM raw.transfers t JOIN raw.payment_context c USING(transfer_id)
        WHERE t.payer<>c.recipient''').fetchone()
    result = db.execute('SELECT count(*),coalesce(sum(amount_atomic),0) FROM tempo.public_payment_facts').fetchone()
    if source != result:
        raise ValueError('Public payment population conservation failed')
    dimensions = 'event_date,token,service_key,service_name,attribution_status,catalog_digest,evidence_basis,confidence,historical_validity,usd_basis'
    expected_daily = db.execute(f"""SELECT {dimensions},count(*),sum(amount_atomic),
        count(DISTINCT transaction_id),count(DISTINCT payer),count(DISTINCT recipient),
        coalesce(sum(usd_micro),0),count(*) FILTER(WHERE usd_micro IS NULL)
        FROM tempo.public_payment_facts GROUP BY {dimensions}
        ORDER BY event_date,token,service_key""").fetchall()
    actual_daily = db.execute(f"""SELECT {dimensions},movements,amount_atomic,transactions,payers,recipients,usd_micro,unvalued
        FROM tempo.public_daily_tool_metrics ORDER BY event_date,token,service_key""").fetchall()
    if actual_daily != expected_daily:
        raise ValueError('Public tool daily metrics/provenance audit failed')


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--home',type=Path,required=True)
    parser.add_argument('--catalog-home',type=Path,required=True)
    args=parser.parse_args()
    print(json.dumps({'publication':apply_catalog(args.home,args.catalog_home)}))
