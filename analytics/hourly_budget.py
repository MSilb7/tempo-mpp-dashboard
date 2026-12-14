"""Local hourly request authority. Keep its database outside replay backups."""
from contextlib import closing
import json
import sqlite3

from analytics.daily_plan import LANES

METHOD_COUNTER = {
    'eth_chainId': None,
    'eth_getBlockByNumber': None,
    'eth_getLogs': 'logs',
    'eth_getTransactionReceipt': 'receipts',
}


def ensure_schema(db):
    db.execute('CREATE TABLE IF NOT EXISTS hours (id TEXT PRIMARY KEY, manifest TEXT NOT NULL)')
    db.execute('''CREATE TABLE IF NOT EXISTS consumed (
        id TEXT NOT NULL, lane TEXT NOT NULL, rpc INTEGER NOT NULL,
        logs INTEGER NOT NULL, receipts INTEGER NOT NULL, PRIMARY KEY(id, lane))''')


def register_hour(path, planned):
    manifest = json.dumps(planned, sort_keys=True, separators=(',', ':'))
    with closing(sqlite3.connect(path)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        ensure_schema(db)
        inserted = db.execute(
            'INSERT INTO hours VALUES (?, ?) ON CONFLICT DO NOTHING', (planned['runId'], manifest),
        ).rowcount
        if inserted:
            db.executemany(
                'INSERT INTO consumed VALUES (?, ?, 0, 0, 0)',
                [(planned['runId'], lane) for lane in LANES],
            )
        elif db.execute('SELECT manifest FROM hours WHERE id=?', (planned['runId'],)).fetchone() != (manifest,):
            raise ValueError('Hourly run already registered with different content')


def reserve_request(path, run_id, lane, method):
    """Commit a debit before dispatch. A failed or ambiguous request stays charged."""
    if lane not in LANES or method not in METHOD_COUNTER:
        raise ValueError('Unsupported hourly request')
    with closing(sqlite3.connect(f'{path.resolve().as_uri()}?mode=rw', uri=True)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT manifest FROM hours WHERE id=?', (run_id,)).fetchone()
        counters = db.execute(
            'SELECT rpc,logs,receipts FROM consumed WHERE id=? AND lane=?', (run_id, lane),
        ).fetchone()
        if row is None or counters is None:
            raise ValueError('Missing hourly budget registration')
        caps = json.loads(row[0])['caps'][lane]
        rpc, logs, receipts = counters
        after = dict(rpc=rpc + 1, logs=logs + (METHOD_COUNTER[method] == 'logs'),
                     receipts=receipts + (METHOD_COUNTER[method] == 'receipts'))
        if any(value > caps[key] for key, value in after.items()):
            raise ValueError('Hourly request cap exhausted')
        db.execute(
            'UPDATE consumed SET rpc=?,logs=?,receipts=? WHERE id=? AND lane=?',
            (after['rpc'], after['logs'], after['receipts'], run_id, lane),
        )
    return after


if __name__ == '__main__':
    import sys
    from pathlib import Path

    try:
        reserve_request(Path(sys.argv[1]), *sys.argv[2:])
    except (ValueError, sqlite3.Error):
        sys.exit('Hourly reservation denied')
