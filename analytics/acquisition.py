"""Offline campaign evidence binding and publication-level acquisition audit.

A campaign manifest is an acquisition assertion, never proof that an RPC returned
all chain logs. Public summaries count requests and verified selected receipts.
"""
import argparse
import hashlib
import json
from datetime import date, datetime
from pathlib import Path
import re
import subprocess
import sys

from analytics.backend import table_count

ROOT = Path(__file__).resolve().parents[1]
SELECTION = 'MPP v1 server OR client fingerprint match; unauthenticated declarations, not project membership'
ALL_NATIVE = 'native-mpp-v1-all-fingerprints'
ALL_SELECTION = 'Native TIP-20 MPP v1 across all fingerprints; observed token count, no identity filter'
COUNTS = ('windowsRequested', 'windowsQueried', 'windowsComplete', 'candidatesDiscovered', 'receiptsVerified', 'receiptsPending')
SHA = re.compile(r'[0-9a-f]{64}')
MAX_MANIFEST_BYTES = 32 * 1024 * 1024


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'))


def _object(value, keys):
    if not isinstance(value, dict) or set(value) != set(keys):
        raise ValueError('Unsupported acquisition summary fields')


def validate_public_acquisition(summary, *, _union=False):
    if isinstance(summary,dict) and summary.get("schemaVersion")==2:
        from analytics.composition import validate_summary
        return validate_summary(summary)
    _object(summary, ['schemaVersion', 'method', 'manifestSha256', 'updatedAt', 'sourceKind', 'tokenCount',
        'fingerprintCount', 'requestedDays', 'totals', 'scope', 'selection', 'completeForDays',
        'chainCompletenessVerified', 'candidateCountIsLowerBound'])
    fixed = dict(schemaVersion=1, method='bounded-memo-campaign-v1', sourceKind='anonymous-public-rpc',
        scope='memo-selected-receipts', selection=SELECTION, completeForDays=False,
        chainCompletenessVerified=False, candidateCountIsLowerBound=True)
    broad = summary['scope'] == ALL_NATIVE
    if broad:
        fixed.update(scope=ALL_NATIVE, selection=ALL_SELECTION)
    if any(type(summary[k]) is not type(v) or summary[k] != v for k,v in fixed.items()):
        raise ValueError('Unsupported acquisition semantics')
    if not isinstance(summary['manifestSha256'], str) or not SHA.fullmatch(summary['manifestSha256']):
        raise ValueError('Invalid acquisition manifest digest')
    try:
        observed = datetime.fromisoformat(summary['updatedAt'].replace('Z', '+00:00'))
        if observed.utcoffset() is None:
            raise ValueError('Missing timezone')
    except (AttributeError, TypeError, ValueError):
        raise ValueError('Invalid acquisition update time') from None
    for key in ['tokenCount', 'fingerprintCount']:
        lo, hi = (0, 0 if key == 'fingerprintCount' else 2**53-1) if broad else (1, 20)
        if type(summary[key]) is not int or not lo <= summary[key] <= hi:
            raise ValueError('Invalid acquisition selection count')
    days = summary['requestedDays']
    if not isinstance(days, list) or not 1 <= len(days) <= 31:
        raise ValueError('Invalid acquisition requested days')
    def counts(row):
        if any(type(row[k]) is not int or not 0 <= row[k] <= 2**53-1 for k in COUNTS):
            raise ValueError('Invalid acquisition counts')
        if (not 0 <= row['windowsComplete'] <= row['windowsQueried'] <= row['windowsRequested']
                or row['receiptsVerified'] > row['candidatesDiscovered']
                or row['receiptsPending'] != row['candidatesDiscovered'] - row['receiptsVerified']):
            raise ValueError('Inconsistent acquisition counts')
        if row['windowsQueried'] == 0 and row['candidatesDiscovered'] != 0:
            raise ValueError('Unqueried acquisition cannot contain candidates')
        unfinished = row['windowsQueried'] - row['windowsComplete']
        if (not _union and row['receiptsPending'] < unfinished) or (unfinished == 0 and row['receiptsPending']):
            raise ValueError('Pending receipts do not match unfinished queried windows')
    previous = None
    for row in days:
        _object(row, ['date', *COUNTS, 'status'])
        try:
            day = date.fromisoformat(row['date']).isoformat()
        except (ValueError, TypeError):
            raise ValueError('Invalid acquisition date') from None
        if day != row['date'] or (previous is not None and day <= previous):
            raise ValueError('Acquisition dates must be unique and ordered')
        previous = day
        counts(row)
        if row['windowsRequested'] < 1:
            raise ValueError('Requested day needs at least one window')
        expected = ('complete' if row['windowsComplete'] == row['windowsRequested'] else
                    'partial' if row['windowsQueried'] else 'pending')
        if row['status'] != expected:
            raise ValueError('Acquisition status/count mismatch')
    _object(summary['totals'], COUNTS)
    counts(summary['totals'])
    if any(summary['totals'][k] != sum(d[k] for d in days) for k in COUNTS):
        raise ValueError('Acquisition totals mismatch')
    if broad and bool(summary['tokenCount']) != bool(summary['totals']['candidatesDiscovered']):
        raise ValueError('Observed native tokens and v1 discovery disagree')
    return json.loads(canonical(summary))


def public_summary(manifest, identifier):
    days = []
    for segment in manifest['config']['segments']:
        windows = [w for w in manifest['windows'] if w['segmentId'] == segment['id']]
        candidates = {h for w in windows for h in w['candidateHashes']}
        verified = {h for w in windows for h in w['verifiedHashes']}
        queried = sum(w['queryCompleted'] for w in windows)
        complete = sum(w['queryCompleted'] and set(w['candidateHashes']) == set(w['verifiedHashes']) for w in windows)
        days.append(dict(date=segment['id'], windowsRequested=len(windows), windowsQueried=queried,
            windowsComplete=complete, candidatesDiscovered=len(candidates), receiptsVerified=len(verified),
            receiptsPending=len(candidates-verified), status='complete' if complete == len(windows) else 'partial' if queried else 'pending'))
    summary = dict(schemaVersion=1, method='bounded-memo-campaign-v1', manifestSha256=identifier,
        updatedAt=manifest['observedAt'], sourceKind='anonymous-public-rpc',
        tokenCount=len(manifest['config']['tokens']), fingerprintCount=len(manifest['config']['fingerprints']),
        requestedDays=days, totals={k:sum(d[k] for d in days) for k in COUNTS},
        scope='memo-selected-receipts', selection=SELECTION, completeForDays=False,
        chainCompletenessVerified=False, candidateCountIsLowerBound=True)
    if manifest['config']['tokens'] == 'all-native':
        observed = {log['address'] for w in manifest['windows'] if w['discovery']
                    for candidate in w['discovery']['candidates'] for log in candidate['evidence']}
        summary.update(scope=ALL_NATIVE, selection=ALL_SELECTION, tokenCount=len(observed), fingerprintCount=0)
    return validate_public_acquisition(summary)


def _manifest(path):
    path = Path(path).resolve()
    if path.stat().st_size > MAX_MANIFEST_BYTES:
        raise ValueError('Campaign manifest exceeds local byte budget')
    raw = path.read_bytes()
    manifest = json.loads(raw)
    # The Node validator owns exact campaign fields, bounded scope, windows,
    # candidate/receipt reconciliation and offline canonical snapshot replay.
    result = subprocess.run(['node', str(ROOT/'scripts/memo-campaign.mjs'), 'validate', str(path)],
        capture_output=True, text=True, timeout=300)
    if result.returncode:
        raise ValueError('Campaign manifest failed offline evidence validation')
    identifier = digest(raw)
    summary = public_summary(manifest, identifier)
    return raw, manifest, summary


def _snapshot_records(path, manifest):
    from analytics.snapshots import canonical as snapshot_canonical
    root = Path(path).resolve().parent.parent
    result = []
    for ref in manifest['snapshots']:
        relative = Path(ref['file'])
        if relative.is_absolute() or '..' in relative.parts or len(relative.parts) != 2 or relative.parts[0] != 'snapshots':
            raise ValueError('Invalid campaign snapshot path')
        source = (root/relative).resolve()
        if not source.is_relative_to(root) or source.stat().st_size > 128*1024*1024:
            raise ValueError('Campaign evidence escapes store or exceeds size bound')
        raw = source.read_bytes()
        if digest(raw) != ref['sha256']:
            raise ValueError('Campaign snapshot digest mismatch')
        snapshot = json.loads(raw)
        canonical_id = digest(snapshot_canonical(snapshot).encode())
        result.append((relative, raw, snapshot, canonical_id))
    return result


def ensure_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS raw.acquisition_manifests (
        manifest_id VARCHAR PRIMARY KEY, record VARCHAR NOT NULL,
        snapshot_ids VARCHAR NOT NULL, status VARCHAR NOT NULL, publication_id VARCHAR)''')
    db.execute('''CREATE TABLE IF NOT EXISTS raw.acquisition_current (
        singleton INTEGER PRIMARY KEY CHECK(singleton=1), manifest_id VARCHAR NOT NULL)''')


def pending_count(db):
    extra = db.execute("SELECT count(*) FROM raw.acquisition_composition WHERE status='pending'").fetchone()[0] if table_count(db,table='acquisition_composition') else 0
    if not table_count(db, table='acquisition_manifests'):
        return extra
    return extra + db.execute("SELECT count(*) FROM raw.acquisition_manifests WHERE status='pending'").fetchone()[0]


def mark_applied(db, publication):
    if table_count(db,table="acquisition_composition"):
        db.execute("UPDATE raw.acquisition_composition SET status='applied'")
    if table_count(db, table='acquisition_manifests'):
        db.execute("UPDATE raw.acquisition_manifests SET status='applied',publication_id=? WHERE status='pending'", [publication])


def _artifact(home, identifier):
    return Path(home)/'acquisitions'/identifier/'manifests'/(identifier+'.json')


def audit_publication(home, db):
    if table_count(db,table='acquisition_composition'):
        from analytics.composition import audit_inputs
        manifest,summary,records=audit_inputs(home,db)
        expected=sorted({r[3] for r in records})
        actual={r[0] for r in db.execute('SELECT snapshot_id FROM raw.snapshots').fetchall()}
        if not set(expected).issubset(actual):raise ValueError('Warehouse is missing composition snapshots')
    else:
        if not table_count(db, table='acquisition_current'):
            return None
        pointer = db.execute('SELECT manifest_id FROM raw.acquisition_current WHERE singleton=1').fetchone()
        if pointer is None:
            return None
        identifier = pointer[0]
        if not isinstance(identifier, str) or not SHA.fullmatch(identifier):
            raise ValueError('Invalid stored acquisition pointer')
        stored = db.execute('SELECT record,snapshot_ids FROM raw.acquisition_manifests WHERE manifest_id=?', [identifier]).fetchone()
        if stored is None:
            raise ValueError('Acquisition pointer lacks immutable record')
        path = _artifact(home, identifier)
        raw, manifest, summary = _manifest(path)
        if digest(raw) != identifier or canonical(manifest) != stored[0]:
            raise ValueError('Stored acquisition manifest altered')
        records = _snapshot_records(path, manifest)
        expected = sorted({record[3] for record in records})
        actual = sorted(r[0] for r in db.execute('SELECT snapshot_id FROM raw.snapshots').fetchall())
        if expected != json.loads(stored[1]) or not set(expected).issubset(actual):
            raise ValueError('Warehouse is missing campaign snapshots')
    receipts = {}
    movements = {}
    for _, _, snapshot, snapshot_id in records:
        canonical_raw = (Path(home)/'snapshots'/(snapshot_id+'.json')).read_bytes()
        if digest(canonical_raw) != snapshot_id:
            raise ValueError('Stored canonical snapshot altered')
        for movement in snapshot['transfers']:
            key = movement['id']
            record = canonical(movement)
            if key in movements and movements[key] != record:
                raise ValueError('Conflicting campaign movement evidence')
            movements[key] = record
        for receipt in snapshot['rawEvidence']['receipts']:
            key = snapshot['chainId']+':'+receipt['transactionHash']
            record = canonical(receipt)
            if key in receipts and receipts[key] != record:
                raise ValueError('Conflicting campaign receipt evidence')
            receipts[key] = record
    actual_receipts = dict(db.execute('SELECT transaction_id,record FROM raw.receipt_evidence').fetchall())
    if receipts != actual_receipts:
        raise ValueError('Warehouse receipt set differs from acquisition manifest')
    if movements != dict(db.execute('SELECT transfer_id,record FROM raw.movements').fetchall()):
        raise ValueError('Warehouse movement set differs from acquisition manifest')
    # Extra observations are permitted only when their entire canonical fact
    # population is already represented. Audit their immutable bytes and source
    # metadata too; old observations must not forge freshness or inject facts.
    from analytics.snapshots import validate
    for snapshot_id, saved_manifest in db.execute('SELECT snapshot_id,manifest FROM raw.snapshots').fetchall():
        raw_snapshot = (Path(home)/'snapshots'/(snapshot_id+'.json')).read_bytes()
        if digest(raw_snapshot) != snapshot_id:
            raise ValueError('Stored canonical snapshot altered')
        snapshot = json.loads(raw_snapshot)
        if snapshot_id not in expected:
            validate(snapshot)
        if snapshot['synthetic'] is not manifest['synthetic']:
            raise ValueError('Campaign and observation source modes differ')
        if any(receipts.get(snapshot['chainId']+':'+r['transactionHash']) != canonical(r)
               for r in snapshot['rawEvidence']['receipts']):
            raise ValueError('Extra observation contains unrelated receipt')
        if any(movements.get(t['id']) != canonical(t) for t in snapshot['transfers']):
            raise ValueError('Extra observation contains unrelated movement')
        metadata = {k:snapshot[k] for k in ('schemaVersion','synthetic','acquiredAt','source','chainId','coverage','finality')}
        if 'discoveryContext' in snapshot:
            metadata['discovery_context'] = snapshot['discoveryContext']
        metadata.update(snapshot_id=snapshot_id, evidence_path=f'snapshots/{snapshot_id}.json')
        if json.loads(saved_manifest) != metadata:
            raise ValueError('Stored snapshot acquisition metadata altered')
    return summary


def import_campaign(home, path):
    from analytics.catalog import _immutable
    from analytics.snapshots import _stage_snapshot, build_pending, validate, create_store
    from analytics.workflow import connect, locked, is_snapshot_store
    raw, manifest, summary = _manifest(path)
    identifier = summary['manifestSha256']
    records = _snapshot_records(path, manifest)
    if not records:
        raise ValueError('Campaign has no verified receipts; retain manifest without publishing zero activity')
    # Preflight every source before touching the warehouse or its serving pointer.
    for _, _, snapshot, _ in records:
        if snapshot["synthetic"] is not manifest["synthetic"]:
            raise ValueError("Campaign source mode differs from its snapshots")
        validate(snapshot)
    expected = sorted({r[3] for r in records})
    with locked(home) as home:
        with connect(home) as db:
            if table_count(db):
                if table_count(db,table='acquisition_composition'):raise ValueError('Cannot replace a composition with one campaign')
                if not is_snapshot_store(db):
                    raise ValueError('Campaign needs a separate snapshot warehouse')
                if db.execute("SELECT synthetic FROM raw.store").fetchone()[0] is not manifest["synthetic"]:
                    raise ValueError("Campaign source mode differs from warehouse")
                allowed_receipts = {s['chainId']+':'+r['transactionHash']:canonical(r)
                    for _,_,s,_ in records for r in s['rawEvidence']['receipts']}
                allowed_movements = {t['id']:canonical(t) for _,_,s,_ in records for t in s['transfers']}
                if any(allowed_receipts.get(k) != v for k,v in db.execute('SELECT transaction_id,record FROM raw.receipt_evidence').fetchall()):
                    raise ValueError('Warehouse contains receipts outside campaign manifest')
                if any(allowed_movements.get(k) != v for k,v in db.execute('SELECT transfer_id,record FROM raw.movements').fetchall()):
                    raise ValueError('Warehouse contains movements outside campaign manifest')
                if table_count(db, table='acquisition_current'):
                    prior = db.execute('''SELECT a.record FROM raw.acquisition_manifests a
                        JOIN raw.acquisition_current c ON c.manifest_id=a.manifest_id''').fetchone()
                    if prior:
                        previous = json.loads(prior[0])
                        if manifest['campaignId'] != previous['campaignId'] or manifest['runId'] < previous['runId']:
                            raise ValueError('Campaign revision cannot change scope or move backwards')
                        if manifest['runId'] == previous['runId'] and canonical(manifest) != canonical(previous):
                            raise ValueError('Campaign revision identity already has different content')
                        if (datetime.fromisoformat(manifest['observedAt'].replace('Z', '+00:00')) <
                                datetime.fromisoformat(previous['observedAt'].replace('Z', '+00:00')) or
                                any(manifest['counters'][k] < previous['counters'][k] for k in previous['counters'])):
                            raise ValueError('Campaign revision observations/counters cannot move backwards')
                        windows = {(w['segmentId'],w['fromBlock'],w['toBlock']):w for w in manifest['windows']}
                        for window in previous['windows']:
                            if window['queryCompleted']:
                                next_window = windows.get((window['segmentId'],window['fromBlock'],window['toBlock']))
                                if next_window is None or canonical(next_window['discovery']) != canonical(window['discovery']):
                                    raise ValueError('Campaign revision cannot rewrite completed discovery')
        artifact = _artifact(home, identifier)
        _immutable(artifact, raw)
        for relative, content, _, _ in records:
            target = artifact.parent.parent/relative
            _immutable(target, content)
        with connect(home) as db:
            if not table_count(db):
                create_store(db, records[0][2]["synthetic"])
            ensure_schema(db)
            db.execute('BEGIN')
            try:
                old = db.execute('SELECT record,snapshot_ids FROM raw.acquisition_manifests WHERE manifest_id=?', [identifier]).fetchone()
                record = (canonical(manifest), canonical(expected))
                if old and old != record:
                    raise ValueError('Immutable acquisition record conflict')
                if not old:
                    db.execute("INSERT INTO raw.acquisition_manifests VALUES (?,?,?,'pending',NULL)", [identifier,*record])
                db.execute('INSERT OR REPLACE INTO raw.acquisition_current VALUES (1,?)', [identifier])
                db.execute('COMMIT')
            except Exception:
                db.execute('ROLLBACK')
                raise
        # Bind the desired manifest before any receipt staging. After a killed
        # batch, generic resume must fail this audit until the same batch finishes.
        for relative, _, _, _ in records:
            _stage_snapshot(home, artifact.parent.parent/relative)
        with connect(home) as db:
            audit_publication(home, db)
        return build_pending(home)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--home', type=Path, required=True)
    parser.add_argument('--manifest', type=Path, required=True)
    args = parser.parse_args()
    if not args.home.resolve().is_relative_to((ROOT/'.local').resolve()):
        parser.error('Campaign warehouses must remain under ignored .local/')
    try:
        publication = import_campaign(args.home, args.manifest)
        print(json.dumps(dict(status='published' if publication else 'unchanged', publication=publication)))
    except (ValueError, OSError, subprocess.SubprocessError):
        print('Campaign import failed; previous publication retained. Inspect local evidence and validation.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
