"""Movement-specific role/tool assertions and additive snapshot schema migration.

No network or automatic funding inference. Caller-submitted evidence is retained,
not authenticated. Corrections explicitly supersede one active assertion.
"""
import json
import re
from datetime import datetime, timezone

ROLES = {'funding', 'customer_charge', 'provider_settlement', 'refund', 'internal', 'fee'}
EVIDENCE = {'user-reported', 'operator-reported', 'model-inferred'}


def ensure_schema(db):
    from analytics.schema import ensure_usage
    ensure_usage(db)
    db.execute("""
      CREATE TABLE IF NOT EXISTS raw.payment_context (
        transfer_id VARCHAR PRIMARY KEY, transaction_id VARCHAR NOT NULL,
        recipient VARCHAR NOT NULL, event_timestamp BIGINT NOT NULL,
        block_number BIGINT NOT NULL, log_index BIGINT NOT NULL);
      CREATE TABLE IF NOT EXISTS raw.payment_assertions (
        assertion_id VARCHAR PRIMARY KEY, transfer_id VARCHAR NOT NULL,
        attribute VARCHAR NOT NULL, value VARCHAR, recorded_at TIMESTAMPTZ NOT NULL,
        evidence_level VARCHAR NOT NULL, confidence VARCHAR NOT NULL, source VARCHAR NOT NULL,
        supersedes_id VARCHAR UNIQUE, synthetic BOOLEAN NOT NULL, payload VARCHAR NOT NULL,
        status VARCHAR NOT NULL, publication_id VARCHAR);
      CREATE TABLE IF NOT EXISTS raw.attribution_state (version INTEGER PRIMARY KEY, built BOOLEAN NOT NULL);
      INSERT OR IGNORE INTO raw.attribution_state VALUES (1,false);
    """)

    from analytics.public_metrics import ensure_schema as ensure_public
    ensure_public(db)
    from analytics.funding_workflow import ensure_schema as ensure_funding
    ensure_funding(db)

def prepare_snapshot(db):
    """Add context for old/new snapshots; never overwrite a retained context row."""
    ensure_schema(db)
    for key, record in db.execute('SELECT transfer_id,record FROM raw.movements WHERE included').fetchall():
        t = json.loads(record)
        db.execute('INSERT OR IGNORE INTO raw.payment_context VALUES (?,?,?,?,?,?)',
            [key, f"{t['chainId']}:{t['transactionHash']}", f"{t['chainId']}:{t['recipient']}",
             int(t['timestamp']), int(t['blockNumber']), int(t['logIndex'])])


def validate_assertion(a):
    fields = {'assertion_id','transfer_id','attribute','value','recorded_at','evidence_level',
              'confidence','source','supersedes_id','synthetic'}
    if not isinstance(a, dict) or set(a) != fields:
        raise ValueError('Assertion requires exactly the documented fields')
    for field in ('assertion_id','supersedes_id'):
        if field == 'supersedes_id' and a[field] is None:
            continue
        if not isinstance(a[field], str) or not re.fullmatch(r'[a-z0-9_-]{1,100}', a[field]):
            raise ValueError('Invalid assertion identity')
    if not isinstance(a['transfer_id'], str) or not re.fullmatch(r'[1-9][0-9]*:0x[0-9a-f]{64}:(0|[1-9][0-9]*)', a['transfer_id']):
        raise ValueError('Expected canonical movement identity')
    if a['attribute'] not in ('role','tool') or a['evidence_level'] not in EVIDENCE:
        raise ValueError('Unsupported attribute or evidence level')
    if type(a['synthetic']) is not bool:
        raise ValueError('Explicit source mode required')
    if a['confidence'] not in ('reported','low','medium','high') or (a['evidence_level']=='model-inferred') != (a['confidence']!='reported'):
        raise ValueError('Reported and inferred confidence must remain distinct')
    v = a['value']
    if v is None:
        if a['supersedes_id'] is None:
            raise ValueError('Retraction must supersede an active assertion')
    elif not isinstance(v, str) or not re.fullmatch(r'[a-z0-9_-]{1,100}', v) or v=='unknown' or (a['attribute']=='role' and v not in ROLES):
        raise ValueError('Invalid role/tool value; unknown is reserved')
    if not isinstance(a['source'], str) or not a['source'].strip() or len(a['source'])>2000:
        raise ValueError('Evidence source required')
    at = datetime.fromisoformat(a['recorded_at'].replace('Z','+00:00'))
    if at.utcoffset() is None:
        raise ValueError('Recording timestamp requires timezone')
    return at.astimezone(timezone.utc)


def enqueue_assertions(db, assertions):
    if not isinstance(assertions, list) or not 1 <= len(assertions) <= 1000:
        raise ValueError('Submit 1–1000 assertions')
    mode = db.execute('SELECT synthetic FROM raw.store').fetchone()[0]
    # One transaction for the whole submission, including a correction chain.
    db.execute('BEGIN')
    try:
        for a in assertions:
            at = validate_assertion(a)
            payload = json.dumps(a, sort_keys=True)
            previous = db.execute('SELECT payload FROM raw.payment_assertions WHERE assertion_id=?', [a['assertion_id']]).fetchone()
            if previous:
                if previous[0] != payload:
                    raise ValueError('Assertion ID already exists with different content')
                continue
            if a['synthetic'] != mode:
                raise ValueError('Cannot mix live and synthetic assertions')
            if not db.execute('SELECT 1 FROM raw.transfers WHERE transfer_id=?', [a['transfer_id']]).fetchone():
                raise ValueError('Assertion requires an imported eligible MPP movement')
            active = db.execute('''SELECT a.assertion_id,a.recorded_at FROM raw.payment_assertions a
              WHERE a.transfer_id=? AND a.attribute=? AND NOT EXISTS
              (SELECT 1 FROM raw.payment_assertions n WHERE n.supersedes_id=a.assertion_id)''',
              [a['transfer_id'],a['attribute']]).fetchall()
            if len(active)>1 or (active[0][0] if active else None) != a['supersedes_id']:
                raise ValueError('Explicit supersession of the active assertion required')
            if active and at < active[0][1]:
                raise ValueError('Correction cannot precede its predecessor recording time')
            db.execute('INSERT INTO raw.payment_assertions VALUES (?,?,?,?,?,?,?,?,?,?,?,\'pending\',NULL)',
                [a[k] for k in ('assertion_id','transfer_id','attribute','value','recorded_at','evidence_level',
                 'confidence','source','supersedes_id','synthetic')] + [payload])
        db.execute('COMMIT')
    except Exception:
        db.execute('ROLLBACK')
        raise


def ingest_assertions(home, assertions):
    from analytics.workflow import locked, connect, is_snapshot_store
    from analytics.snapshots import build_pending
    with locked(home) as home:
        with connect(home) as db:
            if not is_snapshot_store(db):
                raise ValueError('Payment attribution requires a snapshot warehouse')
            prepare_snapshot(db)
            enqueue_assertions(db, assertions)
        return build_pending(home)
